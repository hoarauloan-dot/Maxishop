// Stripe webhook: private, signed, and deliberately unavailable until configured.
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
});

function equalHex(a: string, b: string) {
  if (a.length !== b.length || !/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validSignature(raw: string, header: string, secret: string) {
  const parts = header.split(',').map(p => p.trim());
  const timestamp = parts.find(p => p.startsWith('t='))?.slice(2) ?? '';
  const signatures = parts.filter(p => p.startsWith('v1=')).map(p => p.slice(3));
  if (!/^\d{10}$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || !signatures.length) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + '.' + raw)));
  const expected = [...mac].map(b => b.toString(16).padStart(2, '0')).join('');
  return signatures.some(value => equalHex(value, expected));
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const secret = Deno.env.get('MAXISHOP_STRIPE_WEBHOOK_SECRET');
  const stripeKey = Deno.env.get('MAXISHOP_STRIPE_LIVE_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const base = Deno.env.get('SUPABASE_URL');
  if (!secret?.startsWith('whsec_') || !stripeKey || !/^(rk_live_|sk_live_)/.test(stripeKey) || !serviceKey || !base) return json({ error: 'not_configured' }, 503);
  const raw = await request.text();
  if (raw.length > 200000) return json({ error: 'too_large' }, 413);
  if (!await validSignature(raw, request.headers.get('stripe-signature') ?? '', secret)) return json({ error: 'invalid_signature' }, 400);
  let event: Record<string, unknown>;
  try { event = JSON.parse(raw); } catch { return json({ error: 'invalid_json' }, 400); }
  if (event.livemode !== true || event.account && event.account !== 'acct_1UmI7M90Q48mVFgJ') return json({ error: 'invalid_account' }, 400);
  const stripeHeaders = { authorization: `Bearer ${stripeKey}` };
  if (['refund.created','refund.updated','refund.failed'].includes(String(event.type))) {
    const refundObject = (event.data as { object?: Record<string, unknown> } | undefined)?.object;
    if (typeof refundObject?.id !== 'string' || !/^re_[A-Za-z0-9_]+$/.test(refundObject.id)) return json({ error: 'invalid_refund' }, 400);
    const accountResponse = await fetch('https://api.stripe.com/v1/account', { headers: stripeHeaders, signal: AbortSignal.timeout(15000) });
    const refundResponse = await fetch('https://api.stripe.com/v1/refunds/' + encodeURIComponent(refundObject.id), { headers: stripeHeaders, signal: AbortSignal.timeout(15000) });
    if (!accountResponse.ok || !refundResponse.ok) return json({ error: 'stripe_unavailable' }, 503);
    const account = await accountResponse.json(), refund = await refundResponse.json();
    if (account.id !== 'acct_1UmI7M90Q48mVFgJ' || refund.id !== refundObject.id || !refund.livemode) return json({ error: 'refund_mismatch' }, 400);
    // Another integration can also issue refunds on this Stripe account.
    if (typeof refund.payment_intent !== 'string') return json({ received: true });
    const intentResponse = await fetch('https://api.stripe.com/v1/payment_intents/' + encodeURIComponent(refund.payment_intent), { headers: stripeHeaders, signal: AbortSignal.timeout(15000) });
    if (!intentResponse.ok) return json({ error: 'stripe_unavailable' }, 503);
    const intent = await intentResponse.json(), orderId = intent.metadata?.order_id;
    if (intent.id !== refund.payment_intent || !intent.livemode) return json({ error: 'refund_order_mismatch' }, 400);
    if (intent.metadata?.environment !== 'maxishop-live') return json({ received: true });
    if (!Number.isSafeInteger(refund.amount) || refund.amount <= 0 || refund.currency !== 'eur' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId??'')) return json({ error: 'refund_order_mismatch' }, 400);
    const orderResponse = await fetch(new URL('/rest/v1/customer_orders?select=stripe_session_id&id=eq.' + encodeURIComponent(orderId), base), { headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` }, signal: AbortSignal.timeout(15000) });
    if (!orderResponse.ok) return json({ error: 'order_unavailable' }, 503);
    const [order] = await orderResponse.json();
    if (typeof order?.stripe_session_id !== 'string' || !/^cs_live_[A-Za-z0-9_]+$/.test(order.stripe_session_id)) return json({ error: 'refund_order_mismatch' }, 400);
    const sessionResponse = await fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(order.stripe_session_id), { headers: stripeHeaders, signal: AbortSignal.timeout(15000) });
    if (!sessionResponse.ok) return json({ error: 'stripe_unavailable' }, 503);
    const session = await sessionResponse.json();
    if (session.id !== order.stripe_session_id || session.payment_intent !== intent.id || session.client_reference_id !== orderId || session.metadata?.order_id !== orderId || session.metadata?.environment !== 'maxishop-live' || session.livemode !== true || session.payment_status !== 'paid' || session.currency !== 'eur') return json({ error: 'refund_session_mismatch' }, 400);
    const response = await fetch(new URL('/rest/v1/rpc/record_verified_live_refund', base), { method:'POST', headers:{ apikey:serviceKey, authorization:`Bearer ${serviceKey}`, 'content-type':'application/json' }, body:JSON.stringify({p_order:orderId,p_refund:refund.id,p_amount:refund.amount,p_state:refund.status}) });
    return response.ok ? json({received:true}) : json({error:'refund_reconciliation_failed'},500);
  }
  const types = new Set(['checkout.session.completed', 'checkout.session.expired', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed']);
  if (!types.has(String(event.type))) return json({ received: true });
  const session = (event.data as { object?: Record<string, unknown> } | undefined)?.object;
  if (!session || session.object !== 'checkout.session' || event.livemode !== true || event.account && event.account !== 'acct_1UmI7M90Q48mVFgJ' || typeof event.id !== 'string' || !/^evt_[A-Za-z0-9_]+$/.test(event.id) || typeof session.id !== 'string' || !/^cs_live_[A-Za-z0-9_]+$/.test(session.id)) return json({ error: 'invalid_session' }, 400);
  const [accountResponse, sessionResponse] = await Promise.all([
    fetch('https://api.stripe.com/v1/account', { headers: stripeHeaders, signal: AbortSignal.timeout(15000) }),
    fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(session.id), { headers: stripeHeaders, signal: AbortSignal.timeout(15000) })
  ]);
  if (!accountResponse.ok || !sessionResponse.ok) return json({ error: 'stripe_unavailable' }, 503);
  const account = await accountResponse.json(), verified = await sessionResponse.json();
  const orderId = verified.metadata?.order_id;
  if (account.id !== 'acct_1UmI7M90Q48mVFgJ' || verified.id !== session.id || verified.livemode !== true) return json({ error: 'invalid_order' }, 400);
  if (verified.metadata?.environment !== 'maxishop-live') return json({ received: true });
  if (verified.client_reference_id !== orderId || verified.mode !== 'payment' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId ?? '') || !Number.isSafeInteger(verified.amount_total) || verified.amount_total < 1 || verified.currency !== 'eur') return json({ error: 'invalid_order' }, 400);
  const response = await fetch(new URL('/rest/v1/rpc/reconcile_live_checkout', base), {
    method: 'POST', headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_event: event.id, p_type: event.type, p_order: orderId, p_session: verified.id, p_amount: verified.amount_total, p_currency: verified.currency, p_paid: verified.payment_status === 'paid' && verified.status === 'complete' })
  });
  if (!response.ok) return json({ error: 'reconciliation_failed' }, 500);
  return json({ received: true });
});

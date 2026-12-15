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
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const base = Deno.env.get('SUPABASE_URL');
  if (!secret || !serviceKey || !base) return json({ error: 'not_configured' }, 503);
  const raw = await request.text();
  if (raw.length > 200000) return json({ error: 'too_large' }, 413);
  if (!await validSignature(raw, request.headers.get('stripe-signature') ?? '', secret)) return json({ error: 'invalid_signature' }, 400);
  let event: Record<string, unknown>;
  try { event = JSON.parse(raw); } catch { return json({ error: 'invalid_json' }, 400); }
  const types = new Set(['checkout.session.completed', 'checkout.session.expired', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed']);
  if (!types.has(String(event.type))) return json({ received: true });
  const session = (event.data as { object?: Record<string, unknown> } | undefined)?.object;
  if (!session || session.object !== 'checkout.session' || event.livemode !== true || typeof session.id !== 'string' || !session.id.startsWith('cs_live_')) return json({ error: 'invalid_session' }, 400);
  const orderId = (session.metadata as { order_id?: string } | undefined)?.order_id;
  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId) || !Number.isSafeInteger(session.amount_total) || session.amount_total < 1 || session.currency !== 'eur') return json({ error: 'invalid_order' }, 400);
  const response = await fetch(new URL('/rest/v1/rpc/reconcile_live_checkout', base), {
    method: 'POST', headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_event: event.id, p_type: event.type, p_order: orderId, p_session: session.id, p_amount: session.amount_total, p_currency: session.currency, p_paid: session.payment_status === 'paid' })
  });
  if (!response.ok) return json({ error: 'reconciliation_failed' }, 500);
  return json({ received: true });
});

// Server-only Checkout preparation. The database refuses orders while sales are locked.
const canonical = 'https://boutique.maxishop974.workers.dev';
const origins = new Set([canonical, 'https://maxishop974-preview.hoarauloan.workers.dev', 'https://maxishop974-preview.maxishop974.workers.dev', 'https://boutique.hoarauloan.workers.dev', 'https://maxishop.maxishop974.workers.dev']);
const cors = { 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store', 'content-type': 'application/json' };

const config = () => ({ base: Deno.env.get('SUPABASE_URL'), service: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), stripe: Deno.env.get('MAXISHOP_STRIPE_LIVE_KEY') });
async function rpc(name: string, args: Record<string, unknown>, base: string, service: string) {
  const response = await fetch(new URL('/rest/v1/rpc/' + name, base), { method: 'POST', headers: { apikey: service, authorization: `Bearer ${service}`, 'content-type': 'application/json' }, body: JSON.stringify(args) });
  if (!response.ok) throw Error(name + ' rejected');
  if (name === 'attach_live_session' || name === 'cancel_live_checkout') {
    await response.text();
    return null;
  }
  return response.json();
}
const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
Deno.serve(async (request: Request) => {
  const origin = request.headers.get('origin') ?? '';
  const headers = { ...cors, 'access-control-allow-origin': origins.has(origin) ? origin : canonical, 'vary': 'Origin' };
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
  if (!origins.has(origin)) return reply({ error: 'origin_forbidden' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (!['GET','POST'].includes(request.method)) return reply({ error: 'method_not_allowed' }, 405);
  const { base, service, stripe } = config();
  if (!base || !service || !stripe || !/^(rk_live_|sk_live_)/.test(stripe)) return reply(request.method === 'GET' ? { open: false } : { error: 'checkout_unavailable' }, request.method === 'GET' ? 200 : 503);
  // Check the switch before accepting customer details or contacting Stripe.
  const gate = await fetch(new URL('/rest/v1/live_checkout_config?select=sales_enabled,shipping_cents,import_cents,legal_version&singleton=eq.true', base), { headers: { apikey: service, authorization: `Bearer ${service}` } });
  if (!gate.ok) return reply({ error: 'checkout_unavailable' }, 503);
  const [settings] = await gate.json();
  if (request.method === 'GET') return reply({ open: Boolean(settings?.sales_enabled && settings.import_cents === 0 && settings.legal_version) });
  if (!settings?.sales_enabled || settings.import_cents !== 0 || !settings.legal_version) return reply({ error: 'sales_locked' }, 423);
  if (Number(request.headers.get('content-length') ?? 0) > 16000) return reply({ error: 'request_too_large' }, 413);
  let input: { operation?: string; customer?: Record<string, unknown>; items?: unknown; accepted?: boolean; customs_acknowledged?: boolean; expected_total_cents?: number };
  try { const raw = await request.text(); if (raw.length > 16000) return reply({ error: 'request_too_large' }, 413); input = JSON.parse(raw); } catch { return reply({ error: 'invalid_request' }, 400); }
  if (input?.operation === 'quote') {
    if (!Array.isArray(input.items) || input.items.length > 100) return reply({ error: 'invalid_request' }, 400);
    try { return reply(await rpc('build_customer_order_quote', { p_items: input.items, p_shipping_cents: settings.shipping_cents, p_import_cents: settings.import_cents }, base, service)); }
    catch { return reply({ error: 'quote_unavailable' }, 409); }
  }
  if (input?.accepted !== true || input.customs_acknowledged !== true || !Array.isArray(input.items) || input.items.length > 100 || !input.customer || typeof input.customer !== 'object') return reply({ error: 'invalid_request' }, 400);
  const order = crypto.randomUUID();
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
  let reserved = false, stripeAttempted = false, sessionId = '';
  try {
    const quote = await rpc('begin_live_checkout', { p_order: order, p_customer: { ...input.customer, customs_acknowledged: true }, p_items: input.items, p_token_hash: digest }, base, service);
    reserved = true;
    if (!Number.isSafeInteger(input.expected_total_cents) || input.expected_total_cents !== quote.total_cents) {
      await rpc('cancel_live_checkout', { p_order: order }, base, service);
      return reply({ error: 'quote_changed' }, 409);
    }
    const account = await fetch('https://api.stripe.com/v1/account', { headers: { authorization: `Bearer ${stripe}` } });
    if (!account.ok || (await account.json()).id !== 'acct_1UmI7M90Q48mVFgJ') throw Error('Stripe account mismatch');
    // Checkout Session metadata is not copied to the PaymentIntent. Refund events
    // resolve their order from the PaymentIntent, so set both explicitly.
    const params = new URLSearchParams({ mode: 'payment', client_reference_id: order, success_url: origin + '/suivi.html', cancel_url: origin + '/', 'metadata[order_id]': order, 'metadata[environment]': 'maxishop-live', 'payment_intent_data[metadata][order_id]': order, 'payment_intent_data[metadata][environment]': 'maxishop-live', 'integration_identifier': 'maxishop' + crypto.randomUUID().replace(/-/g, '').slice(0, 8), customer_email: String(input.customer.email) });
    const lines = quote.items as Array<{ name: string; size: string; qty: number; unit_cents: number }>;
    lines.forEach((item, index) => {
      params.set(`line_items[${index}][price_data][currency]`, 'eur');
      params.set(`line_items[${index}][price_data][unit_amount]`, String(item.unit_cents));
      params.set(`line_items[${index}][price_data][product_data][name]`, item.name + (item.size ? ' — ' + item.size : ''));
      params.set(`line_items[${index}][quantity]`, String(item.qty));
    });
    let n = lines.length;
    for (const [label, amount] of [['Livraison', Number(quote.shipping_cents)], ['Frais d’import facturés', Number(quote.import_cost_cents)]] as const) {
      if (amount <= 0) continue;
      params.set(`line_items[${n}][price_data][currency]`, 'eur');
      params.set(`line_items[${n}][price_data][unit_amount]`, String(amount));
      params.set(`line_items[${n}][price_data][product_data][name]`, label);
      params.set(`line_items[${n}][quantity]`, '1');
      n++;
    }
    stripeAttempted = true;
    const sessionResponse = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${stripe}`, 'content-type': 'application/x-www-form-urlencoded', 'idempotency-key': order }, body: params });
    if (!sessionResponse.ok) throw Error('Stripe session creation failed');
    const session = await sessionResponse.json();
    if (typeof session.id === 'string' && /^cs_live_[A-Za-z0-9_]+$/.test(session.id)) sessionId = session.id;
    if (!session.livemode || !String(session.id).startsWith('cs_live_') || !Number.isSafeInteger(session.amount_total) || session.amount_total !== quote.total_cents || !session.url || !session.expires_at) throw Error('Stripe session mismatch');
    await rpc('attach_live_session', { p_order: order, p_session: session.id, p_expires: new Date(session.expires_at * 1000).toISOString() }, base, service);
    return reply({ order, token, url: session.url });
  } catch {
    // A failed Stripe request may still have created a session. Never release its
    // reservation unless creation was never attempted or expiry is confirmed.
    if (reserved && !stripeAttempted) await rpc('cancel_live_checkout', { p_order: order }, base, service).catch(() => undefined);
    if (reserved && sessionId) {
      try {
        const expired = await fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(sessionId) + '/expire', { method: 'POST', headers: { authorization: `Bearer ${stripe}` } });
        if (expired.ok && (await expired.json()).status === 'expired') await rpc('cancel_live_checkout', { p_order: order }, base, service).catch(() => undefined);
      } catch { /* Leave the reservation for manual reconciliation if expiry is uncertain. */ }
    }
    return reply({ error: 'checkout_unavailable' }, 503);
  }
});

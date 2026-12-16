import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

const order = '11111111-2222-4333-8444-555555555555';
let handler;
globalThis.Deno = {
  env: { get: key => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'mock-service', MAXISHOP_STRIPE_LIVE_KEY: 'sk_live_mock', MAXISHOP_STRIPE_WEBHOOK_SECRET: 'whsec_mock' })[key] },
  serve: callback => { handler = callback; }
};
await import('../supabase/functions/maxishop-live-webhook/index.ts');

test('a refund is rejected unless its PaymentIntent belongs to the stored Checkout Session', async () => {
  let actualIntent = 'pi_other';
  let environment = 'maxishop-live';
  let recorded = 0;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.endsWith('/v1/account')) return json({ id: 'acct_1UmI7M90Q48mVFgJ' });
    if (url.endsWith('/v1/refunds/re_mock')) return json({ id: 're_mock', livemode: true, amount: 1000, currency: 'eur', payment_intent: 'pi_mock', status: 'succeeded' });
    if (url.endsWith('/v1/payment_intents/pi_mock')) return json({ id: 'pi_mock', livemode: true, metadata: { order_id: order, environment } });
    if (url.includes('/rest/v1/customer_orders?')) return json([{ stripe_session_id: 'cs_live_mock' }]);
    if (url.endsWith('/v1/checkout/sessions/cs_live_mock')) return json({ id: 'cs_live_mock', payment_intent: actualIntent, client_reference_id: order, metadata: { order_id: order, environment: 'maxishop-live' }, livemode: true, payment_status: 'paid', currency: 'eur' });
    if (url.endsWith('/rpc/record_verified_live_refund')) { recorded++; return json(null); }
    throw new Error('Unexpected mocked request: ' + url);
  };
  const event = JSON.stringify({ type: 'refund.updated', livemode: true, data: { object: { id: 're_mock' } } });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', 'whsec_mock').update(timestamp + '.' + event).digest('hex');
  const request = () => new Request('https://example.supabase.co/functions/v1/maxishop-live-webhook', { method: 'POST', headers: { 'stripe-signature': `t=${timestamp},v1=${signature}` }, body: event });
  assert.equal((await handler(request())).status, 400);
  assert.equal(recorded, 0);
  actualIntent = 'pi_mock';
  const matched = await handler(request());
  assert.equal(matched.status, 200, await matched.text());
  assert.equal(recorded, 1);
  environment = 'another-integration';
  assert.equal((await handler(request())).status, 200);
  assert.equal(recorded, 1);
});

test('a signed Checkout event from another integration is acknowledged without touching orders', async () => {
  const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.endsWith('/v1/account')) return json({ id: 'acct_1UmI7M90Q48mVFgJ' });
    if (url.endsWith('/v1/checkout/sessions/cs_live_other')) return json({ id: 'cs_live_other', livemode: true, metadata: { environment: 'another-integration' } });
    throw new Error('Unrelated checkout must not touch database: ' + url);
  };
  const event = JSON.stringify({ id: 'evt_other', type: 'checkout.session.completed', livemode: true, data: { object: { object: 'checkout.session', id: 'cs_live_other' } } });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', 'whsec_mock').update(timestamp + '.' + event).digest('hex');
  const response = await handler(new Request('https://example.supabase.co/functions/v1/maxishop-live-webhook', { method: 'POST', headers: { 'stripe-signature': `t=${timestamp},v1=${signature}` }, body: event }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { received: true });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

const origin = 'https://maxishop974-preview.hoarauloan.workers.dev';
let handler;
globalThis.Deno = {
  env: { get: key => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'mock-service', MAXISHOP_STRIPE_LIVE_KEY: 'sk_live_mock' })[key] },
  serve: callback => { handler = callback; }
};
await import('../supabase/functions/maxishop-live-checkout/index.ts');

test('Checkout passes the same order reference to its PaymentIntent for refunds', async () => {
  let checkoutParams, savedCustomer;
  const quote = { total_cents: 6000, shipping_cents: 0, import_cost_cents: 0, items: [{ id: 'item', name: 'Article', size: 'M', qty: 1, unit_cents: 6000 }] };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (input, options = {}) => {
    const url = String(input);
    if (url.includes('/live_checkout_config?')) return json([{ sales_enabled: true, shipping_cents: 0, import_cents: 0, legal_version: 'mock' }]);
    if (url.endsWith('/rpc/begin_live_checkout')) { savedCustomer = JSON.parse(options.body).p_customer; return json(quote); }
    if (url.endsWith('/rpc/attach_live_session')) return json(null);
    if (url.endsWith('/v1/account')) return json({ id: 'acct_1UmI7M90Q48mVFgJ' });
    if (url.endsWith('/v1/checkout/sessions')) {
      checkoutParams = new URLSearchParams(options.body);
      return json({ id: 'cs_live_mock', livemode: true, amount_total: 6000, url: 'https://checkout.stripe.com/mock', expires_at: Math.floor(Date.now() / 1000) + 1800 });
    }
    throw new Error('Unexpected mocked request: ' + url);
  };
  const response = await handler(new Request('https://example.supabase.co/functions/v1/maxishop-live-checkout', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ accepted: true, customs_acknowledged: true, expected_total_cents: 6000, customer: { email: 'client@example.org' }, items: [{ id: 'item', qty: 1 }] })
  }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.url, 'https://checkout.stripe.com/mock');
  assert.equal(checkoutParams.get('client_reference_id'), body.order);
  assert.equal(checkoutParams.get('metadata[order_id]'), body.order);
  assert.equal(checkoutParams.get('payment_intent_data[metadata][order_id]'), body.order);
  assert.equal(checkoutParams.get('payment_intent_data[metadata][environment]'), 'maxishop-live');
  assert.equal(savedCustomer.customs_acknowledged, true);
});

test('a session is expired before canceling its reservation when attaching fails', async () => {
  const calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async input => {
    const url = String(input); calls.push(url);
    if (url.includes('/live_checkout_config?')) return json([{ sales_enabled: true, import_cents: 0, shipping_cents: 0, legal_version: 'mock' }]);
    if (url.endsWith('/rpc/begin_live_checkout')) return json({ total_cents: 6000, shipping_cents: 0, import_cost_cents: 0, items: [{ name: 'Article', size: '', qty: 1, unit_cents: 6000 }] });
    if (url.endsWith('/v1/account')) return json({ id: 'acct_1UmI7M90Q48mVFgJ' });
    if (url.endsWith('/v1/checkout/sessions')) return json({ id: 'cs_live_mock', livemode: true, amount_total: 6000, url: 'https://checkout.stripe.com/mock', expires_at: Math.floor(Date.now() / 1000) + 1800 });
    if (url.endsWith('/rpc/attach_live_session')) return json({ error: 'temporary failure' }, 503);
    if (url.endsWith('/v1/checkout/sessions/cs_live_mock/expire')) return json({ id: 'cs_live_mock', status: 'expired' });
    if (url.endsWith('/rpc/cancel_live_checkout')) return json(null);
    throw new Error('Unexpected mocked request: ' + url);
  };
  const response = await handler(new Request('https://example.supabase.co/functions/v1/maxishop-live-checkout', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ accepted: true, customs_acknowledged: true, expected_total_cents: 6000, customer: { email: 'client@example.org' }, items: [{ id: 'item', qty: 1 }] })
  }));
  assert.equal(response.status, 503);
  assert.ok(calls.findIndex(url => url.endsWith('/v1/checkout/sessions/cs_live_mock/expire')) < calls.findIndex(url => url.endsWith('/rpc/cancel_live_checkout')));
});

test('an uncertain Stripe creation keeps the reservation for reconciliation', async () => {
  const calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async input => {
    const url = String(input); calls.push(url);
    if (url.includes('/live_checkout_config?')) return json([{ sales_enabled: true, import_cents: 0, shipping_cents: 0, legal_version: 'mock' }]);
    if (url.endsWith('/rpc/begin_live_checkout')) return json({ total_cents: 6000, shipping_cents: 0, import_cost_cents: 0, items: [{ name: 'Article', size: '', qty: 1, unit_cents: 6000 }] });
    if (url.endsWith('/v1/account')) return json({ id: 'acct_1UmI7M90Q48mVFgJ' });
    if (url.endsWith('/v1/checkout/sessions')) return json({ error: 'temporary failure' }, 503);
    throw new Error('Unexpected mocked request: ' + url);
  };
  const response = await handler(new Request('https://example.supabase.co/functions/v1/maxishop-live-checkout', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ accepted: true, customs_acknowledged: true, expected_total_cents: 6000, customer: { email: 'client@example.org' }, items: [{ id: 'item', qty: 1 }] })
  }));
  assert.equal(response.status, 503);
  assert.equal(calls.some(url => url.endsWith('/rpc/cancel_live_checkout')), false);
});

test('checkout rejects a missing customs acknowledgement before reserving stock', async () => {
  let reserved = false;
  const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async input => {
    if (String(input).includes('/live_checkout_config?')) return json([{ sales_enabled: true, shipping_cents: 0, import_cents: 0, legal_version: 'mock' }]);
    reserved = true; throw Error('Unexpected request');
  };
  const response = await handler(new Request('https://example.supabase.co/functions/v1/maxishop-live-checkout', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ accepted: true, customer: { email: 'client@example.org' }, items: [{ id: 'item', qty: 1 }] })
  }));
  assert.equal(response.status, 400);
  assert.equal(reserved, false);
});

test('checkout stays closed if import fees would be charged twice', async () => {
  let reserved = false;
  const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async input => {
    if (String(input).includes('/live_checkout_config?')) return json([{ sales_enabled: true, shipping_cents: 0, import_cents: 500, legal_version: 'mock' }]);
    reserved = true; throw Error('Unexpected request');
  };
  const response = await handler(new Request('https://example.supabase.co/functions/v1/maxishop-live-checkout', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ accepted: true, customs_acknowledged: true, customer: { email: 'client@example.org' }, items: [{ id: 'item', qty: 1 }] })
  }));
  assert.equal(response.status, 423);
  assert.equal(reserved, false);
});

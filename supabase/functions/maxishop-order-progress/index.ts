const baseHeaders = { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const canonical = 'https://boutique.maxishop974.workers.dev';
const origins = new Set([canonical, 'https://maxishop974-preview.hoarauloan.workers.dev', 'https://maxishop974-preview.maxishop974.workers.dev', 'https://boutique.hoarauloan.workers.dev', 'https://maxishop.maxishop974.workers.dev']);
Deno.serve(async (request: Request) => {
  const origin = request.headers.get('origin') ?? '';
  const headers = { ...baseHeaders, 'access-control-allow-origin': origins.has(origin) ? origin : canonical, 'vary': 'Origin' };
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
  if (!origins.has(origin)) return reply({ error: 'origin_forbidden' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const base = Deno.env.get('SUPABASE_URL');
  if (!key || !base) return reply({ error: 'not_configured' }, 503);
  if (Number(request.headers.get('content-length') ?? 0) > 1024) return reply({ error: 'too_large' }, 413);
  let body: { order?: string; token?: string };
  try { body = await request.json(); } catch { return reply({ error: 'invalid_json' }, 400); }
  if (!/^[0-9a-f-]{36}$/i.test(body.order ?? '') || !/^[0-9a-f]{64}$/.test(body.token ?? '')) return reply({ error: 'not_found' }, 404);
  const result = await fetch(new URL('/rest/v1/rpc/public_order_progress', base), {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_order: body.order, p_token: body.token })
  });
  if (!result.ok) return reply({ error: 'unavailable' }, 503);
  const progress = await result.json();
  return progress ? reply(progress) : reply({ error: 'not_found' }, 404);
});

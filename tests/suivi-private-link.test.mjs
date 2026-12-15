import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

test('a private tracking link restores the order, clears its URL fragment and can be copied', async () => {
  const order = '11111111-2222-4333-8444-555555555555';
  const token = 'a'.repeat(64);
  const fragment = '#' + new URLSearchParams({ order, token });
  const location = { href: 'https://maxishop974-preview.hoarauloan.workers.dev/suivi.html' + fragment, hash: fragment, pathname: '/suivi.html', search: '' };
  const fields = { order: { value: '' }, token: { value: '' } };
  const nodes = { '#lookup': { elements: fields, querySelector: () => ({ disabled: false }), requestSubmit() { void this.onsubmit({ preventDefault() {} }); } }, '#status': { textContent: '' }, '#progress': { hidden: true, children: [], replaceChildren() { this.children = []; }, append(...items) { this.children.push(...items); } } };
  const copied = [];
  const make = (_tag, _className = '', value = '') => ({ textContent: value, children: [], append(...items) { this.children.push(...items); } });
  const context = {
    $: selector => nodes[selector], make, location, URL, URLSearchParams,
    history: { replaceState(_state, _title, path) { assert.equal(path, '/suivi.html'); location.hash = ''; location.href = 'https://maxishop974-preview.hoarauloan.workers.dev' + path; } },
    sessionStorage: { getItem: () => null },
    FormData: class { constructor(form) { this.form = form; } *[Symbol.iterator]() { yield ['order', this.form.elements.order.value]; yield ['token', this.form.elements.token.value]; } },
    fetch: async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), { order, token });
      return { ok: true, json: async () => ({ reference: order, payment_status: 'pending', fulfillment_status: 'nouvelle', items: [] }) };
    },
    navigator: { clipboard: { writeText: async value => copied.push(value) } }
  };
  const source = (await readFile(new URL('../suivi.js', import.meta.url), 'utf8')).replace(/^import .*?;\s*/, '');
  vm.runInNewContext(source, context);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(fields.order.value, order);
  assert.equal(fields.token.value, token);
  assert.equal(location.hash, '');
  assert.equal(nodes['#progress'].hidden, false);
  const button = nodes['#progress'].children.find(item => item.textContent === 'Copier mon lien privé');
  assert.ok(button);
  await button.onclick();
  const link = new URL(copied[0]);
  assert.equal(link.hash.slice(1), fragment.slice(1));
  assert.equal(nodes['#status'].textContent.includes('copié'), true);
});

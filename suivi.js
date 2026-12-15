import { $, make } from './api.js';
const form = $('#lookup'), status = $('#status'), target = $('#progress');
const payment = { pending: 'Paiement en attente', paid: 'Paiement confirmé', expired: 'Session expirée', failed: 'Paiement refusé', abandoned: 'Commande abandonnée', refunded: 'Remboursé', partially_refunded: 'Partiellement remboursé' };
const shipping = { nouvelle: 'Commande reçue', preparation: 'En préparation', fournisseur: 'Approvisionnement', expediee: 'Expédiée', livree: 'Livrée', annulee: 'Annulée' };
const validOrder = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || '');
const validToken = value => /^[0-9a-f]{64}$/.test(value || '');
form.onsubmit = async event => {
  event.preventDefault(); target.hidden = true; target.replaceChildren(); status.textContent = 'Recherche en cours…';
  const button = form.querySelector('button'); button.disabled = true;
  try {
    const data = Object.fromEntries(new FormData(form));
    const response = await fetch('https://ybfuprezzfdgobqxqxnu.supabase.co/functions/v1/maxishop-order-progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), cache: 'no-store' });
    if (!response.ok) throw Error('Suivi introuvable. Vérifie la référence et le code privé.');
    const result = await response.json();
    target.append(make('h2', '', 'Commande '+result.reference), make('p', '', payment[result.payment_status] || 'Statut indisponible'), make('p', '', shipping[result.fulfillment_status] || 'Suivi indisponible'));
    if (result.tracking) target.append(make('p', '', 'Référence de transport : '+result.tracking));
    const list = make('ul'); for (const item of result.items || []) list.append(make('li', '', String(item.qty)+' × '+String(item.name || item.id)+(item.size ? ' — '+item.size : '')));
    target.append(list); target.hidden = false; status.textContent = '';
    const privateLink = new URL('suivi.html', location.href);
    privateLink.hash = new URLSearchParams({ order: data.order, token: data.token }).toString();
    const copy = make('button', 'outline', 'Copier mon lien privé'); copy.type = 'button';
    copy.onclick = async () => { try { await navigator.clipboard.writeText(privateLink.href); status.textContent = 'Lien privé copié. Toute personne qui le possède peut voir le suivi.'; } catch { status.textContent = 'Copie manuelle : conserve la référence et le code privé affichés ci-dessus.'; } };
    target.append(copy);
  } catch (error) { status.textContent = error.message || 'Suivi indisponible.'; }
  finally { button.disabled = false; }
};
try {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const fromLink = { order: fragment.get('order'), token: fragment.get('token') };
  // Remove the private token from the visible address and browser history.
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  const saved = JSON.parse(sessionStorage.getItem('maxishop-last-order') || 'null');
  const credentials = validOrder(fromLink.order) && validToken(fromLink.token) ? fromLink : saved;
  if (credentials && validOrder(credentials.order) && validToken(credentials.token)) {
    form.elements.order.value = credentials.order;
    form.elements.token.value = credentials.token;
    form.requestSubmit();
  }
} catch { /* Optional local reminder only. */ }

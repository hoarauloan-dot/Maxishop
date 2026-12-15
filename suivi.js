import { $, make } from './api.js';
const form = $('#lookup'), status = $('#status'), target = $('#progress');
const payment = { pending: 'Paiement en attente', paid: 'Paiement confirmé', expired: 'Session expirée', failed: 'Paiement refusé', abandoned: 'Commande abandonnée', refunded: 'Remboursé', partially_refunded: 'Partiellement remboursé' };
const shipping = { nouvelle: 'Commande reçue', preparation: 'En préparation', fournisseur: 'Approvisionnement', expediee: 'Expédiée', livree: 'Livrée', annulee: 'Annulée' };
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
  } catch (error) { status.textContent = error.message || 'Suivi indisponible.'; }
  finally { button.disabled = false; }
};
try {
  const saved = JSON.parse(sessionStorage.getItem('maxishop-last-order') || 'null');
  if (saved && /^[0-9a-f-]{36}$/i.test(saved.order) && /^[0-9a-f]{64}$/.test(saved.token)) {
    form.elements.order.value = saved.order;
    form.elements.token.value = saved.token;
    form.requestSubmit();
  }
} catch { /* Optional local reminder only. */ }

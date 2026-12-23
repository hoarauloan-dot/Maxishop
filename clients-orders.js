import {db,$,make,money,normalize} from './api.js';
const ref=id=>'#'+id.slice(0,8).toUpperCase(),date=t=>new Date(t).toLocaleString('fr-FR',{timeZone:'Indian/Reunion'}),eur=c=>c==null?'Non renseigné':money(Number(c)/100);
const paidStates=new Set(['paid','partially_refunded','refunded']);
const payLabels={pending:'En attente',paid:'Payé',expired:'Expiré',failed:'Paiement refusé',abandoned:'Abandonnée',refunded:'Remboursé',partially_refunded:'Partiellement remboursé'};
const fulfillment={nouvelle:'Nouvelle',preparation:'En préparation',fournisseur:'Fournisseur',expediee:'Expédiée',livree:'Livrée',annulee:'Annulée'};
async function all(table,key,cols='*'){const out=[];for(let i=0;;i+=200){const {data,error}=await db.from(table).select(cols).order(key).range(i,i+199);if(error)throw error;out.push(...data);if(data.length<200)return out}}
function control(t,cl,fn){const b=make('button',cl,t);b.type='button';b.onclick=fn;return b}
function stat(label,value){const d=make('div');d.append(make('span','muted',label),make('strong','',value));return d}
function options(el,labels,value){for(const [v,t] of Object.entries(labels)){const o=make('option','',t);o.value=v;el.append(o)}el.value=value}
function field(form,label,type,value='',max=120){const l=make('label','',label),el=make(type==='textarea'?'textarea':'input');if(type!=='textarea')el.type=type;if(type!=='number')el.maxLength=max;el.value=value??'';l.append(el);form.append(l);return el}
async function auth(){const {data:{user},error}=await db.auth.getUser();if(error||!user)throw Error('Connecte-toi depuis la gestion.');const {data:admin,error:err}=await db.from('admins').select('user_id').eq('user_id',user.id).maybeSingle();if(err||!admin)throw Error('Accès administrateur uniquement.')}
function paginate(el,page,pages,set){el.replaceChildren();if(pages<=1)return;const prev=control('Précédent','outline',()=>set(page-1)),next=control('Suivant','outline',()=>set(page+1));prev.disabled=page<=1;next.disabled=page>=pages;el.append(prev,make('span','muted',page+' / '+pages),next)}

let rows=[],page=1,sales=false,orderView='all',firstLoad=true;
const status=$('#liveStatus'),area=$('#liveArea');
// Export opérationnel local : aucun envoi réseau, aucune donnée personnelle.
function exportOrders(){
 const cols=['Reference','Date de creation','Statut paiement','Statut traitement','Articles EUR','Transport EUR','Import EUR','Total commande EUR','Version CGV'];
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const amount=n=>n==null?'':(Number(n)/100).toFixed(2).replace('.',',');
 const data=rows.map(o=>[o.id,date(o.created_at),payLabels[o.payment_status]||o.payment_status,fulfillment[o.fulfillment_status]||o.fulfillment_status,amount(o.subtotal_cents),amount(o.shipping_cents),amount(o.import_cost_cents),amount(o.total_cents),o.legal_version]);
 const blob=new Blob(['\uFEFF'+[cols,...data].map(r=>r.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download='maxishop-commandes-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const exportButton=control('Exporter les commandes (CSV)','outline',exportOrders);
exportButton.disabled=true;
$('#liveReload').parentElement.append(exportButton);
// Documents internes et messages préparés localement. Pas de facture fiscale ni d'envoi automatique.
function orderDocument(o){
 const w=window.open('','_blank');if(!w){status.textContent='Autorise les fenêtres contextuelles pour imprimer.';return}
 w.opener=null;const doc=w.document;doc.title='MAXI SHOP — '+ref(o.id);
 const root=doc.body;root.style.cssText='font:15px Arial,sans-serif;max-width:780px;margin:40px auto;padding:20px;color:#191919';
 const add=(tag,v)=>{const n=doc.createElement(tag);n.textContent=v;root.append(n);return n};
 add('h1','MAXI SHOP 974');add('h2','Fiche de commande — document interne');add('p','Ne constitue ni une facture ni une preuve de paiement.');
 add('p','Référence complète : '+o.id);add('p','Création : '+date(o.created_at));add('p','Paiement : '+(payLabels[o.payment_status]||o.payment_status));
 const c=o.customer||{};add('h3','Client et livraison');for(const k of ['firstname','lastname','name','email','phone','address','extra','zip','city'])if(typeof c[k]==='string'&&c[k])add('p',c[k]);
 add('h3','Articles');for(const i of o.items)add('p',i.qty+' × '+(i.name??i.id)+(i.size?' — '+i.size:'')+' · '+(i.unit_cents==null?'Non renseigné':eur(Number(i.unit_cents)*Number(i.qty))));
 add('p','Sous-total : '+eur(o.subtotal_cents));add('p','Transport : '+eur(o.shipping_cents));add('p','Import payé sur le site : '+eur(o.import_cost_cents));add('h3','Montant payé sur le site : '+eur(o.total_cents));if(c.customs_acknowledged) add('p','Le client a reconnu que des frais d’import peuvent être demandés séparément par le transporteur. Leur montant n’est pas suivi ici.');
 add('p','CGV : '+o.legal_version+' — '+date(o.accepted_at));const b=add('button','Imprimer / enregistrer en PDF');b.onclick=()=>{b.hidden=true;w.print();b.hidden=false};
}
function financialDocument(record,kind){
 const invoice=kind==='invoice',w=window.open('','_blank');if(!w){status.textContent='Autorise les fenêtres contextuelles pour imprimer.';return}
 w.opener=null;const doc=w.document;doc.title=(invoice?'Facture':'Avoir')+' '+record.number;
 const root=doc.body;root.style.cssText='font:15px Arial,sans-serif;max-width:780px;margin:40px auto;padding:20px;color:#191919;line-height:1.5';
 const add=(tag,v)=>{const n=doc.createElement(tag);n.textContent=String(v??'');root.append(n);return n};
 const seller=record.seller||{},details=seller.details||{},customer=record.customer||{};
 add('h1',invoice?'Facture FAC-'+String(record.number).padStart(6,'0'):'Avoir AV-'+String(record.number).padStart(6,'0'));
 add('p','Émis le '+date(record.issued_at));
 add('h2','Vendeur');add('p',details.legal_name);add('p',details.address);if(details.email)add('p',details.email);
 if(seller.siren)add('p','SIREN : '+seller.siren);
 if(seller.siret)add('p','SIRET : '+seller.siret);
 else if(seller.registration_note)add('p',seller.registration_note+(details.registration?' — formalité INPI '+details.registration:''));
 if(details.vat)add('p','Régime TVA : '+details.vat);
 add('h2','Client');add('p',[customer.firstname,customer.lastname].filter(Boolean).join(' '));
 add('p',[customer.address,customer.extra,customer.zip,customer.city].filter(Boolean).join(', '));
 if(invoice){
  add('p','Commande : '+record.order_id);add('h2','Articles');
  for(const item of record.items||[])add('p',String(item.qty)+' × '+String(item.name||item.id)+(item.size?' — '+item.size:'')+' · '+eur(Number(item.unit_cents)*Number(item.qty)));
  add('p','Sous-total : '+eur(record.subtotal_cents));add('p','Livraison : '+eur(record.shipping_cents));
  add('p','Frais d’import facturés sur le site : '+eur(record.import_cost_cents));add('h2','Total payé : '+eur(record.total_cents));
  add('p','Paiement Stripe : '+record.payment_reference);
 }else{
  add('p','Facture d’origine : FAC-'+String(record.invoice_number).padStart(6,'0'));
  add('p','Motif : '+record.reason);add('h2','Montant de l’avoir : '+eur(record.amount_cents));
  add('p','Remboursement Stripe : '+record.stripe_refund_id);
 }
 const b=add('button','Imprimer / enregistrer en PDF');b.onclick=()=>{b.hidden=true;w.print();b.hidden=false};
}
async function showFinancialDocuments(o,container){
 container.replaceChildren(make('p','muted','Chargement des documents…'));
 try{
  const {data:invoice,error}=await db.from('live_invoices').select('*').eq('order_id',o.id).maybeSingle();if(error)throw error;
  if(!invoice){container.replaceChildren(make('p','muted','Aucune facture émise pour cette commande.'));return}
  const {data:credits,error:creditError}=await db.from('live_credit_notes').select('*').eq('invoice_order_id',o.id).order('number');if(creditError)throw creditError;
  invoice.invoice_number=invoice.number;
  container.replaceChildren(control('Facture FAC-'+String(invoice.number).padStart(6,'0')+' · PDF','outline',()=>financialDocument(invoice,'invoice')));
  for(const credit of credits)container.append(control('Avoir AV-'+String(credit.number).padStart(6,'0')+' · PDF','outline',()=>financialDocument({...credit,invoice_number:invoice.number},'credit')));
 }catch{container.replaceChildren(make('p','muted','Documents indisponibles. Actualise la page.'))}
}
function prepareMessage(o,kind){
 const c=o.customer||{},name=String(c.firstname||'').trim(),greeting='Bonjour'+(name?' '+name:'')+',',reference='Commande '+ref(o.id);
 let subject='',body='';
 if(kind==='confirmation'){if(o.payment_status!=='paid')return;subject='Confirmation — '+reference;body=greeting+'\\n\\nNous confirmons la réception du paiement de '+eur(o.total_cents)+' pour votre commande '+ref(o.id)+'. Nous vous informerons de son avancement.\\n\\nMAXI SHOP 974';}
 else if(kind==='shipping'){if(o.fulfillment_status!=='expediee'||!o.tracking||o.payment_status!=='paid')return;subject='Expédition — '+reference;body=greeting+'\\n\\nVotre commande '+ref(o.id)+' est indiquée comme expédiée. Référence de suivi : '+o.tracking+'.\\n\\nMAXI SHOP 974';}
 else return;
 const panel=make('div','adminform'),label=make('label','','Message à vérifier avant envoi'),ta=make('textarea');ta.readOnly=true;ta.value='Objet : '+subject+'\\n\\n'+body;ta.rows=8;label.append(ta);panel.append(label);const msg=make('p','muted');panel.append(control('Copier le message','outline',async()=>{try{await navigator.clipboard.writeText(ta.value);msg.textContent='Message copié. Aucun e-mail envoyé.'}catch{ta.focus();ta.select();msg.textContent='Copie manuellement le texte sélectionné.'}}),msg);return panel
}
const viewTabs=make('div','category-tabs');
$('#liveStats').after(viewTabs);
function needsAction(o){return o.payment_status==='paid'&&!['livree','annulee'].includes(o.fulfillment_status)}
function unpaid(o){return ['pending','expired','failed','abandoned'].includes(o.payment_status)}
function drawViews(){viewTabs.replaceChildren();for(const [v,label,count] of [['all','Toutes',rows.length],['action','À traiter',rows.filter(needsAction).length],['unpaid','Non payées',rows.filter(unpaid).length],['history','Historique',rows.filter(o=>!needsAction(o)&&!unpaid(o)).length]]){const b=control(label+' ('+count+')',v===orderView?'active':'',()=>{orderView=v;page=1;render()});b.setAttribute('aria-pressed',String(v===orderView));viewTabs.append(b)}}
function render(){
 drawViews();
 const q=normalize($('#liveSearch').value),f=$('#liveFilter').value,st=$('#liveFulfillment').value,filtered=rows.filter(o=>(orderView==='all'||(orderView==='action'&&needsAction(o))||(orderView==='unpaid'&&unpaid(o))||(orderView==='history'&&!needsAction(o)&&!unpaid(o)))&&(!f||o.payment_status===f)&&(!st||o.fulfillment_status===st)&&normalize([o.id,...o.items.map(x=>x.name??x.id)].join(' ')).includes(q));
 const pages=Math.max(1,Math.ceil(filtered.length/20));page=Math.min(page,pages);
 $('#liveStats').replaceChildren(stat('Commandes',String(rows.length)),stat('Payées',String(rows.filter(o=>o.payment_status==='paid').length)),stat('À traiter',String(rows.filter(o=>o.payment_status==='paid'&&!['livree','annulee'].includes(o.fulfillment_status)).length)),stat('Livrées',String(rows.filter(o=>o.fulfillment_status==='livree').length)));
 const list=$('#liveList');list.replaceChildren();if(!filtered.length)list.append(make('p','muted',rows.length?'Aucun résultat.':'Aucune commande enregistrée.'));
 for(const o of filtered.slice((page-1)*20,page*20)){
 const card=make('article','order-card'),d=make('details');card.append(make('h3','',ref(o.id)),make('p','muted',date(o.created_at)+' · '+(payLabels[o.payment_status]||o.payment_status)+' · '+(fulfillment[o.fulfillment_status]||o.fulfillment_status)),make('strong','',eur(o.total_cents)));
 d.append(make('summary','','Articles, client et suivi'));for(const i of o.items)d.append(make('p','',String(i.qty??'')+' × '+String(i.name??i.id??'')+(i.size?' — '+i.size:'')+(i.unit_cents!=null?' · '+eur(Number(i.unit_cents)*Number(i.qty)):'')));
 d.append(make('p','muted','Articles : '+eur(o.subtotal_cents)+' · Transport : '+eur(o.shipping_cents)+' · Import payé sur le site : '+eur(o.import_cost_cents)),make('p','muted','Montant payé sur le site : '+eur(o.total_cents)+' · CGV : '+o.legal_version+' · Acceptées le '+date(o.accepted_at)));
 if(o.customer?.customs_acknowledged)d.append(make('p','preview-note','Le client a reconnu que le transporteur peut demander des frais d’import à la réception. Montant externe non suivi dans cette commande.'));
 const customer=o.customer||{};for(const [k,l] of Object.entries({firstname:'Prénom',lastname:'Nom',name:'Nom complet',email:'E-mail',phone:'Téléphone',address:'Adresse',extra:'Complément',zip:'Code postal',city:'Commune'})){if(typeof customer[k]==='string'&&customer[k])d.append(make('p','',l+' : '+customer[k]))}
 const form=make('form','adminform'),label=make('label','','État de traitement'),sel=make('select');options(sel,fulfillment,o.fulfillment_status);label.append(sel);form.append(label);const tracking=field(form,'Référence de suivi','text',o.tracking),note=field(form,'Note interne','textarea',o.note,1000),msg=make('p','muted'),save=make('button','primary','Enregistrer le suivi');save.type='submit';save.disabled=!paidStates.has(o.payment_status);sel.disabled=tracking.disabled=note.disabled=save.disabled;msg.setAttribute('role','status');form.append(save,msg);
 form.onsubmit=async e=>{e.preventDefault();if(!paidStates.has(o.payment_status)||save.disabled)return;save.disabled=true;try{const {data,error}=await db.from('customer_orders').update({fulfillment_status:sel.value,tracking:tracking.value.trim(),note:note.value.trim()}).eq('id',o.id).select('id,fulfillment_status,tracking,note').single();if(error)throw error;Object.assign(o,data);render();status.textContent='Suivi enregistré. Aucun effet sur le paiement.'}catch{msg.textContent='Enregistrement non confirmé.'}finally{save.disabled=!paidStates.has(o.payment_status)}};
 d.append(form);
 const docs=make('details'),financial=make('div','adminform');docs.append(make('summary','','Documents et messages'),control('Imprimer la fiche de commande','outline',()=>orderDocument(o)));
 if(paidStates.has(o.payment_status)){docs.append(control('Afficher les factures et avoirs','outline',()=>showFinancialDocuments(o,financial)),financial)}
 const messages=make('div','adminform');if(o.payment_status==='paid'){messages.append(control('Préparer la confirmation de paiement','outline',()=>{const p=prepareMessage(o,'confirmation');if(p)preview.replaceChildren(p)}));if(o.fulfillment_status==='expediee'&&o.tracking)messages.append(control('Préparer le message d’expédition','outline',()=>{const p=prepareMessage(o,'shipping');if(p)preview.replaceChildren(p)}))}else messages.append(make('p','muted','Aucun message de confirmation de paiement pour cette commande.'));
 const preview=make('div');messages.append(preview);docs.append(messages);d.append(docs);card.append(d);list.append(card)}
 paginate($('#livePager'),page,pages,p=>{page=p;render()});
}
async function load(){const b=$('#liveReload');b.disabled=true;exportButton.disabled=true;try{const [data,cfg]=await Promise.all([all('customer_orders','id','id,created_at,customer,items,subtotal_cents,shipping_cents,import_cost_cents,total_cents,legal_version,accepted_at,payment_status,fulfillment_status,tracking,note'),db.from('live_checkout_config').select('sales_enabled').single()]);if(cfg.error)throw cfg.error;rows=data.sort((a,b)=>b.created_at.localeCompare(a.created_at));if(firstLoad){orderView=rows.some(needsAction)?'action':'all';firstLoad=false}sales=cfg.data.sales_enabled;$('#liveOpening').textContent=sales?'Boutique ouverte.':'Commandes indisponibles — aucune nouvelle commande ne peut être acceptée pour le moment.';render();exportButton.disabled=rows.length===0;status.textContent='Gestion des commandes clients'}catch{status.textContent='Chargement impossible.'}finally{b.disabled=false}}
$('#liveReload').onclick=load;for(const k of ['liveSearch','liveFilter','liveFulfillment'])$('#'+k)[k==='liveSearch'?'oninput':'onchange']=()=>{page=1;render()};
try{await auth();area.hidden=false;await load()}catch(e){status.textContent=e.message}

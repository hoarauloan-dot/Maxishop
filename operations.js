import {db,$,make,money,normalize,fetchAll} from './api.js';
const ref=id=>'#'+id.slice(0,8).toUpperCase(),date=t=>new Date(t).toLocaleString('fr-FR',{timeZone:'Indian/Reunion'}),eur=c=>c==null?'Non renseigné':money(Number(c)/100);
const paidStates=new Set(['paid','partially_refunded','refunded']);
const payLabels={pending:'En attente',paid:'Payé',expired:'Expiré',refunded:'Remboursé',partially_refunded:'Partiellement remboursé'};
const fulfillment={nouvelle:'Nouvelle',preparation:'En préparation',fournisseur:'Fournisseur',expediee:'Expédiée',livree:'Livrée',annulee:'Annulée'};
async function all(table,key,cols='*'){const out=[];for(let i=0;;i+=200){const {data,error}=await db.from(table).select(cols).order(key).range(i,i+199);if(error)throw error;out.push(...data);if(data.length<200)return out}}
function control(t,cl,fn){const b=make('button',cl,t);b.type='button';b.onclick=fn;return b}
function stat(label,value){const d=make('div');d.append(make('span','muted',label),make('strong','',value));return d}
function options(el,labels,value){for(const [v,t] of Object.entries(labels)){const o=make('option','',t);o.value=v;el.append(o)}el.value=value}
function field(form,label,type,value='',max=120){const l=make('label','',label),el=make(type==='textarea'?'textarea':'input');if(type!=='textarea')el.type=type;if(type!=='number')el.maxLength=max;el.value=value??'';l.append(el);form.append(l);return el}
async function auth(){const {data:{user},error}=await db.auth.getUser();if(error||!user)throw Error('Connecte-toi depuis la gestion.');const {data:admin,error:err}=await db.from('admins').select('user_id').eq('user_id',user.id).maybeSingle();if(err||!admin)throw Error('Accès administrateur uniquement.')}
function paginate(el,page,pages,set){el.replaceChildren();if(pages<=1)return;const prev=control('Précédent','outline',()=>set(page-1)),next=control('Suivant','outline',()=>set(page+1));prev.disabled=page<=1;next.disabled=page>=pages;el.append(prev,make('span','muted',page+' / '+pages),next)}

const status=$('#opsStatus'),area=$('#opsArea'),fields={purchase_cents:'Achat des articles (€)',shipping_cents:'Transport fournisseur (€)',import_cents:'Taxes et frais import (€)',fees_cents:'Frais de paiement (€)',other_cents:'Autres frais (€)'};
const stages={a_preparer:'À préparer',a_commander:'À commander',commande:'Commandé',expedie:'Expédié',livre:'Livré',incident:'Incident',annule:'Annulé'};
let rows=[],ops={},page=1;
const cost=o=>Object.keys(fields).every(k=>o?.[k]!=null)?Object.keys(fields).reduce((s,k)=>s+Number(o[k]),0):null;
// Export de gestion, pas un livre comptable ni un relevé d'encaissement.
function exportOperations(){
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const amount=n=>n==null?'':(Number(n)/100).toFixed(2).replace('.',',');
 const headers=['Reference','Creation commande','Paiement','Total commande EUR','Etat fournisseur',...Object.values(fields),'Total couts EUR','Marge brute EUR'];
 const lines=rows.filter(o=>paidStates.has(o.payment_status)).map(o=>{const x=ops[o.id]||{},c=cost(x);return [o.id,date(o.created_at),payLabels[o.payment_status],amount(o.total_cents),stages[x.supplier_status||'a_preparer'],...Object.keys(fields).map(k=>amount(x[k])),amount(c),o.payment_status==='paid'&&c!==null?amount(Number(o.total_cents)-c):'']});
 const blob=new Blob(['\uFEFF'+[headers,...lines].map(r=>r.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download='maxishop-gestion-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const exportButton=control('Exporter la gestion (CSV)','outline',exportOperations);
exportButton.disabled=true;
$('#opsReload').parentElement.append(exportButton);
function render(){
 const paid=rows.filter(o=>o.payment_status==='paid'),refunds=rows.filter(o=>['refunded','partially_refunded'].includes(o.payment_status)),complete=paid.filter(o=>cost(ops[o.id])!==null);
 const revenue=paid.reduce((s,o)=>s+Number(o.total_cents),0),costs=complete.reduce((s,o)=>s+cost(ops[o.id]),0),partialRevenue=complete.reduce((s,o)=>s+Number(o.total_cents),0);
 $('#opsStats').replaceChildren(stat('Commandes payées non remboursées',eur(revenue)),stat('Coûts complets correspondants',complete.length?eur(costs):'Aucun coût complet'),stat('Marge brute des commandes chiffrées',complete.length?eur(partialRevenue-costs):'Non calculée'),stat('Coûts à compléter',String(paid.length-complete.length)),stat('Commandes remboursées / à rapprocher',String(refunds.length)));
 const q=normalize($('#opsSearch').value),f=$('#opsFilter').value,filtered=rows.filter(o=>paidStates.has(o.payment_status)).filter(o=>{const x=ops[o.id]||{};return (!f||(x.supplier_status||'a_preparer')===f)&&normalize([o.id,x.supplier_name,x.supplier_reference,x.tracking_number,...o.items.map(i=>i.name)].join(' ')).includes(q)});const pages=Math.max(1,Math.ceil(filtered.length/15));page=Math.min(page,pages);$('#opsCount').textContent=filtered.length+' commande(s)';const list=$('#opsList');list.replaceChildren();if(!filtered.length)list.append(make('p','muted','Aucune commande fournisseur à traiter.'));
 for(const o of filtered.slice((page-1)*15,page*15)){const x=ops[o.id]||{},card=make('article','order-card'),d=make('details'),total=cost(x);
 card.append(make('h3','',ref(o.id)),make('p','muted',payLabels[o.payment_status]+' · '+stages[x.supplier_status||'a_preparer']),make('p','','Total de commande : '+eur(o.total_cents)),make('p','muted',total===null?'Coûts incomplets':o.payment_status==='paid'?'Marge brute avant charges générales : '+eur(Number(o.total_cents)-total):'Coûts : '+eur(total)+' · Remboursement à rapprocher'));
 d.append(make('summary','','Articles, coûts et suivi fournisseur'));for(const i of o.items)d.append(make('p','',i.qty+' × '+(i.name??i.id)+(i.size?' — '+i.size:'')));
 const form=make('form','adminform'),l=make('label','','État fournisseur'),sel=make('select');options(sel,stages,x.supplier_status||'a_preparer');l.append(sel);form.append(l);const inputs={};
 for(const [k,t] of [['supplier_name','Fournisseur'],['supplier_reference','Référence fournisseur'],['carrier','Transporteur'],['tracking_number','Numéro de suivi']])inputs[k]=field(form,t,'text',x[k]);
 inputs.expected_delivery=field(form,'Date de livraison estimée','date',x.expected_delivery);
 for(const [k,t] of Object.entries(fields)){const v=field(form,t,'number',x[k]==null?'':String(Number(x[k])/100));v.min='0';v.max='999999.99';v.step='0.01';inputs[k]=v}
 inputs.internal_note=field(form,'Note interne','textarea',x.internal_note,1000);
 const msg=make('p','muted'),save=make('button','primary','Enregistrer les coûts et le suivi');save.type='submit';msg.setAttribute('role','status');form.append(save,msg);
 form.onsubmit=async e=>{e.preventDefault();if(save.disabled||!form.reportValidity())return;save.disabled=true;const row={order_id:o.id,supplier_status:sel.value};for(const [k,v] of Object.entries(inputs))row[k]=k in fields?(v.value===''?null:Math.round(Number(v.value)*100)):k==='expected_delivery'?(v.value||null):v.value.trim();try{const {data,error}=await db.from('customer_order_operations').upsert(row,{onConflict:'order_id'}).select('*').single();if(error)throw error;ops[o.id]=data;render();status.textContent='Suivi fournisseur enregistré.'}catch{msg.textContent='Enregistrement non confirmé.';save.disabled=false}};
 d.append(form);card.append(d);list.append(card)}
 paginate($('#opsPager'),page,pages,p=>{page=p;render()})
}
let marginCatalogue=[];
const marginForm=$('#marginForm'),marginResult=$('#marginResult'),marginProduct=$('#marginProduct');
function marginInput(id){const el=$(id);if(el.value.trim()===''||!el.checkValidity())return null;const n=Number(el.value);return Number.isFinite(n)&&n>=0?n:null;}
async function loadMargins(){
 marginCatalogue=[];marginProduct.replaceChildren();marginResult.replaceChildren(make('p','muted','Chargement des prix et coûts privés…'));
 const allOption=make('option','','Tous les produits publiés (un exemplaire de chaque)');allOption.value='';marginProduct.append(allOption);
 try{const [p,c]=await Promise.all([fetchAll('products','id,name,price,published',true),fetchAll('product_costs','product_id,cost')]);const costs=new Map(c.map(x=>[x.product_id,x.cost]));marginCatalogue=p.map(x=>({...x,cost:costs.get(x.id)??null}));for(const row of marginCatalogue){const o=make('option','',row.name);o.value=row.id;marginProduct.append(o)}calculateMargin()}catch{marginResult.replaceChildren(make('p','muted','Données privées indisponibles. Réessaie après actualisation.'))}
}
function calculateMargin(){
 const rows=marginCatalogue.filter(x=>!marginProduct.value||x.id===marginProduct.value),q=marginInput('#marginQty');
 marginResult.replaceChildren();
 if(!rows.length||!Number.isSafeInteger(q)||q<1||rows.some(x=>x.cost==null||x.price==null||!Number.isFinite(Number(x.cost))||!Number.isFinite(Number(x.price)))){marginResult.append(make('p','muted','Prix, quantités ou coûts incomplets : résultat non calculable.'));return;}
 const toCents=x=>Math.round(Number(x)*100), revenue=rows.reduce((s,x)=>s+toCents(x.price)*q,0),purchases=rows.reduce((s,x)=>s+toCents(x.cost)*q,0),count=rows.length*q;
 marginResult.append(stat('Articles prévus',String(count)),stat('Chiffre d’affaires',eur(revenue)),stat('Achats avec transport',eur(purchases)),stat('Marge brute',eur(revenue-purchases)));
 const rate=marginInput('#marginRate'),fixed=marginInput('#marginFixed'),social=marginInput('#marginSocial'),tax=marginInput('#marginTax'),imp=marginInput('#marginImport'),other=marginInput('#marginOther');
 if(rate==null||fixed==null||tax==null||social==null||imp==null||other==null){marginResult.append(make('p','muted','Complète les taux et frais manquants. Le résultat après charges reste inconnu.'));return;}
 const fees=rows.reduce((s,x)=>s+(Math.round(toCents(x.price)*rate/100)+toCents(fixed))*q,0),contrib=Math.round(revenue*social/100),incomeTax=Math.round(revenue*tax/100),imports=count*toCents(imp),others=count*toCents(other),net=revenue-purchases-fees-contrib-incomeTax-imports-others;
 marginResult.append(stat('Frais de paiement',eur(fees)),stat('Cotisations et formation',eur(contrib)),stat('Versement libératoire estimé',eur(incomeTax)),stat('Import supporté par le vendeur',eur(imports)),stat('Autres frais',eur(others)),stat('Reste estimé avant autres charges',eur(net)));
 if(net<0)marginResult.append(make('p','preview-note','Attention : prévision déficitaire.'));
}
marginForm.onsubmit=e=>{e.preventDefault();calculateMargin()};marginProduct.onchange=calculateMargin;


async function load(){const b=$('#opsReload');b.disabled=true;exportButton.disabled=true;try{const [o,x]=await Promise.all([all('customer_orders','id','id,created_at,items,total_cents,payment_status'),all('customer_order_operations','order_id')]);rows=o.sort((a,b)=>b.created_at.localeCompare(a.created_at));ops=Object.fromEntries(x.map(v=>[v.order_id,v]));render();exportButton.disabled=!rows.some(o=>paidStates.has(o.payment_status));status.textContent='Finances et fournisseurs';await loadMargins()}catch{status.textContent='Chargement impossible.'}finally{b.disabled=false}}
$('#opsReload').onclick=load;$('#opsSearch').oninput=()=>{page=1;render()};$('#opsFilter').onchange=()=>{page=1;render()};try{await auth();area.hidden=false;await load()}catch(e){status.textContent=e.message}

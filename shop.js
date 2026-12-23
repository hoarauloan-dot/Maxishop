import {$,make,photo,money,categories,subcategories,fillSelect,fetchAll,matchesProduct,normalize} from './api.js';
let products=[],category='Tout',cart=[],loaded=false;
const key='maxishop-selection-v3';
try{const raw=localStorage.getItem(key);const old=JSON.parse(raw??'[]');if(Array.isArray(old))cart=old.map(x=>typeof x==='string'?{id:x,size:'',qty:1}:x).filter(x=>x&&typeof x.id==='string'&&typeof x.size==='string'&&Number.isSafeInteger(x.qty)&&x.qty>0).slice(0,200)}catch{}
const cats=['Tout',...categories],modal=$('#modal'),d=$('#detail');$('.close').onclick=()=>modal.close();
const find=id=>products.find(p=>p.id===id);
const cents=p=>Math.round(Number(p.price)*100);
function sizes(p){const s=String(p.sizes??'').trim();if(!s)return [];const range=s.match(/^(\d+)\s*(?:à|[-–])\s*(\d+)$/i);if(range){const a=Number(range[1]),b=Number(range[2]);if(b>=a&&b-a<=50)return Array.from({length:b-a+1},(_,i)=>String(a+i))}return [...new Set(s.split(/\s*[/,;\n]\s*/).filter(Boolean))]}
function available(p){return p&&p.published!==false&&p.price!=null&&Number.isFinite(Number(p.price))&&Number(p.price)>0&&Number.isSafeInteger(Number(p.stock))&&Number(p.stock)>0}
function used(id){return cart.filter(x=>x.id===id).reduce((n,x)=>n+x.qty,0)}
function validSize(p,size){const opts=sizes(p);return opts.length?opts.includes(size):size===''}
let cartAdjusted=false;
function update(){if(loaded){const before=JSON.stringify(cart);const totals=new Map(),clean=[];for(const x of cart){const p=find(x.id);if(!available(p))continue;const qty=Math.min(x.qty,Number(p.stock)-(totals.get(x.id)||0));if(qty<1)continue;const size=validSize(p,x.size)?x.size:'';const match=clean.find(y=>y.id===x.id&&y.size===size);if(match)match.qty+=qty;else clean.push({id:x.id,size,qty});totals.set(x.id,(totals.get(x.id)||0)+qty)}cart=clean;if(JSON.stringify(cart)!==before)cartAdjusted=true;try{localStorage.setItem(key,JSON.stringify(cart))}catch{}}$('#count').textContent=cart.reduce((n,x)=>n+x.qty,0)}
function open(){if(!modal.open)modal.showModal();modal.scrollTop=0}
function button(label,cls,fn){const b=make('button',cls,label);b.type='button';b.onclick=fn;return b}
function sizeControl(p,value=''){const opts=sizes(p),sel=make('select');sel.setAttribute('aria-label','Taille ou pointure');fillSelect(sel,opts,'Choisir une taille');sel.value=value;return sel}
function show(p){d.replaceChildren(photo(p),make('h2','',p.name),make('p','product-desc',p.description),make('p','cart-price',money(p.price)),make('p','muted','Prix payé sur le site, hors frais d’import éventuels à la réception. Livraison prévue sous 3 à 4 semaines après confirmation de la commande.'));const controls=make('div','checkout-form');const opts=sizes(p);const sel=sizeControl(p);const sizeLabel=make('label','',p.category==='Chaussures'?'Pointure':'Taille');sizeLabel.append(sel);if(opts.length)controls.append(sizeLabel);const left=Math.max(0,Number(p.stock)-used(p.id));const q=make('select');q.setAttribute('aria-label','Quantité');fillSelect(q,Array.from({length:Math.min(left,100)},(_,i)=>String(i+1)),'');const label=make('label','','Quantité');label.append(q);controls.append(label);const msg=make('p','muted');msg.setAttribute('role','status');const b=button(left>0?'Ajouter à ma sélection':'Indisponible','primary',()=>{if(opts.length&&!sel.value){msg.textContent='Choisis une taille ou une pointure.';sel.focus();return}const qty=Number(q.value);if(!Number.isInteger(qty)||qty<1||qty>Number(p.stock)-used(p.id))return;const size=opts.length?sel.value:'';const line=cart.find(x=>x.id===p.id&&x.size===size);if(line)line.qty+=qty;else cart.push({id:p.id,size,qty});update();showCart()});b.disabled=!available(p)||left===0;controls.append(b,msg);d.append(controls);open()}
function total(){return cart.reduce((n,x)=>{const p=find(x.id);return n+(p?cents(p)*x.qty:0)},0)/100}
function showCart(){d.replaceChildren(make('h2','','Mon panier'));if(!loaded){d.append(make('p','muted','Catalogue indisponible. Réessaie après actualisation.'));open();return}update();if(cartAdjusted){d.append(make('p','preview-note','Le panier a été ajusté aux informations actuelles du catalogue. Vérifie les articles et les tailles.'));cartAdjusted=false}if(!cart.length){d.append(make('p','','Ton panier est vide.'),button('Continuer mes achats','outline',()=>modal.close()));open();return}
for(const x of cart){const p=find(x.id);const line=make('section','cart-line'),info=make('div','cart-info');const thumb=photo(p);info.append(make('strong','',p.name),make('span','muted',money(p.price)+' / article'));if(sizes(p).length){const sel=sizeControl(p,x.size);sel.onchange=()=>{x.size=sel.value;update();showCart()};info.append(sel)}const controls=make('div','cart-quantity');const minus=button('−','outline',()=>{if(x.qty>1)x.qty--;else cart=cart.filter(y=>y!==x);update();showCart()});minus.setAttribute('aria-label','Diminuer la quantité');const plus=button('+','outline',()=>{if(used(x.id)<Number(p.stock)){x.qty++;update();showCart()}});plus.disabled=used(x.id)>=Number(p.stock);plus.setAttribute('aria-label','Augmenter la quantité');controls.append(minus,make('span','',String(x.qty)),plus);info.append(controls,button('Retirer','text-button',()=>{cart=cart.filter(y=>y!==x);update();showCart()}));line.append(thumb,info,make('strong','cart-amount',money(cents(p)*x.qty/100)));d.append(line)}
const ready=cart.every(x=>validSize(find(x.id),x.size));const sum=make('div','cart-summary');sum.append(make('div','line','Articles à payer sur le site : '+money(total())),make('p','preview-note','Livraison incluse. Des droits, taxes d’importation et frais de dédouanement peuvent être demandés en plus par le transporteur à la réception ; leur montant n’est pas connu à l’avance.'));const next=button('Commander','primary',showCheckout);next.disabled=!ready;sum.append(next,button('Continuer mes achats','outline',()=>modal.close()));if(!ready)sum.append(make('p','muted','Sélectionne les tailles manquantes avant de continuer.'));d.append(sum);open()}
// Préparation du parcours : les coordonnées restent en mémoire, jamais envoyées.
let checkoutDraft={};
function showCheckout(){
 update();
 if(!cart.length||!cart.every(x=>validSize(find(x.id),x.size))){showCart();return}
 const intro=make('p','preview-note','Parcours de démonstration : ce formulaire permet de découvrir le parcours. Aucune commande ni aucun paiement ne sera enregistré. Utilise des coordonnées fictives.');
 d.replaceChildren(make('h2','','Commander'),intro,make('p','muted','Livraison à La Réunion sous 3 à 4 semaines. Des frais d’importation peuvent être réclamés au client à la réception du colis.'));
 fetch('https://ybfuprezzfdgobqxqxnu.supabase.co/functions/v1/maxishop-live-checkout',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(gate=>{if(gate?.open===true&&intro.isConnected)intro.textContent='Renseigne tes coordonnées de livraison. Vérifie le récapitulatif et les éventuels frais à la réception avant le paiement.'}).catch(()=>{});
 const f=make('form','checkout-form');
 f.autocomplete='off';
 function field(label,name,type,max,required=true){
  const l=make('label','',label),i=make('input');i.name=name;i.type=type;i.maxLength=max;i.required=required;i.value=checkoutDraft[name]||'';i.autocomplete='off';i.oninput=()=>{checkoutDraft[name]=i.value};l.append(i);f.append(l);return i
 }
 f.append(make('h3','','1. Coordonnées'));
 field('Prénom','firstname','text',80);field('Nom','lastname','text',80);field('E-mail','email','email',254);field('Téléphone','phone','tel',30);
 f.append(make('h3','','2. Livraison à La Réunion'));
 field('Adresse','address','text',200);field('Complément d’adresse (facultatif)','extra','text',150,false);const zip=field('Code postal','zip','text',5);zip.inputMode='numeric';zip.pattern='974[0-9]{2}';zip.title='Code postal de La Réunion (974xx)';field('Commune','city','text',100);
 f.append(make('p','muted','Destination : La Réunion, France.'));
 const next=make('button','primary','Vérifier ma sélection');next.type='submit';f.append(next,button('Retour au panier','outline',showCart));
 f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity())return;for(const k of ['firstname','lastname','phone','address','city']){if(!f.elements[k].value.trim()){f.elements[k].focus();return}}checkoutDraft=Object.fromEntries(new FormData(f));showCheckoutSummary()};
 d.append(f);open()
}
function showCheckoutSummary(){
 update();if(!cart.length||!cart.every(x=>validSize(find(x.id),x.size))){showCart();return}
 const intro=make('p','preview-note','Aperçu avant ouverture. Aucun achat ni paiement ne sera effectué.');d.replaceChildren(make('h2','','Récapitulatif'),intro);
 const address=make('section','cart-summary');address.append(make('h3','','Livraison'),make('p','',checkoutDraft.firstname+' '+checkoutDraft.lastname),make('p','',checkoutDraft.address+(checkoutDraft.extra?' — '+checkoutDraft.extra:'')),make('p','',checkoutDraft.zip+' '+checkoutDraft.city+' — La Réunion'),make('p','muted',checkoutDraft.email+' · '+checkoutDraft.phone));d.append(address);
 for(const x of cart){const p=find(x.id),line=make('section','cart-line'),info=make('div','cart-info');info.append(make('strong','',p.name),make('span','muted',(x.size?'Taille / pointure : '+x.size+' · ':'')+'Quantité : '+x.qty));line.append(photo(p),info,make('strong','cart-amount',money(cents(p)*x.qty/100)));d.append(line)}
 const sum=make('div','cart-summary'),onlineTotal=make('p','muted','Montant à payer sur le site : à confirmer avant ouverture.'),quoteInfo=make('p','muted','Livraison incluse. Délai annoncé : 3 à 4 semaines après confirmation de la commande.');sum.append(make('div','line','Articles : '+money(total())),onlineTotal,quoteInfo,make('p','preview-note','Des droits, taxes d’importation (dont l’octroi de mer) et frais de dédouanement peuvent être demandés en plus par le transporteur à la réception. Leur montant n’est pas connu à l’avance et sera payé directement au transporteur par le client.'));
 const l=make('label'),link=make('a','','Consulter le projet de CGV');link.href='conditions.html#cgv';link.target='_blank';link.rel='noopener noreferrer';l.append(link);sum.append(l);
 const consent=make('label'),check=make('input');check.type='checkbox';consent.hidden=false;consent.append(check,make('span','',' J’accepte les conditions de vente.'));sum.append(consent);
 const customsConsent=make('label'),customsCheck=make('input');customsCheck.type='checkbox';customsConsent.hidden=true;customsConsent.append(customsCheck,make('span','',' J’ai compris que des frais d’importation supplémentaires, non connus à l’avance, peuvent m’être demandés par le transporteur à la réception.'));sum.append(customsConsent);
 const pay=button('Commander et payer','primary',()=>{});pay.disabled=true;
 const state=make('p','muted','Paiement indisponible : la boutique est en préparation.');state.setAttribute('role','status');
 sum.append(pay,state,button('Modifier mes coordonnées','outline',showCheckout),button('Retour au panier','outline',showCart));d.append(sum);open();
 let quote=null;const endpoint='https://ybfuprezzfdgobqxqxnu.supabase.co/functions/v1/maxishop-live-checkout';
 const items=cart.map(x=>({id:x.id,size:x.size,qty:x.qty}));
 (async()=>{try{
  const gate=await fetch(endpoint,{cache:'no-store'});if(!gate.ok||(await gate.json()).open!==true)return;
  intro.textContent='Vérifie tes coordonnées et le montant payé sur le site. Des frais d’importation peuvent s’ajouter à la réception.';
  const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operation:'quote',items})});
  if(!response.ok)throw Error('Le devis est momentanément indisponible.');quote=await response.json();
  const subtotal=Number(quote.subtotal_cents),shipping=Number(quote.shipping_cents),importCost=Number(quote.import_cost_cents),total=Number(quote.total_cents);
  if(![subtotal,shipping,importCost,total].every(Number.isSafeInteger)||subtotal+shipping+importCost!==total)throw Error('Devis invalide.');
  if(quote.items.length!==items.length)throw Error('Panier à vérifier.');
  [...d.querySelectorAll('.cart-line')].forEach((line,i)=>{const entry=quote.items[i];line.querySelector('.cart-amount').textContent=money(Number(entry.unit_cents)*Number(entry.qty)/100)});
  sum.querySelector('.line').textContent='Articles : '+money(subtotal/100)+' · Livraison : '+money(shipping/100)+' · Import facturé sur le site : '+money(importCost/100);
  onlineTotal.textContent='Montant payé sur le site : '+money(total/100)+' (hors frais éventuels à la réception).';
  quoteInfo.textContent='Livraison sous 3 à 4 semaines après confirmation. Les prix et disponibilités seront revérifiés avant paiement.';
  state.textContent='Vérifie le montant et accepte les CGV avant de continuer.';
  link.textContent='Consulter les conditions de vente';
  consent.hidden=false;customsConsent.hidden=false;
  const updatePay=()=>{pay.disabled=!(check.checked&&customsCheck.checked)};check.onchange=customsCheck.onchange=updatePay;
  pay.onclick=async()=>{if(!check.checked||!customsCheck.checked||!quote)return;pay.disabled=true;state.textContent='Préparation du paiement…';try{
   const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({customer:checkoutDraft,items,accepted:true,customs_acknowledged:true,expected_total_cents:total})});
   const result=await response.json();if(!response.ok){if(response.status===409)throw Error('Le prix ou le stock a changé. Vérifie ton panier et le nouveau devis.');throw Error('Paiement momentanément indisponible.')}
   if(!/^https:\/\/checkout\.stripe\.com\//.test(result.url)||!result.order||!result.token)throw Error('Redirection indisponible.');
   sessionStorage.setItem('maxishop-last-order',JSON.stringify({order:result.order,token:result.token}));
   location.assign(result.url);
  }catch(error){state.textContent=error.message;updatePay()}};
 }catch(error){state.textContent=error.message||'Paiement indisponible.'}})()
}
modal.addEventListener('close',()=>{checkoutDraft={};d.replaceChildren()});
const PAGE_SIZE=16;
let visibleLimit=PAGE_SIZE;
const grid=$('#grid');
const pager=make('div');pager.style.cssText='display:flex;flex-direction:column;align-items:center;gap:12px;margin:28px 0 0';
const progress=make('p','muted');progress.style.margin='0';progress.setAttribute('role','status');
const more=button('Voir plus','outline',()=>{visibleLimit+=PAGE_SIZE;render(false)});
const less=button('Voir moins','outline',()=>{visibleLimit=PAGE_SIZE;render(false);$('#catalogue').scrollIntoView({block:'start'})});
pager.append(progress,more,less);grid.after(pager);pager.hidden=true;
function render(reset=true){
 if(reset)visibleLimit=PAGE_SIZE;
 const q=$('#search').value,s=$('#subFilter').value;
 let rows=products.filter(p=>(category==='Tout'||p.category===category)&&(!s||normalize(p.subcategory)===normalize(s))&&matchesProduct(p,q));
 if($('#sort').value==='az')rows.sort((a,b)=>a.name.localeCompare(b.name));
 if($('#sort').value==='price')rows.sort((a,b)=>a.price-b.price);
 $('#total').textContent=rows.length+' article(s)';
 grid.replaceChildren();
 const shown=rows.slice(0,visibleLimit);
 for(const p of shown){const b=make('button','product');b.append(photo(p),make('p','category',p.category+' / '+p.subcategory),make('strong','',p.name),make('p','price',money(p.price)+(p.price==null?'':' · indicatif')));b.onclick=()=>show(p);grid.append(b)}
 if(!rows.length)grid.append(make('p','','Aucun article publié dans cette sélection.'));
 pager.hidden=rows.length<=PAGE_SIZE;progress.textContent=shown.length+' articles affichés sur '+rows.length;
 more.hidden=shown.length>=rows.length;less.hidden=visibleLimit<=PAGE_SIZE;
}

for(const c of cats){const b=make('button',c==='Tout'?'active':'',c);b.onclick=()=>{category=c;$('#subFilter').value='';fillSelect($('#subFilter'),subcategories(products,category));document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));render()};$('#nav').append(b)}$('#search').oninput=render;$('#sort').onchange=render;$('#subFilter').onchange=render;

$('#cartBtn').onclick=showCart;
try{products=await fetchAll('products','*',true);loaded=true;fillSelect($('#subFilter'),subcategories(products,category));$('#notice').textContent=products.length?'':'Catalogue en préparation.';update();render()}catch(e){$('#notice').textContent='Catalogue momentanément indisponible.';update();render()}

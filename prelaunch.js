import {db,$,make,money} from './api.js';
const status=$('#preStatus'),area=$('#preArea'),form=$('#preRefund'),sel=$('#preOrder'),amt=$('#preAmount'),reason=$('#preReason'),save=$('#preSave'),cancel=$('#preCancel'),msg=$('#preRefundStatus');
let orders=[],requests={};
const eur=c=>money(Number(c)/100),ref=id=>'#'+id.slice(0,8).toUpperCase(),date=t=>new Date(t).toLocaleString('fr-FR',{timeZone:'Indian/Reunion'});
async function all(table,key,cols='*'){const out=[];for(let i=0;;i+=200){const {data,error}=await db.from(table).select(cols).order(key).range(i,i+199);if(error)throw error;out.push(...data);if(data.length<200)return out}}
const queueChoice=$('#preQueueChoice'),queueButton=$('#preQueueButton'),queueStatus=$('#preQueueStatus'),queueList=$('#preQueueList');
const kindLabel={confirmation:'Confirmation',expedition:'Expédition',livraison:'Livraison',incident:'Incident'};
const stateLabel={queued:'En attente',claimed:'En traitement',sent:'Envoi confirmé par Google',uncertain:'Envoi incertain — ne pas relancer'};
let queueCandidates=[],queueRows=[];
function displayMailQueue(){
 const used=new Set(queueRows.map(j=>j.order_id+'|'+j.kind)),old=queueChoice.value;
 queueChoice.replaceChildren();
 for(const x of queueCandidates.filter(x=>!used.has(x.order_id+'|'+x.kind))){
 const opt=make('option','',ref(x.order_id)+' — '+kindLabel[x.kind]);opt.value=x.order_id+'|'+x.kind;queueChoice.append(opt)}
 if([...queueChoice.options].some(o=>o.value===old))queueChoice.value=old;
 queueButton.disabled=!queueChoice.value;
 queueList.replaceChildren();
 queueList.append(make('p','muted',queueRows.length+' tâche(s) de test · '+queueRows.filter(j=>j.state==='queued').length+' en attente'));
 for(const j of queueRows.slice().sort((x,y)=>y.created_at.localeCompare(x.created_at)).slice(0,20)){const card=make('article','order-card');card.append(make('strong','',ref(j.order_id)+' · '+kindLabel[j.kind]),make('p','muted',stateLabel[j.state]+' · '+date(j.created_at)));queueList.append(card)}
}
async function loadMailQueue(mail,paidRows){
 queueButton.disabled=true;
 try{
 const [jobs,events]=await Promise.all([all('test_email_jobs','id','id,order_id,kind,state,created_at,claimed_at,finished_at'),all('test_delivery_events','id','order_id,preview_kind')]);
 const paid=new Set(paidRows.filter(x=>x.payment_status==='paid').map(x=>x.order_id));
 const candidates=[...mail.map(x=>({order_id:x.order_id,kind:'confirmation'})),...events.filter(x=>x.preview_kind).map(x=>({order_id:x.order_id,kind:x.preview_kind}))].filter(x=>paid.has(x.order_id)&&Object.hasOwn(kindLabel,x.kind));
 queueCandidates=[...new Map(candidates.map(x=>[x.order_id+'|'+x.kind,x])).values()];queueRows=jobs;displayMailQueue();queueStatus.textContent='';
 }catch{queueStatus.textContent='File de test indisponible.';queueList.replaceChildren();queueButton.disabled=true}
}
queueButton.onclick=async()=>{
 const x=queueCandidates.find(x=>x.order_id+'|'+x.kind===queueChoice.value);
 if(!x||!confirm('Mettre cette notification fictive en attente pour la boîte MAXI SHOP uniquement ?'))return;
 queueButton.disabled=true;
 try{const {data,error}=await db.from('test_email_jobs').insert({order_id:x.order_id,kind:x.kind}).select('id,order_id,kind,state,created_at,claimed_at,finished_at').single();
 if(error)throw error;
 queueRows.push(data);displayMailQueue();queueStatus.textContent='Tâche mise en attente. Aucun e-mail encore confirmé.';
 }catch(e){queueStatus.textContent=e.code==='23505'?'Tâche déjà présente. Actualise la page.':'Enregistrement impossible.';queueButton.disabled=false}
};

function selected(){return orders.find(o=>o.order_id===sel.value)}
function selectOrder(){const o=selected(),x=o&&requests[o.order_id];amt.max=o?String(Number(o.amount_cents)/100):'0';amt.value=o?String(Number(x?.amount_cents??o.amount_cents)/100):'';reason.value=x?.reason||'retour';$('#preAmountHint').textContent=o?'Paiement fictif confirmé : '+eur(o.amount_cents):'Aucun paiement confirmé';save.disabled=!o;cancel.disabled=!x||x.state==='cancelled';msg.textContent=''}
function showRequests(){const list=$('#preRequests');list.replaceChildren();if(!Object.keys(requests).length)list.append(make('p','muted','Aucune demande fictive.'));for(const x of Object.values(requests).sort((a,b)=>b.updated_at.localeCompare(a.updated_at))){const d=make('article','order-card');d.append(make('strong','',ref(x.order_id)+' · '+eur(x.amount_cents)),make('p','muted',(x.state==='prepared'?'Préparée (simulation)':'Annulée (simulation)')+' · '+date(x.updated_at)));list.append(d)}}
async function load(){const b=$('#preReload');b.disabled=true;try{const [check,mail,p,r,cfg]=await Promise.all([all('launch_checklist','item'),all('test_mailbox','created_at'),all('test_payments','order_id','order_id,payment_status,amount_cents'),all('test_refund_requests','order_id'),db.from('live_checkout_config').select('sales_enabled').single()]);if(cfg.error)throw cfg.error;orders=p.filter(x=>x.payment_status==='paid');requests=Object.fromEntries(r.map(x=>[x.order_id,x]));const checkList=$('#preChecklist');checkList.replaceChildren(make('p','preview-note',cfg.data.sales_enabled?'Configuration à contrôler':'Ventes réelles verrouillées'));for(const x of check){const d=make('div','order-card');d.append(make('strong','',(x.completed?'Validé — ':'À valider — ')+x.item),make('p','muted',x.note));checkList.append(d)}const ml=$('#preMail');ml.replaceChildren();if(!mail.length)ml.append(make('p','muted','Aucun aperçu.'));for(const x of mail.slice().reverse()){const d=make('details','order-card');d.append(make('summary','',x.subject),make('p','muted','Destinataire fictif : '+x.recipient+' · '+date(x.created_at)));const body=make('pre','',x.body);body.style.whiteSpace='pre-wrap';body.style.overflowWrap='anywhere';d.append(body);ml.append(d)}const old=sel.value;sel.replaceChildren();for(const o of orders){const v=make('option','',ref(o.order_id)+' — '+eur(o.amount_cents));v.value=o.order_id;sel.append(v)}if(orders.some(o=>o.order_id===old))sel.value=old;selectOrder();showRequests();await loadMailQueue(mail,p);status.textContent='Gestion — préouverture uniquement'}catch(e){status.textContent='Chargement impossible : '+e.message}finally{b.disabled=false}}
form.onsubmit=async e=>{e.preventDefault();const o=selected();if(!o||!form.reportValidity())return;const cents=Math.round(Number(amt.value)*100);if(!Number.isSafeInteger(cents)||cents<1||cents>Number(o.amount_cents)){msg.textContent='Montant invalide.';return}save.disabled=true;cancel.disabled=true;try{const {data,error}=await db.from('test_refund_requests').upsert({order_id:o.order_id,amount_cents:cents,reason:reason.value,state:'prepared'},{onConflict:'order_id'}).select('*').single();if(error)throw error;requests[o.order_id]=data;selectOrder();showRequests();msg.textContent='Demande fictive enregistrée. Aucun remboursement Stripe effectué.'}catch(e){msg.textContent=e.message;save.disabled=false;cancel.disabled=!requests[o.order_id]||requests[o.order_id].state==='cancelled'}};
cancel.onclick=async()=>{const o=selected();if(!o||!requests[o.order_id]||!confirm('Annuler uniquement la demande fictive ?'))return;cancel.disabled=true;save.disabled=true;try{const {data,error}=await db.from('test_refund_requests').update({state:'cancelled'}).eq('order_id',o.order_id).select('*').single();if(error)throw error;requests[o.order_id]=data;selectOrder();showRequests();msg.textContent='Demande fictive annulée.'}catch(e){msg.textContent=e.message;cancel.disabled=false;save.disabled=false}};
sel.onchange=selectOrder;$('#preReload').onclick=load;
try{const {data:{user},error}=await db.auth.getUser();if(error||!user)throw Error('Connecte-toi depuis la gestion.');const {data:admin}=await db.from('admins').select('user_id').eq('user_id',user.id).maybeSingle();if(!admin)throw Error('Accès administrateur uniquement.');area.hidden=false;await load()}catch(e){status.textContent=e.message}

$('#mailConnectionTest').onclick=async()=>{if(!confirm("Envoyer un seul e-mail de connexion à la boîte MAXI SHOP ?"))return;const b=$('#mailConnectionTest'),m=$('#mailConnectionStatus');b.disabled=true;m.textContent='Test de connexion…';try{const {data,error}=await db.functions.invoke('maxishop-mail-connection-test',{body:{action:'test'}});if(error){let message='Connexion non confirmée. Vérifie Gmail et le journal Google avant toute nouvelle tentative.';try{message=(await error.context.json()).error||message}catch{}throw Error(message)}m.textContent=data?.state==='sent'?'Google a confirmé l’envoi. Vérifie ta boîte Gmail.':data?.state==='already_attempted'?'Une tentative a déjà été enregistrée. Vérifie Gmail et le journal Google ; aucun nouvel envoi.':'Envoi non confirmé. Vérifie le journal Google.';}catch(e){m.textContent=e.message;}finally{b.disabled=false;}};

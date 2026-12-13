import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const origin='https://maxishop974-preview.hoarauloan.workers.dev';
const account='acct_1UmF1F7qyfg7DzaK';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class HttpError extends Error{status:number;constructor(message:string,status=400){super(message);this.status=status}}
async function stripe(path:string,key:string,form?:URLSearchParams,idempotency?:string){
 const headers:Record<string,string>={Authorization:'Bearer '+key};
 if(form)headers['Content-Type']='application/x-www-form-urlencoded';
 if(idempotency)headers['Idempotency-Key']=idempotency;
 const r=await fetch('https://api.stripe.com/v1'+path,{method:form?'POST':'GET',headers,body:form,signal:AbortSignal.timeout(20000)});
 const body=await r.json();if(!r.ok){
 const err=body?.error??{};
 const safe=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_\[\].-]{1,120}$/.test(v)&&!/(sk_|rk_|pk_|whsec_|cs_|pi_)/i.test(v)?v:'';
 const diagnostic=[String(r.status),safe(err.type),safe(err.code),safe(err.param)].filter(Boolean).join(' / ');
 const requestId=r.headers.get('request-id')||'';
 const ref=/^req_[A-Za-z0-9]{1,120}$/.test(requestId)?' — '+requestId:'';
 const stage=path==='/account'?'Compte':form?'Création Checkout':'Lecture Checkout';
 console.warn('Stripe test',stage,diagnostic,ref);
 throw new HttpError('Stripe test — '+stage+' : '+diagnostic+ref,502);
 }
 return body;
}
Deno.serve(async(req)=>{
 if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return reply({error:'Origine non autorisée'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'Méthode interdite'},405);
 try{
 const auth=req.headers.get('authorization')||'';if(!auth.startsWith('Bearer '))throw new HttpError('Connexion administrateur requise',401);
 const url=Deno.env.get('SUPABASE_URL')!;
 const anon=Deno.env.get('SUPABASE_ANON_KEY')!;
 const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:auth}}});
 const {data:{user},error:authError}=await client.auth.getUser(auth.slice(7));
 if(authError||!user)throw new HttpError('Connexion administrateur requise',401);
 const {data:admin,error:adminErr}=await client.from('admins').select('user_id').eq('user_id',user.id).maybeSingle();
 if(adminErr||!admin)throw new HttpError('Accès administrateur uniquement',403);
 const body=await req.json();const id=body.order_id,action=body.action;
 if(typeof id!=='string'||!uuid.test(id)||!['create','verify'].includes(action))throw new HttpError('Requête invalide');
 const key=Deno.env.get('STRIPE_MAXISHOP_TEST_KEY')||'';
 if(!/^(sk_test_|rk_test_)/.test(key))throw new HttpError('Clé Stripe test MAXI SHOP non configurée',503);
 const actual=await stripe('/account',key);if(actual.id!==account)throw new HttpError('Ce compte Stripe ne correspond pas à MaxiShop test',503);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:order,error:orderErr}=await db.from('test_orders').select('id,status,subtotal_cents').eq('id',id).maybeSingle();
 if(orderErr||!order)throw new HttpError('Commande de test introuvable',404);
 const amount=Number(order.subtotal_cents);if(!Number.isSafeInteger(amount)||amount<50||amount>99999999)throw new HttpError('Montant de test invalide');
 let {data:p,error:readError}=await db.from('test_payments').select('*').eq('order_id',id).maybeSingle();if(readError)throw new Error('Lecture impossible');
 if(!p){
 if(action==='verify')return reply({state:'not_started'});
 if(order.status==='annulee')throw new HttpError('Commande de test annulée');
 const {error:insertErr}=await db.from('test_payments').upsert({order_id:id,amount_cents:amount},{onConflict:'order_id',ignoreDuplicates:true});
 if(insertErr)throw new Error('Enregistrement impossible');
 const r=await db.from('test_payments').select('*').eq('order_id',id).single();if(r.error)throw new Error('Lecture impossible');p=r.data;
 }
 if(Number(p.amount_cents)!==amount)throw new HttpError('Montant incohérent',409);
 let session;
 if(p.stripe_session_id){session=await stripe('/checkout/sessions/'+encodeURIComponent(p.stripe_session_id),key)}
 else {
 if(action==='verify')return reply({state:'pending'});
 if(order.status==='annulee')throw new HttpError('Commande de test annulée');
 // Ne jamais recréer une opération dont l’issue est incertaine après expiration de la fenêtre d’idempotence.
 if(Date.now()-Date.parse(p.created_at)>20*3600000)throw new HttpError('Test trop ancien : crée une nouvelle commande fictive',409);
 const form=new URLSearchParams({mode:'payment','allowed_payment_method_types[0]':'card','line_items[0][price_data][currency]':'eur','line_items[0][price_data][unit_amount]':String(amount),'line_items[0][price_data][product_data][name]':'MAXI SHOP — simulation de paiement','line_items[0][quantity]':'1','adaptive_pricing[enabled]':'false','automatic_tax[enabled]':'false',client_reference_id:id,'metadata[order_id]':id,'metadata[environment]':'maxishop-test',success_url:origin+'/orders.html?test_order='+id,cancel_url:origin+'/orders.html?test_order='+id,locale:'fr'});
 // Sandbox migration: no Checkout sessions existed when the v1 request format was retired.
 // Keep this v2 key stable for all subsequent retries; never rotate after ambiguous outcomes.
 session=await stripe('/checkout/sessions',key,form,'maxishop-test-v2-'+id);
 }
 if(session.livemode!==false||!/^cs_test_/.test(session.id)||session.client_reference_id!==id||session.metadata?.order_id!==id||session.metadata?.environment!=='maxishop-test'||session.currency!=='eur'||session.mode!=='payment'||session.amount_total!==amount||(p.stripe_session_id&&p.stripe_session_id!==session.id))throw new HttpError('Session Stripe incohérente',409);
 const state=session.payment_status==='paid'&&session.status==='complete'?'paid':session.status==='expired'?'expired':'pending';
 const r=await db.from('test_payments').update({stripe_session_id:session.id,payment_status:state,checked_at:new Date().toISOString()}).eq('order_id',id).neq('payment_status','paid');
 if(r.error)throw new Error('Mise à jour impossible');
 const current=await db.from('test_payments').select('payment_status').eq('order_id',id).single();if(current.error)throw new Error('Lecture impossible');
 if(current.data.payment_status==='paid')return reply({state:'paid'});
 if(action==='create'&&session.status==='open'&&state==='pending'&&order.status!=='annulee'&&typeof session.url==='string'&&new URL(session.url).origin==='https://checkout.stripe.com')return reply({state:'pending',url:session.url});
 return reply({state:current.data.payment_status});
 }catch(e){if(e instanceof HttpError)return reply({error:e.message},e.status);return reply({error:'Service de paiement test indisponible'},500)}
});
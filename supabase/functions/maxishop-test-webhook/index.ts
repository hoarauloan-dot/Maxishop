import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const account='acct_1UmF1F7qyfg7DzaK';
const allowed=new Set(['checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed']);
const enc=new TextEncoder();
const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
async function valid(raw:string,header:string,secret:string){
 const parts=header.split(',').map(p=>p.trim());const timestamps=parts.filter(p=>p.startsWith('t='));
 if(timestamps.length!==1)return false;
 const t=timestamps[0].slice(2);if(!/^\d{1,12}$/.test(t)||Math.abs(Date.now()/1000-Number(t))>300)return false;
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const data=enc.encode(t+'.'+raw);
 for(const part of parts){if(!/^v1=[a-f0-9]{64}$/i.test(part))continue;const sig=Uint8Array.from(part.slice(3).match(/../g)!,x=>parseInt(x,16));if(await crypto.subtle.verify('HMAC',key,sig,data))return true}
 return false;
}
async function stripe(path:string,key:string){const r=await fetch('https://api.stripe.com/v1'+path,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Stripe unavailable');return r.json()}
Deno.serve(async req=>{
 if(req.method!=='POST')return reply(405);
 const secret=Deno.env.get('STRIPE_MAXISHOP_TEST_WEBHOOK_SECRET')||'',key=Deno.env.get('STRIPE_MAXISHOP_TEST_KEY')||'';
 if(!secret.startsWith('whsec_')||! /^(sk_test_|rk_test_)/.test(key))return reply(503);
 try{
 const raw=await req.text();if(raw.length>1000000||!await valid(raw,req.headers.get('stripe-signature')||'',secret))return reply(400);
 const e=JSON.parse(raw);if(e.livemode!==false||e.account&&e.account!==account)return reply(400);
 if(!allowed.has(e.type))return reply(200);
 const s=e.data?.object;if(typeof e.id!=='string'||!/^evt_[A-Za-z0-9_]+$/.test(e.id)||typeof s?.id!=='string'||!/^cs_test_[A-Za-z0-9_]+$/.test(s.id))return reply(400);
 const acct=await stripe('/account',key);if(acct.id!==account)return reply(503);
 const session=await stripe('/checkout/sessions/'+encodeURIComponent(s.id),key);
 if(session.metadata?.environment!=='maxishop-test')return reply(200);
 const id=session.metadata?.order_id;
 if(session.id!==s.id||session.livemode!==false||typeof id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||session.client_reference_id!==id||session.mode!=='payment'||session.currency!=='eur'||!Number.isSafeInteger(session.amount_total)||session.amount_total<50)return reply(400);
 const state=session.payment_status==='paid'&&session.status==='complete'?'paid':session.status==='expired'?'expired':'pending';
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {error}=await db.rpc('reconcile_test_payment',{p_order:id,p_session:session.id,p_amount:session.amount_total,p_state:state,p_event:e.id,p_type:e.type});if(error)return reply(500);
 return reply(200);
 }catch{return reply(500)}
});
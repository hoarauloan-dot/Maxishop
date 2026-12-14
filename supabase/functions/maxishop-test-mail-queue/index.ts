import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
const enc=new TextEncoder(),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async req=>{
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 try{
 const timestamp=req.headers.get("x-maxishop-time")||"",signature=req.headers.get("x-maxishop-signature")||"";
 if(!/^\d{10}$/.test(timestamp)||Math.abs(Date.now()/1000-Number(timestamp))>300||!(/^[a-f0-9]{64}$/.test(signature)))return reply(401,{error:"Unauthorized"});
 const secret=Deno.env.get("MAXISHOP_MAIL_SECRET");
 if(!secret)return reply(503,{error:"Configuration missing"});
 if(Number(req.headers.get("content-length")||0)>1024)return reply(413,{error:"Request too large"});
 const raw=await req.text();if(raw.length>1024)return reply(413,{error:"Request too large"});
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const bytes=Uint8Array.from(signature.match(/../g)!,x=>parseInt(x,16));
 if(!await crypto.subtle.verify("HMAC",key,bytes,enc.encode("maxishop-mail-queue-v1."+timestamp+"."+raw)))return reply(401,{error:"Unauthorized"});
 let body;try{body=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
 if(!body||typeof body!=="object"||Array.isArray(body)||typeof body.claim!=="string"||!uuid.test(body.claim))return reply(400,{error:"Invalid request"});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
 if(body.action==="claim"&&Object.keys(body).length===2){
 const {data,error}=await db.rpc("claim_test_email_job",{p_claim:body.claim});
 if(error)return reply(503,{error:"Queue unavailable"});
 return reply(200,{ok:true,job:data??null});
 }
 if(body.action==="ack"&&Object.keys(body).length===4&&typeof body.job==="string"&&uuid.test(body.job)&&["sent","uncertain"].includes(body.result)){
 const {data,error}=await db.rpc("ack_test_email_job",{p_job:body.job,p_claim:body.claim,p_result:body.result});
 if(error)return reply(503,{error:"Acknowledgement unavailable"});
 return data===true?reply(200,{ok:true}):reply(409,{error:"Acknowledgement refused"});
 }
 return reply(400,{error:"Invalid request"});
 }catch{return reply(503,{error:"Queue unavailable"})}
});
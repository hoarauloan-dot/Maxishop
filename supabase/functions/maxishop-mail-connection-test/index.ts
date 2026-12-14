import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
const origin = "https://maxishop974-preview.hoarauloan.workers.dev";
const headers = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(req)=>{
 if(req.headers.get("origin") && req.headers.get("origin")!==origin)return reply(403,{error:"Origine non autorisée"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"Méthode non autorisée"});
 try{
 const auth=req.headers.get("authorization")||"";
 if(!auth.startsWith("Bearer "))return reply(401,{error:"Connexion requise"});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await db.auth.getUser();
 if(authError||!user)return reply(401,{error:"Connexion requise"});
 const {data:admin,error:adminError}=await db.from("admins").select("user_id").eq("user_id",user.id).maybeSingle();
 if(adminError||!admin)return reply(403,{error:"Accès administrateur uniquement"});
 const body=await req.json();
 if(body?.action!=="test"||Object.keys(body).length!==1)return reply(400,{error:"Test uniquement"});
 const secret=Deno.env.get("MAXISHOP_MAIL_SECRET");
 const url=Deno.env.get("MAXISHOP_MAIL_URL");
 if(!secret||!url)return reply(503,{error:"Configuration privée incomplète"});
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url))return reply(503,{error:"URL Apps Script non valide"});
 const signal=AbortSignal.timeout(20000);
 let response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret,action:"test"}),redirect:"manual",signal});
 if([301,302,303].includes(response.status)){
 const loc=response.headers.get("location");
 if(!loc)return reply(502,{error:"Redirection Google incomplète"});
 const next=new URL(loc,url);
 if(next.protocol!=="https:"||next.hostname!=="script.googleusercontent.com"||next.username||next.password||next.port)return reply(502,{error:"Redirection Google inattendue"});
 response=await fetch(next,{method:"GET",redirect:"error",signal});
 }
 if(!response.ok)return reply(502,{error:"Réponse Google indisponible"});
 const result=await response.json();
 if(result?.ok===true&&result?.sent===true)return reply(200,{state:"sent"});
 if(result?.ok===true&&result?.alreadyTested===true)return reply(200,{state:"already_attempted"});
 return reply(502,{error:"Google n'a pas confirmé l'envoi. Vérifie la configuration et le journal Apps Script."});
 }catch{return reply(502,{error:"Envoi non confirmé. Vérifie Gmail et le journal avant toute nouvelle tentative."})}
});

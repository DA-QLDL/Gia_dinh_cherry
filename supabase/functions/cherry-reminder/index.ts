import webpush from "npm:web-push@3.6.7";

const origin="https://gia-dinh-finance.vercel.app";
const base=Deno.env.get("SUPABASE_URL")!;
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const reply=(status:number,data:unknown)=>Response.json(data,{status,headers:cors});
const endpoint=/^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|(?:[a-z0-9-]+\.)?notify\.windows\.com)\/[a-zA-Z0-9._~/:?&=%+-]+$/;
async function dispatch(req:Request){
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{ok:false});
 const job=req.headers.get("x-cherry-job");
 let user=null,device=null;
 if(job){
  if(!/^[0-9a-f]{64}$/.test(job))return reply(401,{ok:false});
 }else{
  const jwt=req.headers.get("authorization");
  if(!jwt?.startsWith("Bearer ")||req.headers.get("origin")!==origin)return reply(401,{ok:false});
  const auth=await fetch(base+"/auth/v1/user",{headers:{apikey:key,Authorization:jwt}});
  if(!auth.ok)return reply(401,{ok:false});
  user=(await auth.json()).id;
  if(!user)return reply(401,{ok:false});
  const body=await req.json();
  device=body.device;
  if(typeof device!=="string"||!/^[a-f0-9-]{36}$/.test(device))return reply(400,{ok:false});
 }
 // Job secret and per-user device ownership are checked again by the database.
 const data=await fetch(base+"/rest/v1/rpc/cherry_push_batch",{method:"POST",headers,
  body:JSON.stringify({job_secret:job,test_user:user,test_device:device})});
 if(!data.ok)return reply(503,{ok:false});
 const batch=await data.json();
 if(!batch)return reply(401,{ok:false});
 if(!batch.devices.length)return reply(200,{ok:!user,status:user?"wait":"empty",sent:0});
 const result=await Promise.all(batch.devices.map(async (row:{id:string,subscription:{endpoint:string,keys:{p256dh:string,auth:string}}})=>{
  if(!endpoint.test(row.subscription.endpoint))return "error";
  try{
   await webpush.sendNotification(row.subscription,JSON.stringify({type:user?"test":"daily"}),{
    vapidDetails:{subject:origin,...batch.keys},TTL:user?60:3600,urgency:"normal",timeout:9000
   });
   return "sent";
  }catch(e){
   const status=(e as {statusCode?:number}).statusCode;
   if(status===404||status===410){
    await fetch(base+"/rest/v1/cherry_push_devices?id=eq."+row.id,{method:"DELETE",headers});
    return "expired";
   }
   return "error";
  }
 }));
 const sent=result.filter(t=>t==="sent").length;
 return reply(200,{ok:sent===result.length,sent,status:sent===result.length?"sent":result[0]==="expired"?"expired":"error"});
}
Deno.serve(async req=>{try{return await dispatch(req)}catch{return reply(503,{ok:false})}});

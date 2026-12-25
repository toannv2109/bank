"use strict";
const {requestSession,sameOriginPost} = require("../server/auth-session.cjs");
const ADMIN_ACTIONS = new Set(["catalog","headers","preview","publish"]);
function send(res,status,body){res.statusCode=status;res.end(JSON.stringify(body));}
function setup(){
  try{
    const url=new URL(process.env.SHEETS_API_URL||"");
    const secret=process.env.SHEETS_API_SECRET;
    if(url.protocol!=="https:"||url.hostname!=="script.google.com"||url.port||url.username||url.password||url.search||url.hash||
      !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)||!secret||secret.length<32||secret.length>512)return null;
    return {url:url.href,secret};
  }catch{return null;}
}
async function handler(req,res){
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Vary","Cookie");
  let payload;
  if(req.method==="GET"){
    const url=new URL(req.url||"/api/dashboard","http://localhost");
    const mode=url.searchParams.get("mode");
    if(mode==="admin"){
      if(!requestSession(req))return send(res,401,{ok:false,error:"LOGIN_REQUIRED"});
      payload={action:"admin"};
    }else{payload={action:"view"};}
  }else if(req.method==="POST"){
    if(!requestSession(req))return send(res,401,{ok:false,error:"LOGIN_REQUIRED"});
    if(!sameOriginPost(req))return send(res,403,{ok:false,error:"FORBIDDEN"});
    if(Number(req.headers["content-length"]||0)>1000000)return send(res,413,{ok:false,error:"LAYOUT_TOO_LARGE"});
    let body=req.body;
    if(typeof body==="string"){try{body=JSON.parse(body);}catch{return send(res,400,{ok:false,error:"BAD_REQUEST"});}}
    if(!body||typeof body!=="object"||Array.isArray(body)||!ADMIN_ACTIONS.has(body.action))return send(res,400,{ok:false,error:"BAD_REQUEST"});
    payload=body.action==="catalog"?{action:"catalog"}:
      body.action==="headers"?{action:"headers",sheetId:body.sheetId,headerRow:body.headerRow}:
      body.action==="preview"?{action:"preview",person:body.person}:
      {action:"publish",config:body.config,revision:body.revision};
  }else{res.setHeader("Allow","GET, POST");return send(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});}
  const cfg=setup();
  if(!cfg)return send(res,503,{ok:false,error:"SHEETS_NOT_CONFIGURED"});
  const request=JSON.stringify({...payload,secret:cfg.secret});
  if(request.length>400000)return send(res,413,{ok:false,error:"LAYOUT_TOO_LARGE"});
  try{
    const upstream=await fetch(cfg.url,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},
      body:request,redirect:"follow",signal:AbortSignal.timeout(25000)});
    if(!upstream.ok)return send(res,502,{ok:false,error:"SHEETS_UNAVAILABLE"});
    const data=await upstream.json();
    if(!data||typeof data!=="object")return send(res,502,{ok:false,error:"SHEETS_UNAVAILABLE"});
    if(!data.ok){
      const code=typeof data.error==="string"&&/^[A-Z_]{1,50}$/.test(data.error)?data.error:"SHEET_ERROR";
      return send(res,code==="CONFLICT"?409:code==="FORBIDDEN"?502:400,{ok:false,error:code==="FORBIDDEN"?"SHEETS_SECRET_MISMATCH":code});
    }
    // Public payload is shaped in Apps Script. Never provide catalog/preview data to anonymous callers.
    return send(res,200,data);
  }catch{return send(res,502,{ok:false,error:"SHEETS_UNAVAILABLE"});}
}
module.exports=handler;

"use strict";
const assert=require("node:assert/strict"),{test}=require("node:test");
const handler=require("../api/dashboard.js"),{createSession,getConfig,COOKIE_NAME}=require("../server/auth-session.cjs");
test("Vercel endpoint protects admin action, CSRF, secret and routes",async t=>{
  Object.assign(process.env,{ADMIN_USERNAME:"test",ADMIN_PASSWORD:"test-long-password",SESSION_SECRET:"s".repeat(64),
    SHEETS_API_URL:"https://script.google.com/macros/s/TEST_ID/exec",SHEETS_API_SECRET:"x".repeat(64)});
  const cookie=COOKIE_NAME+"="+createSession(getConfig()).token;
  const posted=[];
  t.mock.method(global,"fetch",async (url,opt)=>{
    assert.equal(url,process.env.SHEETS_API_URL);const b=JSON.parse(opt.body);posted.push(b);
    return {ok:true,json:async()=>({ok:true,people:[],action:b.action})};
  });
  async function ask(method,url,body,headers={}){
    const req={method,url,body,headers:{host:"example.vercel.app",...headers}},res={headers:{},setHeader(k,v){this.headers[k]=v;},end(x){this.data=JSON.parse(x);}};
    await handler(req,res);return res;
  }
  assert.equal((await ask("GET","/api/dashboard")).data.action,"view");
  assert.equal((await ask("GET","/api/dashboard?mode=admin")).statusCode,401);
  assert.equal((await ask("POST","/api/dashboard",{action:"publish"})).statusCode,401);
  assert.equal((await ask("GET","/api/dashboard?mode=admin",null,{cookie})).data.action,"admin");
  const good={cookie,origin:"https://example.vercel.app","x-bank-request":"1","content-type":"application/json"};
  assert.equal((await ask("POST","/api/dashboard",{action:"preview"},{...good,origin:"https://bad.example"})).statusCode,403);
  assert.equal((await ask("POST","/api/dashboard",{action:"catalog",secret:"spoof"},good)).data.action,"catalog");
  assert.equal(posted.at(-1).secret,process.env.SHEETS_API_SECRET);
  assert.equal((await ask("POST","/api/dashboard",{action:"view"},good)).statusCode,400);
  delete process.env.SHEETS_API_URL;assert.equal((await ask("GET","/api/dashboard")).statusCode,503);
});

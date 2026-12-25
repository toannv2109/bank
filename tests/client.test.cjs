"use strict";
const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("../dev-server.cjs");
function element(tag) {return { tag, children:[], className:"", dataset:{}, style:{setProperty(k,v){this[k]=v}},
  classList:{add(){},toggle(){}}, value:"", textContent:"", open:false, hidden:false,
  append(...x){this.children.push(...x)}, replaceChildren(...x){this.children=x}, setAttribute(){},
  showModal(){this.open=true}, close(){this.open=false}, focus(){},scrollIntoView(){},addEventListener(){} };}
test("client reads real HTTP session, login failure, admin render, reload restore and logout", async t => {
  Object.assign(process.env,{ADMIN_USERNAME:"clienttest",ADMIN_PASSWORD:"client-test-password",SESSION_SECRET:"y".repeat(64)});
  const server=createServer();await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port;
  const app=fs.readFileSync(__dirname+"/../public/app.js","utf8"), client=fs.readFileSync(__dirname+"/../public/auth-client.js","utf8");
  let cookie="", requests=0;const storage=new Map();
  function boot(){
    const els=new Map(), callbacks={};
    const get=id=>{if(!els.has(id))els.set(id,element("id:"+id));return els.get(id)};
    const doc={body:{dataset:{mode:"viewer"}},hidden:false,createElement:element,getElementById:get,addEventListener(){}};
    const ctx=vm.createContext({document:doc,window:{addEventListener:(k,f)=>callbacks[k]=f},location:{search:""},
      URLSearchParams,confirm:()=>true,crypto:require("node:crypto"),setTimeout:()=>1,clearTimeout(){},setInterval(){},
      localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
      fetch:async (path,options)=>{
        requests++; const headers={...options.headers};
        if(cookie)headers.cookie=cookie;
        if(options.method==="POST")headers.origin=base;
        const r=await fetch(base+path,{...options,headers});
        const s=r.headers.get("set-cookie");
        if(s) cookie=s.includes("Max-Age=0")?"":s.split(";")[0];
        return r;
      }
    });
    vm.runInContext(app,ctx);vm.runInContext(client,ctx);
    return { get, ctx, doc, callbacks };
  }
  const waitFor=async pred=>{for(let i=0;i<100;i++){if(pred())return;await new Promise(r=>setTimeout(r,10));}assert.fail("Timed out");};
  const ev={preventDefault(){}};
  let b=boot(); await waitFor(()=>requests>=1);
  assert.equal(b.doc.body.dataset.mode,"viewer");
  b.get("loginButton").onclick();
  assert.equal(b.get("loginDialog").open,true);
  b.get("loginUsername").value="clienttest";b.get("loginPassword").value="bad";
  await b.get("loginForm").onsubmit(ev);
  assert.match(b.get("loginError").textContent,/Sai tài khoản/);
  assert.equal(b.doc.body.dataset.mode,"viewer");
  b.get("loginPassword").value="client-test-password";
  await b.get("loginForm").onsubmit(ev);
  assert.equal(b.doc.body.dataset.mode,"admin");
  assert.equal(b.get("loginDialog").open,false);
  assert.equal(b.get("loginPassword").value,"");
  assert.ok(cookie.startsWith("__Host-bank_session="));
  assert.equal(b.get("adminControls").hidden,false);
  // After reload: start in viewer and restore on authenticated server response.
  b=boot();await waitFor(()=>b.doc.body.dataset.mode==="admin");
  assert.equal(b.get("adminControls").hidden,false);
  await b.get("logoutButton").onclick();
  assert.equal(b.doc.body.dataset.mode,"viewer");
  assert.equal(b.get("adminControls").hidden,true);
  assert.equal(cookie,"");
  const descendants=n=>[n,...n.children.flatMap(descendants)];
  assert.equal(descendants(b.get("tables")).filter(n=>n.tag==="button"||n.tag==="input").length,0);
});

"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),{test}=require("node:test");
function element(tag){
  let value="";
  return {tag,children:[],className:"",dataset:{},style:{setProperty(k,v){this[k]=v}},classList:{add(){},toggle(){}},
  set value(v){value=String(v);},get value(){return value;},textContent:"",open:false,hidden:false,
  append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x;value=x.find(el=>el.tag==="option")?.value||"";},
  setAttribute(){},showModal(){this.open=true},close(){this.open=false},focus(){},scrollIntoView(){},addEventListener(){}};
}
test("V10 frontend: add person, sheet catalog, auto map, preview, publish, viewer only",async()=>{
  const els=new Map(),get=id=>{if(!els.has(id))els.set(id,element("id:"+id));return els.get(id)};
  const clone=x=>JSON.parse(JSON.stringify(x));let published=null,lastPublish=null,lastPreview=null,revision=0;
  const headers=["Name","Số tiền gửi","Ngày gửi","Ngày hiện tại","Số ngày đã gửi","Lãi","Ngày rút","Lãi nhận","", "Nội dung","Giá trị"].map((label,i)=>({letter:String.fromCharCode(65+i),label}));
  const api=async(path,opt)=>{
    const b=opt.body?JSON.parse(opt.body):{};
    let data;
    if(path.includes("?mode="))data={ok:true,revision,hasConfig:!!published,columns:published?.columns||[],people:published?.people||[]};
    if(b.action==="catalog")data={ok:true,sheets:[{id:0,name:"Thanh"}]};
    if(b.action==="headers"){assert.equal(b.sheetId,0);data={ok:true,headers};}
    if(b.action==="preview"){
      lastPreview=clone(b.person);const person=clone(b.person);
      person.rows=[{id:"sheet-0-2",values:{amount:"100,000,000",today:"25/12/2026",name:"Thanh"},cellFormats:{},format:{}}];
      person.summary.rows[0].cells={label:"Tổng lãi",value:"300,000"};
      data={ok:true,person};
    }
    if(b.action==="publish"){
      lastPublish=clone(b);const config=clone(b.config);config.people[0].rows=[{id:"sheet-0-2",values:{amount:"100,000,000",name:"Thanh"}}];
      config.people[0].summary.rows[0].cells={label:"Tổng lãi",value:"300,000"};
      published=config;revision++;data={ok:true,revision,hasConfig:true,...config};
    }
    if(!data)throw new Error("unexpected request "+path);
    return {ok:true,json:async()=>clone(data)};
  };
  const context=vm.createContext({console,document:{body:{dataset:{mode:"viewer"}},createElement:element,getElementById:get,addEventListener(){},hidden:false},
    window:{addEventListener(){}},localStorage:{getItem:()=>null,setItem:()=>assert.fail("Unexpected local save")},confirm:()=>true,
    crypto:require("node:crypto"),fetch:api,setInterval(){},setTimeout:()=>1,clearTimeout(){}});
  vm.runInContext(fs.readFileSync(__dirname+"/../public/app.js","utf8"),context);
  vm.runInContext(fs.readFileSync(__dirname+"/../public/dashboard-client.js","utf8"),context);
  const run=s=>vm.runInContext(s,context),waitFor=async p=>{for(let i=0;i<100;i++){if(p())return;await new Promise(r=>setTimeout(r,5));}assert.fail("timeout");};
  await waitFor(()=>run("DASHBOARD_READY")&&!run("dashboardLoading"));
  assert.equal(run("people.length"),0);
  run("setAdminMode(true)");await waitFor(()=>run("DASHBOARD_READY")&&!run("dashboardLoading"));
  get("addPerson").onclick();get("personName").value="Thanh";get("initialRows").value="2";get("personForm").onsubmit({preventDefault(){}});
  assert.equal(run("people.length"),1);assert.equal(run("dashboardDirty"),true);
  const personId=run("people[0].id");
  await run("showMappingDialog("+JSON.stringify(personId)+")");
  get("mapSheet").value="0";get("mapSheet").onchange();
  await waitFor(()=>!run("mapBusy"));
  assert.equal(run("mapDraft.columns[1].sourceCol"),"B");
  assert.equal(get("mapKeyCol").value,"B");
  get("mapSummaryStart").value="J2";get("mapSummaryRange").onclick();
  assert.equal(run("mapDraft.summary.rows[0].sources.value"),"K2");
  await get("previewMapping").onclick();assert.equal(lastPreview.source.sheetId,0);
  assert.equal(lastPreview.source.keyCol,"B");assert.equal(get("mappingDialog").open,true);
  await get("applyMapping").onclick();assert.equal(get("mappingDialog").open,false);
  assert.equal(run("people[0].rows[0].values.amount"),"100,000,000");
  const table=get("tables").children[0].children.find(el=>el.className==="table-scroll").children[0];
  assert.equal(table.children[0].children.length,8); // mapped rows cannot be deleted in Dashboard
  await get("publishDashboard").onclick();
  assert.equal(lastPublish.revision,0);
  assert.equal(lastPublish.config.people[0].columns[1].sourceCol,"B");
  assert.ok(!JSON.stringify(lastPublish).includes("100,000,000")); // calculated values not stored in layout
  assert.equal(run("dashboardDirty"),false);
  run("setAdminMode(false)");await waitFor(()=>run("DASHBOARD_READY")&&!run("dashboardLoading"));
  const walk=n=>[n,...n.children.flatMap(walk)];
  assert.equal(walk(get("tables")).filter(n=>n.tag==="input"||n.tag==="button").length,0);
  assert.equal(run("people.length"),1);
});

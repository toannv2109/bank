"use strict";
const fs=require("node:fs"),vm=require("node:vm"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const {test}=require("node:test");
function letter(n){let a=0;for(const c of n)a=a*26+c.charCodeAt(0)-64;return a;}
class FakeSheet {
  constructor(id,name,data=[]){this.id=id;this.name=name;this.data=data;this.hidden=false;}
  getName(){return this.name;}getSheetId(){return this.id;}isSheetHidden(){return this.hidden;}hideSheet(){this.hidden=true;}
  getMaxRows(){return 10000;}getMaxColumns(){return 100;}
  getLastRow(){return this.data.length;}
  getLastColumn(){return Math.max(0,...this.data.map(r=>r.length));}
  getRange(row,col,n=1,m=1){
    const sheet=this;
    const raw=()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>sheet.data[row+i-1]?.[col+j-1]??""));
    return {getValues:raw,getDisplayValues(){return raw().map(r=>r.map(String));},getDisplayValue(){return String(raw()[0][0]);},
      setValues(rows){for(let i=0;i<rows.length;i++){let dest=sheet.data[row+i-1]||(sheet.data[row+i-1]=[]);for(let j=0;j<rows[i].length;j++)dest[col+j-1]=rows[i][j];}}};
  }
  getRangeList(refs){return {getRanges:()=>refs.map(ref=>{let m=ref.match(/^([A-Z]+)(\d+)$/);return this.getRange(Number(m[2]),letter(m[1]));})};}
}
function fixture(){
  const data=[["Name","Số tiền gửi","Ngày gửi","Lãi","PRIVATE","","","","","Nội dung","Giá trị"],
    ["Thanh","100,000,000","05/02/2026","1,234","HIDDEN-PRIVATE-VALUE","","","","","Tổng lãi","1,234"],
    ["","", "", "99", "HIDDEN-BLANK","","","","","Lãi cũ","900"],
    ["Thanh","200,000,000","06/02/2026","2,345","HIDDEN-2","","","","","Đã nhận","500"]];
  const sheet=new FakeSheet(0,"Thanh",data), hidden=new FakeSheet(4,"Hidden",[["private tab"]]);hidden.hidden=true;
  const tabs=[sheet,hidden],ss={getId:()=>"fake-sheet",getSheets:()=>tabs,getSheetByName:n=>tabs.find(s=>s.name===n),
    insertSheet:n=>{const x=new FakeSheet(33,n);tabs.push(x);return x;}};
  const props=new Map(), secret="test-only-secret".repeat(4);
  props.set("BANK_SHEET_ID","fake-sheet");props.set("BANK_API_SECRET",secret);
  const context=vm.createContext({console,SpreadsheetApp:{openById:()=>ss,getActiveSpreadsheet:()=>ss,flush(){}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
    Utilities:{getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:"sha256"},computeDigest:(_,s)=>[...crypto.createHash("sha256").update(s).digest()]},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    ContentService:{MimeType:{JSON:"json"},createTextOutput:body=>({body,setMimeType(){return this;}})}
  });
  vm.runInContext(fs.readFileSync(__dirname+"/../google-apps-script/Code.gs","utf8"),context);
  const call=(action,payload={},key=secret)=>{context.event={postData:{contents:JSON.stringify({action,...payload,secret:key})}};return JSON.parse(vm.runInContext("doPost(event).body",context));};
  return {call,ss,sheet,props,secret,hidden};
}
function config(){
  const cols=[{key:"name",label:"Name",width:100,visible:true,sourceCol:"A"},
    {key:"amount",label:"Số tiền gửi",width:140,visible:true,sourceCol:"B",numeric:true},
    {key:"interest",label:"Lãi",width:110,visible:true,sourceCol:"D",numeric:true},
    {key:"secret",label:"Không công bố",width:100,visible:false,sourceCol:"E"}];
  return {columns:cols.map(c=>{const x={...c};delete x.sourceCol;return x;}),
    people:[{id:"person-thanh",name:"Thanh",source:{sheetId:0,headerRow:1,startRow:2,endRow:0,keyCol:"B"},
      columns:cols,rows:[{id:"sheet-0-2",values:{amount:"STALE-LOCAL"},format:{bg:"#ff0000"},cellFormats:{secret:{bg:"#abc123"}}}],
      summary:{columns:[{key:"label",label:"Nội dung",width:140},{key:"value",label:"Giá trị",width:110}],
        rows:[{id:"summary-total",metric:"total",cells:{label:"Nhãn cũ",value:"STALE-LOCAL"},sources:{label:"J2",value:"K2"}},
          {id:"summary-old",metric:"old",cells:{label:"Lãi cũ"},sources:{value:"K3"}}]}}]};
}
test("Apps Script: secret, mapping, dynamic rows, exact summary cells, public filtering, config persistence and conflict",()=>{
  const {call,ss,sheet,hidden}=fixture(),cfg=config();
  assert.equal(call("view",{},"bad").error,"FORBIDDEN");
  assert.equal(call("view").hasConfig,false);
  assert.deepEqual(call("catalog").sheets.map(x=>x.id),[0]);
  assert.equal(call("headers",{sheetId:0,headerRow:1}).headers[1].label,"Số tiền gửi");
  const preview=call("preview",{person:cfg.people[0]});assert.equal(preview.ok,true);
  assert.equal(preview.person.rows.length,2);assert.equal(preview.person.rows[0].values.amount,"100,000,000");
  assert.equal(preview.person.rows[0].format.bg,"#ff0000");assert.equal(preview.person.summary.rows[0].cells.label,"Tổng lãi");
  assert.equal(preview.person.summary.rows[0].cells.value,"1,234");
  assert.equal(call("view").people.length,0); // preview cannot publish
  const saved=call("publish",{revision:0,config:cfg});assert.equal(saved.ok,true);assert.equal(saved.revision,1);
  const technical=ss.getSheetByName("_BANK_DASHBOARD_CONFIG");assert.ok(technical.isSheetHidden());
  assert.ok(!JSON.stringify(technical.data).includes("STALE-LOCAL"));
  const publicState=call("view");assert.equal(publicState.people.length,1);
  assert.equal(publicState.people[0].columns.length,3);
  assert.ok(!JSON.stringify(publicState).includes("HIDDEN-PRIVATE-VALUE"));
  assert.ok(!JSON.stringify(publicState).includes("sourceCol"));assert.ok(!JSON.stringify(publicState).includes("sheetId"));
  assert.ok(!JSON.stringify(publicState).includes("secret"));
  assert.equal(publicState.people[0].rows[0].format.bg,"#ff0000");
  assert.equal(call("admin").people[0].rows[0].values.secret,"HIDDEN-PRIVATE-VALUE");
  assert.equal(call("publish",{revision:0,config:cfg}).error,"CONFLICT");
  sheet.data.push(["Thanh","300,000,000","09/02/2026","3,456"]);sheet.data[1][10]="5,000";
  const refreshed=call("view");assert.equal(refreshed.people[0].rows.length,3);
  assert.equal(refreshed.people[0].summary.rows[0].cells.value,"5,000");
  let bad=config();bad.people[0].source.keyCol="";assert.equal(call("publish",{revision:1,config:bad}).error,"KEY_COLUMN_REQUIRED");
  bad=config();bad.people[0].source.sheetId=4;assert.equal(call("publish",{revision:1,config:bad}).error,"SOURCE_MISSING");
  assert.equal(call("admin").revision,1);
  sheet.hidden=true;const missing=call("view");assert.ok(missing.hasIssues);assert.equal(missing.people[0].rows.length,0);
  assert.equal(missing.people[0].summary.rows[0].cells.value,undefined);
});

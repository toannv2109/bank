const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
function element(tag){return {tag,children:[],className:'',dataset:{},style:{setProperty(k,v){this[k]=v}},classList:{add(){},toggle(){}},value:'',textContent:'',open:false,hidden:false,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},setAttribute(){},showModal(){this.open=true},close(){this.open=false},focus(){},scrollIntoView(){}}}
const elements=new Map(),storage=new Map(),listeners={};
const get=id=>{if(id==='demoSwitch')return null;if(!elements.has(id))elements.set(id,element('id:'+id));return elements.get(id)};
const context=vm.createContext({window:{addEventListener:(k,f)=>listeners[k]=f},document:{body:{dataset:{mode:'admin'}},createElement:element,getElementById:get,addEventListener:(k,f)=>listeners[k]=f},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},confirm:()=>true,crypto:require('node:crypto')});
const src=fs.readFileSync(__dirname+'/../public/app.js','utf8');
vm.runInContext(src,context);
assert.equal(vm.runInContext("IS_ADMIN",context),false);
assert.equal(get("tables").children.length,1);
assert.equal(vm.runInContext("people.length",context),0);
vm.runInContext("setAdminMode(true); DASHBOARD_READY=true; people=loadPeople(); render()",context);
const run=s=>vm.runInContext(s,context);
const section=(i=0)=>get('tables').children[i];
const table=(i=0)=>section(i).children.find(el=>el.className==='table-scroll').children[0];
const cell=(row,col,i=0)=>table(i).children[2].children[row].children[col];
const summary=(i=0)=>section(i).children.find(el=>el.className==='summary-row').children[1].children[1].children[0];
const ev=(extra={})=>({preventDefault(){},...extra});
const click=(r,c,extra={})=>cell(r,c).onclick(ev(extra));
const toolbar=()=>section(0).children.find(el=>el.className==='paint-hint paint-toolbar').children[1];
const apply=()=>toolbar().children[2].onclick();
const clearSelection=()=>toolbar().children[1].onclick();
const submit=()=>get('colorForm').onsubmit(ev());
const count=()=>run('paintSelected.size');
const fill=val=>{get('backgroundColor').value=val;get('useBackground').checked=true;get('useForeground').checked=false;submit()};
assert.equal(cell(0,0).onclick,undefined);
section(0).children[0].children[1].children[2].onclick();
assert.equal(count(),0);
click(0,0);
assert.equal(count(),1);
assert.equal(get('colorDialog').open,false);
click(2,3,{ctrlKey:true});
assert.equal(count(),2);
click(4,5,{metaKey:true});
assert.equal(count(),3);
apply();assert.equal(get('colorDialog').open,true);assert.match(get('colorTarget').textContent,/3 ô/);
fill('#fcf1af');
assert.equal(cell(0,0).style['background-color'],'#fcf1af');
assert.equal(cell(2,3).style['background-color'],'#fcf1af');
assert.equal(cell(4,5).style['background-color'],'#fcf1af');
assert.equal(cell(1,1).style['background-color'],undefined);
// Shift rectangular range
clearSelection();
click(0,1);click(2,3,{shiftKey:true});assert.equal(count(),9);
apply();fill('#cfe8fa');
assert.equal(cell(0,1).style['background-color'],'#cfe8fa');
assert.equal(cell(2,3).style['background-color'],'#cfe8fa');
assert.equal(cell(1,2).style['background-color'],'#cfe8fa');
assert.equal(cell(2,4).style['background-color'],undefined);
// Drag select rectangle, post-pointerup click must not collapse selection.
clearSelection();
cell(1,2).onpointerdown(ev({button:0,pointerType:'mouse'}));
cell(3,4).onpointerenter(ev({buttons:1}));assert.equal(count(),9);
listeners.pointerup();
cell(3,4).onclick(ev());assert.equal(count(),9);
apply();fill('#d5efcc');assert.equal(cell(3,4).style['background-color'],'#d5efcc');
// Multi-tap mode also works between the two tables for same person.
clearSelection();toolbar().children[0].onclick();
click(0,5);summary(0).children[2].children[3].children[1].onclick(ev());
assert.equal(count(),2);apply();fill('#f2d7f2');
assert.equal(cell(0,5).style['background-color'],'#f2d7f2');
assert.equal(summary(0).children[2].children[3].children[1].style['background-color'],'#f2d7f2');
assert.equal(cell(0,5,1).style['background-color'],undefined);
// Row/column scope dedup over several selected cells.
clearSelection();toolbar().children[0].onclick(); // off
click(0,4);click(1,5,{shiftKey:true});assert.equal(count(),4);
apply();get('colorScope').value='row';get('colorScope').onchange();assert.match(get('colorTarget').textContent,/2 hàng/);fill('#ffd5d5');
assert.equal(run('people[0].rows[0].format.bg'),'#ffd5d5');
assert.equal(run('people[0].rows[1].format.bg'),'#ffd5d5');
apply();get('colorScope').value='column';get('colorScope').onchange();assert.match(get('colorTarget').textContent,/2 cột/);fill('#ddddef');
assert.equal(run('people[0].columnFormats.days.bg'),'#ddddef');
assert.equal(run('people[0].columnFormats.interest.bg'),'#ddddef');
assert.equal(storage.size,0); // layout is not silently saved in this browser
// clear selected cell colors only, not row or column layers
apply();get('clearColor').onclick();
assert.equal(run('people[0].rows[0].format.bg'),'#ffd5d5');
assert.equal(run('people[0].columnFormats.days.bg'),'#ddddef');
// finish resets selection and mode
section(0).children[0].children[1].children[2].onclick();
assert.equal(count(),0);assert.equal(run('paintPersonId'),'');
console.log('PASS: Ctrl/Cmd multi-cell, Shift rectangle, drag rectangle, tap multi, both tables, row/column dedup, color persistence and clear');

// Auth role downgrade removes controls and inputs but preserves formatting.
run("const publishedSnapshot=clone(people);setAdminMode(false);DASHBOARD_READY=true;people=publishedSnapshot;render()");
const walk=node=>[node,...node.children.flatMap(walk)];
assert.equal(walk(get("tables")).filter(el=>["button","input"].includes(el.tag)).length,0);
assert.equal(get("adminControls").hidden,true);
assert.equal(get("loginButton").hidden,false);
assert.equal(get("logoutButton").hidden,true);
assert.equal(table(0).children[0].children.length,8);
assert.equal(cell(0,0).style["background-color"],"#fcf1af");
assert.equal(cell(0,0).onclick,undefined);
get("addPerson").onclick();
assert.equal(get("personDialog").open,false);
run("setAdminMode(true)");
assert.equal(get("loginButton").hidden,true);
assert.equal(get("logoutButton").hidden,false);
assert.equal(get("adminControls").hidden,false);
console.log("PASS: initial viewer, admin mode, logout read-only role, preserved data and controls");

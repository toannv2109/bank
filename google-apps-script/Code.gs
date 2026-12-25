/* Sổ tiền gửi V10 — dán toàn bộ vào Apps Script gắn với Google Sheets.
 * Chỉ cập nhật bảng cấu hình ẩn; không ghi/sửa công thức hoặc số liệu gốc.
 * Chạy setupBank một lần từ trình soạn thảo, rồi Deploy Web app.
 */
const BANK_CONFIG_SHEET = "_BANK_DASHBOARD_CONFIG";
const BANK_MAX_PEOPLE = 30;
const BANK_MAX_COLS = 40;
const BANK_MAX_ROWS = 500;
const BANK_MAX_SCAN = 5000;
const BANK_MAX_SOURCE_COL = 100; // A:CV
const BANK_MAX_PAYLOAD = 400000;
const BANK_MAX_VISIBLE_CELLS = 30000;
function setupBank() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Phải mở Apps Script từ Google Sheets gốc.");
  const props = PropertiesService.getScriptProperties();
  props.setProperty("BANK_SHEET_ID", ss.getId());
  if (!props.getProperty("BANK_API_SECRET")) {
    props.setProperty("BANK_API_SECRET", (Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,""));
  }
  console.log("Đã thiết lập. Vào Project Settings > Script Properties, sao chép BANK_API_SECRET vào Vercel (SHEETS_API_SECRET).");
}
function doGet() { return bankJson_({ok:false,error:"POST_REQUIRED"}); }
function bankJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function bankFail_(code) { const e = new Error(code); e.bankCode=code; throw e; }
function bankSafeEqual_(a,b) {
  if(typeof a !== "string" || typeof b !== "string" || a.length > 512 || b.length > 512) return false;
  const x=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,a);
  const y=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b);
  let diff=0; for(let i=0;i<x.length;i++) diff |= x[i]^y[i]; return diff===0;
}
function doPost(e) {
  try {
    const raw=e&&e.postData&&e.postData.contents;
    if(!raw || raw.length>BANK_MAX_PAYLOAD) return bankJson_({ok:false,error:"BAD_REQUEST"});
    let b; try{b=JSON.parse(raw);}catch(_){return bankJson_({ok:false,error:"BAD_REQUEST"});}
    const props=PropertiesService.getScriptProperties(), secret=props.getProperty("BANK_API_SECRET");
    if(!secret || secret.length<32 || !bankSafeEqual_(b&&b.secret,secret)) return bankJson_({ok:false,error:"FORBIDDEN"});
    const spreadsheetId=props.getProperty("BANK_SHEET_ID");
    if(!spreadsheetId) bankFail_("SHEET_NOT_CONFIGURED");
    const ss=SpreadsheetApp.openById(spreadsheetId);
    if(b.action==="catalog") return bankJson_({ok:true,sheets:bankCatalog_(ss)});
    if(b.action==="headers") return bankJson_({ok:true,headers:bankHeaders_(ss,b.sheetId,b.headerRow)});
    if(b.action==="preview") {
      const p=bankPerson_(b.person);
      return bankJson_({ok:true,person:bankMaterializePerson_(ss,p)});
    }
    if(b.action==="view" || b.action==="admin") {
      const stored=bankReadConfig_(ss);
      const state=bankMaterialize_(ss,stored.config, false);
      return bankJson_({ok:true,revision:stored.revision,updatedAt:stored.updatedAt,
        people:b.action==="view"?state.people.map(bankPublicPerson_):state.people,hasIssues:state.warnings.length>0,
        ...(b.action==="admin"?{columns:state.columns,warnings:state.warnings}:{}), hasConfig:stored.revision>0});
    }
    if(b.action==="publish") {
      const cfg=bankCleanConfig_(b.config);
      const lock=LockService.getScriptLock();
      if(!lock.tryLock(10000)) bankFail_("BUSY");
      try {
        const old=bankReadConfig_(ss);
        if(!Number.isInteger(b.revision) || b.revision!==old.revision) bankFail_("CONFLICT");
        const state=bankMaterialize_(ss,cfg,true); // Validate mappings before saving.
        const revision=old.revision+1, updatedAt=new Date().toISOString();
        bankWriteConfig_(ss,cfg,revision,updatedAt);
        return bankJson_({ok:true,revision,updatedAt,hasConfig:true,people:state.people,columns:state.columns,warnings:[]});
      } finally { lock.releaseLock(); }
    }
    bankFail_("BAD_ACTION");
  } catch(err) {
    // Never return stack traces, spreadsheet IDs or secrets.
    return bankJson_({ok:false,error:err&&err.bankCode?err.bankCode:"SHEET_ERROR"});
  }
}
function bankCatalog_(ss) {
  return ss.getSheets().filter(s=>s.getName()!==BANK_CONFIG_SHEET&&!s.isSheetHidden())
    .map(s=>({id:s.getSheetId(),name:s.getName(),lastRow:s.getLastRow(),lastColumn:Math.min(BANK_MAX_SOURCE_COL,s.getLastColumn())}));
}
function bankSheet_(ss,id) {
  if(!Number.isInteger(id)||id<0) bankFail_("INVALID_MAPPING");
  const s=ss.getSheets().find(x=>x.getSheetId()===id);
  if(!s || s.getName()===BANK_CONFIG_SHEET || s.isSheetHidden()) bankFail_("SOURCE_MISSING");
  return s;
}
function bankColLetter_(n) {let s="";while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
function bankColNum_(s) {
  if(typeof s!=="string" || !/^[A-Z]{1,3}$/.test(s)) bankFail_("INVALID_MAPPING");
  let n=0; for (const c of s) n=n*26+c.charCodeAt(0)-64;
  if(n<1||n>BANK_MAX_SOURCE_COL)bankFail_("INVALID_MAPPING"); return n;
}
function bankCell_(s) {
  if(typeof s!=="string"||!/^([A-Z]{1,3})[1-9][0-9]{0,5}$/.test(s)) bankFail_("INVALID_MAPPING");
  const m=s.match(/^([A-Z]+)([0-9]+)$/);return {col:bankColNum_(m[1]),row:Number(m[2])};
}
function bankHeaders_(ss,id,row) {
  const s=bankSheet_(ss,id);
  if(!Number.isInteger(row)||row<1||row>s.getMaxRows())bankFail_("INVALID_MAPPING");
  const max=Math.min(BANK_MAX_SOURCE_COL,s.getMaxColumns(),Math.max(s.getLastColumn(),12));
  const values=s.getRange(row,1,1,max).getDisplayValues()[0];
  return values.map((value,i)=>({letter:bankColLetter_(i+1),label:String(value).slice(0,160)}));
}
function bankObj_(x){return x&&typeof x==="object"&&!Array.isArray(x);}
function bankText_(x,max=200){return typeof x==="string"?x.slice(0,max):"";}
function bankKey_(x){return typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x)&&!["__proto__","constructor","prototype"].includes(x);}
function bankId_(x){if(!bankKey_(x))bankFail_("INVALID_LAYOUT");return x;}
function bankFormat_(x){const o={};if(/^#[0-9a-f]{6}$/i.test(x&&x.bg||""))o.bg=x.bg;if(/^#[0-9a-f]{6}$/i.test(x&&x.fg||""))o.fg=x.fg;return o;}
function bankFormats_(x,keys){const out={};if(bankObj_(x))for(const key of keys)if(Object.prototype.hasOwnProperty.call(x,key)){const f=bankFormat_(x[key]);if(Object.keys(f).length)out[key]=f;}return out;}
function bankStyle_(x,keys){return {format:bankFormat_(x&&x.format),cellFormats:bankFormats_(x&&x.cellFormats,keys)};}
function bankCols_(cols,summary=false){
  if(!Array.isArray(cols)||!cols.length||cols.length>BANK_MAX_COLS)bankFail_("INVALID_LAYOUT");
  const out=cols.map(c=>{
    if(!bankObj_(c))bankFail_("INVALID_LAYOUT");
    const key=bankId_(c.key),label=bankText_(c.label,100).trim();
    if(!label||!Number.isFinite(c.width)||c.width<60||c.width>500)bankFail_("INVALID_LAYOUT");
    const o={key,label,width:c.width};
    if(!summary){o.visible=c.visible===true;o.numeric=c.numeric===true;if(c.sourceCol){bankColNum_(c.sourceCol);o.sourceCol=c.sourceCol;}}
    return o;
  });
  if(new Set(out.map(c=>c.key)).size!==out.length||(!summary&&!out.some(c=>c.visible)))bankFail_("INVALID_LAYOUT");
  if(summary&&(!out.some(c=>c.key==="label")||!out.some(c=>c.key==="value")))bankFail_("INVALID_LAYOUT");
  return out;
}
function bankSource_(src){
  if(!src||src.sheetId===null||src.sheetId===undefined||src.sheetId==="")return null;
  const {sheetId,headerRow,startRow,endRow,keyCol}=src;
  if(!Number.isInteger(sheetId)||sheetId<0||!Number.isInteger(headerRow)||headerRow<1||headerRow>100000||
    !Number.isInteger(startRow)||startRow<=headerRow||startRow>100000||
    !Number.isInteger(endRow)||endRow<0||(endRow!==0&&(endRow<startRow||endRow-startRow+1>BANK_MAX_SCAN)))bankFail_("INVALID_MAPPING");
  if(keyCol)bankColNum_(keyCol);
  if(endRow===0&&!keyCol)bankFail_("KEY_COLUMN_REQUIRED");
  return {sheetId,headerRow,startRow,endRow,keyCol:keyCol||""};
}
function bankPerson_(p){
  if(!bankObj_(p))bankFail_("INVALID_LAYOUT");
  const id=bankId_(p.id),name=bankText_(p.name,100).trim();
  if(!name)bankFail_("INVALID_LAYOUT");
  const columns=bankCols_(p.columns),keys=columns.map(c=>c.key),source=bankSource_(p.source);
  if(source&&!columns.some(c=>c.visible&&c.sourceCol))bankFail_("INVALID_MAPPING");
  const rawRows=Array.isArray(p.rows)?p.rows:[];
  if(rawRows.length>BANK_MAX_ROWS)bankFail_("ROW_LIMIT");
  const rows=rawRows.map(r=>{
    const o={id:bankId_(r.id),...bankStyle_(r,keys),values:{}};
    // Values are never stored as configuration; individual per-cell overrides are A1 references.
    if(!source&&bankObj_(r.sources)){o.sources={};for(const k of keys){if(r.sources[k]){bankCell_(r.sources[k]);o.sources[k]=r.sources[k];}}}
    return o;
  });
  if(new Set(rows.map(r=>r.id)).size!==rows.length)bankFail_("INVALID_LAYOUT");
  const sum=p.summary;if(!bankObj_(sum)||!Array.isArray(sum.rows)||sum.rows.length>100)bankFail_("INVALID_LAYOUT");
  const scols=bankCols_(sum.columns,true),skeys=scols.map(c=>c.key);
  const srows=sum.rows.map(r=>{
    const cells={label:bankText_(r.cells&&r.cells.label,100)}, sources={};
    // A mapped label is data, not an alternate static value.
    for(const k of skeys){if(r.sources&&r.sources[k]){bankCell_(r.sources[k]);sources[k]=r.sources[k];delete cells[k];}}
    return {id:bankId_(r.id),metric:bankKey_(r.metric)?r.metric:"",cells,sources,...bankStyle_(r,skeys)};
  });
  if(new Set(srows.map(r=>r.id)).size!==srows.length)bankFail_("INVALID_LAYOUT");
  return {id,name,columns,rows,source,headerFormat:bankStyle_(p.headerFormat,keys),columnFormats:bankFormats_(p.columnFormats,keys),
    summary:{columns:scols,rows:srows,headerFormat:bankStyle_(sum.headerFormat,skeys),columnFormats:bankFormats_(sum.columnFormats,skeys)}};
}
function bankCleanConfig_(config){
  if(!bankObj_(config)||!Array.isArray(config.people)||config.people.length>BANK_MAX_PEOPLE)bankFail_("INVALID_LAYOUT");
  const columns=bankCols_(config.columns).map(c=>{delete c.sourceCol;return c;});
  const people=config.people.map(bankPerson_);
  if(new Set(people.map(p=>p.id)).size!==people.length)bankFail_("INVALID_LAYOUT");
  const out={columns,people};
  if(JSON.stringify(out).length>300000)bankFail_("LAYOUT_TOO_LARGE");
  return out;
}
function bankReadConfig_(ss){
  const s=ss.getSheetByName(BANK_CONFIG_SHEET);
  if(!s)return {revision:0,updatedAt:null,config:{columns:[],people:[]}};
  const head=s.getRange(1,1,1,4).getValues()[0];
  if(head[0]===""){if(s.getLastRow()>0)bankFail_("CONFIG_CORRUPT");return {revision:0,updatedAt:null,config:{columns:[],people:[]}};}
  if(head[0]!=="BANK-V10"||!Number.isInteger(head[1])||head[1]<1||!Number.isInteger(head[3])||head[3]<1||head[3]>100)bankFail_("CONFIG_CORRUPT");
  const parts=s.getRange(2,1,head[3],1).getValues().map(r=>String(r[0]));
  if(parts.some(x=>!x.startsWith("~")))bankFail_("CONFIG_CORRUPT");
  let data;try{data=JSON.parse(parts.map(x=>x.slice(1)).join(""));}catch(_){bankFail_("CONFIG_CORRUPT");}
  return {revision:head[1],updatedAt:String(head[2]),config:bankCleanConfig_(data)};
}
function bankWriteConfig_(ss,config,revision,updatedAt){
  let s=ss.getSheetByName(BANK_CONFIG_SHEET);
  if(!s){s=ss.insertSheet(BANK_CONFIG_SHEET);s.hideSheet();}
  const str=JSON.stringify(config),parts=[];
  for(let i=0;i<str.length;i+=20000)parts.push("~"+str.slice(i,i+20000));
  const data=[["BANK-V10",revision,updatedAt,parts.length],...parts.map(x=>[x,"","",""])];
  s.getRange(1,1,data.length,4).setValues(data);
  SpreadsheetApp.flush();
}
function bankMaterializePerson_(ss,p){
  const person=JSON.parse(JSON.stringify(p));
  if(!person.source) return person; // Not mapped: names/labels only, no sample or stale values.
  const source=person.source, s=bankSheet_(ss,source.sheetId);
  if(source.headerRow>s.getMaxRows()||source.startRow>s.getMaxRows())bankFail_("INVALID_MAPPING");
  const colMap=person.columns.filter(c=>c.sourceCol).map(c=>({key:c.key,n:bankColNum_(c.sourceCol)}));
  const key=source.keyCol?bankColNum_(source.keyCol):0;
  const maxCol=Math.max(key, ...colMap.map(c=>c.n));
  if(maxCol>s.getMaxColumns())bankFail_("INVALID_MAPPING");
  const last= Math.min(source.endRow||s.getLastRow(),s.getMaxRows());
  const n=Math.max(0,last-source.startRow+1);
  if(n>BANK_MAX_SCAN)bankFail_("SCAN_LIMIT");
  const values=n?s.getRange(source.startRow,1,n,maxCol).getDisplayValues():[];
  const rowStyles=new Map(person.rows.map(r=>[r.id,r]));
  const active=[];
  for(let i=0;i<values.length;i++){
    const row=values[i];
    if(key&&!String(row[key-1]).trim())continue;
    if(!key&&!colMap.some(c=>String(row[c.n-1]).trim()))continue;
    const rn=source.startRow+i,id="sheet-"+source.sheetId+"-"+rn,old=rowStyles.get(id);
    const vals={}; for(const c of colMap) vals[c.key]=String(row[c.n-1]).slice(0,500);
    active.push({id,values:vals,...bankStyle_(old,person.columns.map(c=>c.key))});
    if(active.length>BANK_MAX_ROWS)bankFail_("ROW_LIMIT");
  }
  person.rows=active;
  // Only mapped summary cells are read. Use range list to get the exact cells.
  const refs=[];
  for(const row of person.summary.rows)for(const c of person.summary.columns)if(row.sources&&row.sources[c.key]){
    const a=row.sources[c.key], pos=bankCell_(a);
    if(pos.row>s.getMaxRows()||pos.col>s.getMaxColumns())bankFail_("INVALID_MAPPING");
    refs.push({row,key:c.key,a});
  }
  if(refs.length){
    const addresses=[...new Set(refs.map(x=>x.a))];
    const ranges=s.getRangeList(addresses).getRanges();
    const lookup=new Map(addresses.map((a,i)=>[a,ranges[i].getDisplayValue()]));
    for(const ref of refs)ref.row.cells[ref.key]=String(lookup.get(ref.a)||"").slice(0,500);
  }
  return person;
}
function bankMaterialize_(ss,cfg,strict){
  let cells=0;const people=[],warnings=[];
  for(const p of cfg.people){
    try{
      const person=bankMaterializePerson_(ss,p);
      cells+=person.rows.length*person.columns.length+person.summary.rows.length*person.summary.columns.length;
      if(cells>BANK_MAX_VISIBLE_CELLS)bankFail_("CELL_LIMIT");
      people.push(person);
    }catch(err){
      if(strict||err.bankCode==="CELL_LIMIT")throw err;
      // Don't leak stale source values after a range or sheet disappears.
      warnings.push({id:p.id,error:err.bankCode||"SHEET_ERROR"});
      const safe=JSON.parse(JSON.stringify(p));safe.rows=[];
      for(const r of safe.summary.rows)for(const k of Object.keys(r.sources||{}))delete r.cells[k];
      people.push(safe);
    }
  }
  return {people,columns:cfg.columns,warnings};
}
function bankPublicPerson_(p){
  // Explicit allowlist: invisible columns, raw mappings, source IDs and unpublished drafts are never returned.
  const columns=p.columns.filter(c=>c.visible).map(c=>({key:c.key,label:c.label,width:c.width,numeric:c.numeric,visible:true}));
  const keys=columns.map(c=>c.key), scols=p.summary.columns.map(c=>({key:c.key,label:c.label,width:c.width})),skeys=scols.map(c=>c.key);
  return {id:p.id,name:p.name,columns,
    rows:p.rows.map((r,i)=>({id:"r"+i,values:Object.fromEntries(keys.filter(k=>Object.prototype.hasOwnProperty.call(r.values,k)).map(k=>[k,r.values[k]])),...bankStyle_(r,keys)})),
    headerFormat:bankStyle_(p.headerFormat,keys),columnFormats:bankFormats_(p.columnFormats,keys),
    summary:{columns:scols,rows:p.summary.rows.map((r,i)=>({id:"s"+i,metric:r.metric,cells:Object.fromEntries(skeys.filter(k=>Object.prototype.hasOwnProperty.call(r.cells,k)).map(k=>[k,r.cells[k]])),...bankStyle_(r,skeys)})),
      headerFormat:bankStyle_(p.summary.headerFormat,skeys),columnFormats:bankFormats_(p.summary.columnFormats,skeys)}};
}

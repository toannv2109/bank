/* Google Sheets is the sole source of financial values. The dashboard stores/layouts mappings.
   Draft edits remain local until the authenticated "Lưu & công bố" request succeeds. */
let dashboardGeneration = 0;
let dashboardRevision = 0;
let dashboardDirty = false;
let dashboardPublishing = false;
let dashboardLoading = false;
let dashboardHasConfig = false;
let mapDraft = null, mapHeaders = [], mapBusy = false, mapEpoch = 0;
let mapLegacyKey="",mapRangeKey="";
const dashboardErrors = {
  SHEETS_NOT_CONFIGURED:"Chưa kết nối Google Sheets. Thiết lập SHEETS_API_URL và SHEETS_API_SECRET trên Vercel.",
  SHEETS_SECRET_MISMATCH:"Mã kết nối Google Sheets không khớp. Kiểm tra SHEETS_API_SECRET.",
  SHEETS_UNAVAILABLE:"Không kết nối được Apps Script. Kiểm tra URL /exec, quyền truy cập và kết nối.",
  SOURCE_MISSING:"Không tìm thấy sheet nguồn, hoặc sheet đã bị ẩn/xóa.",
  UPDATE_APPS_SCRIPT:"Apps Script chưa hỗ trợ vùng ô riêng. Cập nhật và deploy lại Code.gs V11 trước khi áp dụng.",
  INVALID_MAPPING:"Mapping không hợp lệ. Kiểm tra cột, dòng và địa chỉ ô.",
  KEY_COLUMN_REQUIRED:"Chọn cột xác định dòng có dữ liệu khi dùng chế độ tự động.",
  INVALID_LAYOUT:"Bố cục không hợp lệ. Kiểm tra tên, số người, số cột và độ rộng.",
  ROW_LIMIT:"Mỗi bảng tối đa 500 dòng hiển thị. Hãy thu hẹp vùng dữ liệu.",
  SCAN_LIMIT:"Vùng nguồn vượt 5.000 dòng. Nhập dòng cuối để giới hạn vùng.",
  CELL_LIMIT:"Tổng số ô vượt giới hạn 30.000. Hãy giảm vùng hiển thị.",
  LAYOUT_TOO_LARGE:"Cấu hình quá lớn. Giảm số người, hàng hoặc định dạng riêng.",
  CONFLICT:"Bố cục đã được lưu từ phiên khác. Làm mới trước khi chỉnh sửa tiếp.",
  BUSY:"Đang có phiên khác lưu bố cục. Vui lòng thử lại.",
  LOGIN_REQUIRED:"Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
  CONFIG_CORRUPT:"Tab cấu hình kỹ thuật không hợp lệ. Không sửa trực tiếp tab này.",
  SHEET_NOT_CONFIGURED:"Chưa chạy setupBank trong Apps Script.",
  SHEET_ERROR:"Google Sheets trả lỗi. Kiểm tra quyền hoặc dữ liệu nguồn."
};
function dashboardMessage(err) { return dashboardErrors[err?.code] || "Không thể hoàn thành. Kiểm tra kết nối và thử lại."; }
async function requestDashboard(action, payload={}) {
  const isGet=action==="view"||action==="admin";
  const options={credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}};
  if(!isGet){options.method="POST";options.headers["Content-Type"]="application/json";options.headers["X-Bank-Request"]="1";options.body=JSON.stringify({action,...payload});}
  if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)options.signal=AbortSignal.timeout(35000);
  const res=await fetch("/api/dashboard"+(isGet?"?mode="+action:""),options);
  const data=await res.json();
  if(!res.ok||!data.ok)throw Object.assign(new Error(data.error||"SHEETS_UNAVAILABLE"),{code:data.error});
  return data;
}
function sourceNotice(message,state="normal"){
  $("sourceStatus").textContent=message;
  $("sourceStatus").dataset.state=state;
}
function updateDashboardControls(){
  for(const id of ["addPerson","openColumns","importV9"]) $(id).disabled=!DASHBOARD_READY||dashboardLoading||dashboardPublishing;
  $("publishDashboard").disabled=!IS_ADMIN||!DASHBOARD_READY||!dashboardDirty||dashboardLoading||dashboardPublishing;
  $("refreshDashboard").disabled=dashboardLoading||dashboardPublishing;
}
function markDashboardDirty(){
  if(!IS_ADMIN||!DASHBOARD_READY)return;
  dashboardDirty=true;
  sourceNotice("Có thay đổi chưa công bố. Nhấn Lưu & công bố để cập nhật cho người xem.","dirty");
  updateDashboardControls();
}
function acceptDashboard(data){
  if(!Array.isArray(data.people))throw new Error("BAD_RESPONSE");
  people=data.people;
  if(IS_ADMIN)columns=validColumns(data.columns)?data.columns:clone(DEFAULT_COLUMNS);
  dashboardRevision=Number(data.revision)||0;
  dashboardHasConfig=!!data.hasConfig;
  dashboardDirty=false;
  DASHBOARD_READY=true;
  const msg=!data.hasConfig?(IS_ADMIN?"Chưa công bố bố cục. Thêm người và liên kết Sheet để bắt đầu.":"Chưa có bảng được công bố."):
    "Đã lấy dữ liệu Google Sheets lúc "+new Date().toLocaleTimeString("vi-VN");
  sourceNotice((data.warnings?.length||data.hasIssues)?msg+" · Một số nguồn không đọc được, hãy kiểm tra mapping.":msg,
    (data.warnings?.length||data.hasIssues)?"error":"normal");
  resetPaintSelection();
  render();
}
async function reloadDashboard({discard=false}={}){
  if(dashboardPublishing)return;
  if(IS_ADMIN&&dashboardDirty&&!discard&&!confirm("Làm mới sẽ bỏ các thay đổi chưa công bố. Tiếp tục?"))return;
  const generation=++dashboardGeneration,admin=IS_ADMIN;
  dashboardLoading=true;updateDashboardControls();
  sourceNotice("Đang tải dữ liệu Google Sheets…");
  try{
    const data=await requestDashboard(admin?"admin":"view");
    if(generation!==dashboardGeneration||admin!==IS_ADMIN)return;
    acceptDashboard(data);
  }catch(err){
    if(generation!==dashboardGeneration||admin!==IS_ADMIN)return;
    if(err.code==="LOGIN_REQUIRED"&&admin){setAdminMode(false);return;}
    sourceNotice(dashboardMessage(err)+(DASHBOARD_READY?" · Đang giữ dữ liệu/tùy chỉnh lần trước.":""),"error");
    render();
  }finally{
    if(generation===dashboardGeneration){dashboardLoading=false;updateDashboardControls();if(!DASHBOARD_READY)render();}
  }
}
function dashboardRoleChanged(){
  dashboardDirty=false;dashboardPublishing=false;dashboardHasConfig=false;dashboardRevision=0;
  mapEpoch++;mapDraft=null;mapHeaders=[];mapBusy=false;
  $("tables").inert=false;$("adminControls").inert=false;
  reloadDashboard({discard:true});
}
function stripPersonValues(p){
  const x=clone(p);
  for(const r of x.rows||[])r.values={};
  // Store only mapped row styles; live rows are regenerated from the Sheet.
  if(x.source)x.rows=(x.rows||[]).filter(r=>Object.keys(r.format||{}).length||Object.keys(r.cellFormats||{}).length);
  for(const r of x.summary.rows){
    const label=r.sources?.label?null:r.cells?.label;
    r.cells=label==null?{}:{label:String(label)};
  }
  return x;
}
function serializeDashboard(){return {columns:clone(columns).map(c=>{delete c.sourceCol;delete c.sourceRange;return c;}),people:people.map(stripPersonValues)};}
$("refreshDashboard").onclick=()=>reloadDashboard();
$("importV9").onclick=()=>{
  if(!IS_ADMIN||!DASHBOARD_READY)return;
  if(people.length&&!confirm("Thay bố cục đang chỉnh bằng bố cục V9 trên trình duyệt này? Chưa thay đổi dữ liệu Google Sheets."))return;
  columns=loadColumns();
  people=loadPeople().map(p=>{
    const x=stripPersonValues(p);delete x.source;
    for(const c of x.columns){delete c.sourceCol;delete c.sourceRange;}
    for(const r of x.summary.rows)delete r.sources;
    return x;
  });
  selectedPerson="all";markDashboardDirty();render();
};
$("publishDashboard").onclick=async()=>{
  if(!IS_ADMIN||!DASHBOARD_READY||!dashboardDirty||dashboardPublishing)return;
  if(!dashboardHasConfig&&!confirm("Công bố các bảng và cột đang hiển thị cho bất kỳ ai có đường dẫn website? Chỉ công bố dữ liệu được phép chia sẻ."))return;
  const generation=dashboardGeneration;
  dashboardPublishing=true;
  $("tables").inert=true;$("adminControls").inert=true;
  sourceNotice("Đang lưu bố cục lên Google Sheets…");updateDashboardControls();
  try{
    const data=await requestDashboard("publish",{config:serializeDashboard(),revision:dashboardRevision});
    if(generation!==dashboardGeneration||!IS_ADMIN)return;
    acceptDashboard(data);
    sourceNotice("Đã lưu và công bố. Người xem sẽ nhận bố cục mới khi làm mới.");
  }catch(err){
    if(generation!==dashboardGeneration||!IS_ADMIN)return;
    sourceNotice(dashboardMessage(err)+" · Bản chỉnh sửa chưa được công bố.","error");
  }finally{
    if(generation===dashboardGeneration){
      dashboardPublishing=false;$("tables").inert=false;$("adminControls").inert=false;updateDashboardControls();
    }
  }
};
window.addEventListener("beforeunload",e=>{if(IS_ADMIN&&dashboardDirty){e.preventDefault();e.returnValue="";}});
window.addEventListener("focus",()=>{if(!IS_ADMIN&&!dashboardLoading)reloadDashboard({discard:true});});
setInterval(()=>{if(!IS_ADMIN&&!dashboardLoading&&!document.hidden)reloadDashboard({discard:true});},60000);

// Mapping dialog: choose one tab per person, then map repeating columns and individual summary cells.
function mapColLetter(n){let s="";while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
function mapColNum(s){let n=0;for(const c of s)n=n*26+c.charCodeAt(0)-64;return n;}
function mapText(s){return String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/[^a-z0-9]/g,"");}
function mapOption(value,label){const o=make("option",label);o.value=value;return o;}
function addSourceOptions(select,current,emptyLabel,allowRange=false){
  select.replaceChildren(...(allowRange?[mapOption("__range__","Vùng ô riêng")]:[]),mapOption("",emptyLabel));
  const found=new Set();
  for(const h of mapHeaders){select.append(mapOption(h.letter,h.letter+(h.label?" — "+h.label:"")));found.add(h.letter);}
  if(current&&current!=="__range__"&&!found.has(current))select.append(mapOption(current,current+" (đã lưu)"));
  select.value=current||"";
}
function mappingError(msg=""){$("mappingError").textContent=msg;}
function resetMappingPreview(){$("mappingPreview").replaceChildren();}
function setMapBusy(value){
  mapBusy=value;
  for(const id of ["mapSheet","mapHeaderRow","mapStartRow","mapEndRow","mapKeyCol","loadMapHeaders","autoMapColumns","sequenceMapColumns","mapSummaryStart","mapSummaryRange","previewMapping","applyMapping","closeMapping"])$(id).disabled=value;
  $("mapColumnList").inert=value;$("mapSummaryList").inert=value;
}
function mapHasRange(c){return Object.prototype.hasOwnProperty.call(c,"sourceRange");}
function mapUsesRanges(p){return p.columns.some(mapHasRange);}
function mapStartRangeDefaults(p){
  for(const c of p.columns)if(!c.sourceCol&&!mapHasRange(c))c.sourceRange="";
}
function mapNormalizeRange(raw){
  const m=String(raw||"").trim().toUpperCase().replace(/\$/g,"").match(/^([A-Z]{1,3})([1-9][0-9]{0,5})(?::([A-Z]{1,3})([1-9][0-9]{0,5}))?$/);
  if(!m||mapColNum(m[1])>100||(m[3]&&m[1]!==m[3])||Number(m[4]||m[2])<Number(m[2]))throw Object.assign(new Error(),{code:"INVALID_MAPPING"});
  if(Number(m[4]||m[2])-Number(m[2])+1>5000)throw Object.assign(new Error(),{code:"SCAN_LIMIT"});
  return m[1]+m[2]+":"+m[1]+(m[4]||m[2]);
}
function updateMapKeyOptions(){
  if(!mapDraft)return;
  const select=$("mapKeyCol"),ranged=mapUsesRanges(mapDraft);
  if(ranged){
    const mapped=mapDraft.columns.filter(c=>c.sourceCol||mapHasRange(c));
    select.replaceChildren(mapOption("","Không lọc — giữ đủ vị trí"));
    for(const c of mapped)select.append(mapOption(c.key,c.label));
    if(!mapped.some(c=>c.key===mapRangeKey))mapRangeKey="";
    select.value=mapRangeKey;
  }else addSourceOptions(select,mapLegacyKey,"Không lọc (khi có dòng cuối)");
  const label=select.previousElementSibling,help=select.nextElementSibling;
  if(label)label.textContent=ranged?"Cột dùng để bỏ dòng trống (không bắt buộc khi vùng cố định)":"Cột xác định dòng có dữ liệu (ví dụ Số tiền gửi)";
  if(help)help.textContent=ranged?"Các vùng riêng ghép theo thứ tự ô. Không lọc sẽ giữ nguyên vị trí và để trống ô thiếu. Nếu còn cột tự động, chọn cột lọc hoặc nhập dòng cuối.":"Dòng trống ở cột này sẽ không xuất hiện, kể cả khi các cột công thức đã điền sẵn.";
}
function renderMappingFields(){
  if(!mapDraft)return;
  const list=$("mapColumnList");list.replaceChildren();
  for(const c of mapDraft.columns){
    const row=make("div",undefined,"map-col");
    const label=make("label",c.label+(c.visible?"":" (đang ẩn)"),c.visible?"":"map-hidden");
    const field=make("div",undefined,"map-source-field");
    const select=make("select");select.setAttribute("aria-label","Nguồn "+c.label);
    addSourceOptions(select,mapHasRange(c)?"__range__":c.sourceCol||"",c.key==="name"?"Dùng tên người":"Không liên kết",true);
    select.onchange=()=>{
      const wasRanged=mapUsesRanges(mapDraft);
      if(select.value==="__range__"){
        if(!wasRanged&&mapLegacyKey){
          const oldKey=mapDraft.columns.find(x=>x.sourceCol===mapLegacyKey);
          mapRangeKey=oldKey?.key||"";
        }
        c.sourceRange="";delete c.sourceCol;
      }else{
        delete c.sourceRange;c.sourceCol=select.value;
        if(mapRangeKey===c.key&&c.sourceCol)mapLegacyKey=c.sourceCol;
      }
      resetMappingPreview();renderMappingFields();
    };
    field.append(select);
    if(mapHasRange(c)){
      const input=make("input");input.type="text";input.maxLength=32;input.placeholder="Ví dụ I5:I13";
      input.value=c.sourceRange||"";input.setAttribute("aria-label","Vùng ô "+c.label);
      input.oninput=()=>{c.sourceRange=input.value.trim().toUpperCase();resetMappingPreview();};
      field.append(input);
    }
    row.append(label,field);list.append(row);
  }
  updateMapKeyOptions();
  const panel=$("mapSummaryList");panel.replaceChildren();
  const table=make("table",undefined,"map-summary"),head=make("thead"),h=make("tr");
  h.append(make("th","Hàng tổng kết"));
  for(const c of mapDraft.summary.columns)h.append(make("th",c.label));
  head.append(h);const body=make("tbody");
  mapDraft.summary.rows.forEach((r,i)=>{
    const row=make("tr");row.append(make("th",r.cells?.label||"Hàng "+(i+1)));
    if(!r.sources)r.sources={};
    for(const c of mapDraft.summary.columns){
      const cell=make("td"),input=make("input");input.type="text";input.maxLength=10;input.placeholder="—";
      input.value=r.sources[c.key]||"";input.setAttribute("aria-label","Nguồn "+(r.cells?.label||"hàng "+(i+1))+" - "+c.label);
      input.oninput=()=>{r.sources[c.key]=input.value.trim().toUpperCase();resetMappingPreview();};
      cell.append(input);row.append(cell);
    }
    body.append(row);
  });
  table.append(head,body);panel.append(table);
}
function selectedSheetId(){const id=$("mapSheet").value;return id===""?null:Number(id);}
async function loadMappingHeaders(){
  if(!mapDraft||selectedSheetId()===null){mappingError("Chọn sheet nguồn trước.");return;}
  const row=Number($("mapHeaderRow").value);
  if(!Number.isInteger(row)||row<1){mappingError("Dòng tiêu đề phải là số nguyên dương.");return;}
  const epoch=mapEpoch;
  setMapBusy(true);mappingError("Đang tải tiêu đề…");
  try{
    const data=await requestDashboard("headers",{sheetId:selectedSheetId(),headerRow:row});
    if(epoch!==mapEpoch||!mapDraft)return;
    mapHeaders=data.headers||[];
    renderMappingFields();mappingError();
    // Range mode is the initial choice; suggestions are applied only on explicit request.
  }catch(err){if(epoch===mapEpoch)mappingError(dashboardMessage(err));}
  finally{if(epoch===mapEpoch)setMapBusy(false);}
}
function autoMap(sequence=false){
  if(!mapDraft||!mapHeaders.length){mappingError("Hãy tải tiêu đề Sheet trước.");return;}
  const aliases={name:["name","ten","ho va ten","nguoi gui","ten nguoi"],amount:["so tien gui","tien gui","so tien","goc"],start:["ngay gui","ngay bat dau"],today:["ngay hien tai","hom nay"],days:["so ngay da gui","so ngay"],interest:["lai","tien lai"],end:["ngay rut"],received:["lai nhan","lai da rut","da nhan"]};
  let matched=0;
  mapDraft.columns.forEach((c,i)=>{
    if(mapHasRange(c)&&String(c.sourceRange||"").trim())return;
    if(sequence){delete c.sourceRange;c.sourceCol=mapHeaders[i]?.letter||"";if(c.sourceCol)matched++;return;}
    const labels=new Set([c.label,...(aliases[c.key]||[])].map(mapText));
    const found=mapHeaders.filter(h=>h.label&&labels.has(mapText(h.label)));
    if(found.length===1){delete c.sourceRange;c.sourceCol=found[0].letter;matched++;}
  });
  const preferred=mapDraft.columns.find(c=>c.key==="amount"&&c.sourceCol)||mapDraft.columns.find(c=>c.sourceCol&&c.key!=="name");
  if(!mapLegacyKey&&preferred)mapLegacyKey=preferred.sourceCol;
  if(mapUsesRanges(mapDraft)&&!mapRangeKey&&preferred)mapRangeKey=preferred.key;
  renderMappingFields();resetMappingPreview();
  mappingError(matched?"Đã map "+matched+" cột. Kiểm tra lại trước khi áp dụng.":"Không tìm thấy tiêu đề trùng. Chọn cột thủ công.");
}
async function showMappingDialog(id){
  if(!IS_ADMIN||!DASHBOARD_READY||dashboardPublishing)return;
  const p=people.find(x=>x.id===id);if(!p)return;
  const epoch=++mapEpoch;mapDraft=clone(p);mapHeaders=[];
  if(!p.source)mapStartRangeDefaults(mapDraft);
  $("mappingTitle").textContent="Liên kết dữ liệu — "+p.name;
  $("mapSheet").replaceChildren(mapOption("","Chọn sheet nguồn"));
  $("mapHeaderRow").value=p.source?.headerRow||1;
  $("mapStartRow").value=p.source?.startRow||2;
  $("mapEndRow").value=p.source?.endRow||"";
  $("mapSummaryStart").value="";
  mapLegacyKey=p.source?.keyCol||"";mapRangeKey=p.source?.keyField||"";
  renderMappingFields();resetMappingPreview();mappingError("Đang tải danh sách sheet…");
  $("mappingDialog").showModal();setMapBusy(true);
  try{
    const data=await requestDashboard("catalog");if(epoch!==mapEpoch||!mapDraft)return;
    for(const s of data.sheets||[])$("mapSheet").append(mapOption(String(s.id),s.name));
    if(p.source)$("mapSheet").value=String(p.source.sheetId);
    mappingError();
    if(p.source&&$("mapSheet").value!==""){await loadMappingHeaders();return;}
    if(!data.sheets?.length)mappingError("Không tìm thấy sheet nguồn. Tạo tab dữ liệu trong Google Sheets.");
  }catch(err){if(epoch===mapEpoch)mappingError(dashboardMessage(err));}
  finally{if(epoch===mapEpoch)setMapBusy(false);}
}
$("mapSheet").onchange=()=>{
  if(!mapDraft)return;
  mapDraft.source=null;
  for(const c of mapDraft.columns){delete c.sourceCol;c.sourceRange="";}
  for(const r of mapDraft.summary.rows)r.sources={};
  mapHeaders=[];mapLegacyKey="";mapRangeKey="";renderMappingFields();resetMappingPreview();
  loadMappingHeaders();
};
$("loadMapHeaders").onclick=()=>loadMappingHeaders();
$("autoMapColumns").onclick=()=>autoMap(false);
$("sequenceMapColumns").onclick=()=>autoMap(true);
$("mapHeaderRow").onchange=resetMappingPreview;
$("mapStartRow").onchange=resetMappingPreview;
$("mapEndRow").onchange=resetMappingPreview;
$("mapKeyCol").onchange=()=>{if(mapUsesRanges(mapDraft))mapRangeKey=$("mapKeyCol").value;else mapLegacyKey=$("mapKeyCol").value;resetMappingPreview();};
$("mapSummaryRange").onclick=()=>{
  if(!mapDraft)return;
  const m=$("mapSummaryStart").value.trim().toUpperCase().match(/^([A-Z]{1,3})([1-9][0-9]{0,5})$/);
  if(!m){mappingError("Nhập ô bắt đầu, ví dụ J2.");return;}
  const startCol=mapColNum(m[1]),startRow=Number(m[2]);
  if(startCol+mapDraft.summary.columns.length-1>100){mappingError("Vùng tổng kết vượt cột CV.");return;}
  mapDraft.summary.rows.forEach((r,i)=>{
    r.sources=r.sources||{};
    mapDraft.summary.columns.forEach((c,j)=>{r.sources[c.key]=mapColLetter(startCol+j)+(startRow+i);});
  });
  renderMappingFields();resetMappingPreview();mappingError();
};
function mappingCandidate(){
  const sheetId=selectedSheetId(),headerRow=Number($("mapHeaderRow").value),startRow=Number($("mapStartRow").value),endRow=$("mapEndRow").value.trim()===""?0:Number($("mapEndRow").value),keyCol=$("mapKeyCol").value;
  if(sheetId===null||!Number.isInteger(sheetId)||!Number.isInteger(headerRow)||!Number.isInteger(startRow)||headerRow<1||startRow<=headerRow||
    !Number.isInteger(endRow)||endRow<0||(endRow&&endRow<startRow))throw Object.assign(new Error(),{code:"INVALID_MAPPING"});
  const p=clone(mapDraft),draftRanged=mapUsesRanges(p);
  for(const c of p.columns)if(mapHasRange(c)){
    delete c.sourceCol;
    if(String(c.sourceRange||"").trim())c.sourceRange=mapNormalizeRange(c.sourceRange);
    else delete c.sourceRange; // Empty range inputs are optional, not invalid mappings.
  }
  const ranged=mapUsesRanges(p),common=p.columns.some(c=>c.sourceCol);
  const selected=draftRanged?p.columns.find(c=>c.key===keyCol&&(c.sourceCol||c.sourceRange)):null;
  const keyField=ranged?(selected?.key||""):"";
  const legacyKey=ranged?mapLegacyKey:(draftRanged?(selected?.sourceCol||""):keyCol);
  if(!endRow&&(!ranged||common)&&!(ranged?keyField:legacyKey))throw Object.assign(new Error(),{code:"KEY_COLUMN_REQUIRED"});
  if(!p.columns.some(c=>c.visible&&(c.sourceCol||c.sourceRange)))throw Object.assign(new Error(),{code:"INVALID_MAPPING"});
  p.source={sheetId,headerRow,startRow,endRow,keyCol:legacyKey,...(keyField?{keyField}:{})};
  return stripPersonValues(p);
}
function renderMappingPreview(person){
  const wrap=$("mappingPreview");wrap.replaceChildren(make("h3","Xem trước ("+person.rows.length+" dòng)"));
  const cols=person.columns.filter(c=>c.visible), table=make("table"),head=make("thead"),h=make("tr");
  for(const c of cols)h.append(make("th",c.label));head.append(h);
  const body=make("tbody");
  for(const r of person.rows.slice(0,4)){
    const row=make("tr");
    for(const c of cols)row.append(make("td",r.values?.[c.key]??(c.key==="name"?person.name:"—")));
    body.append(row);
  }
  table.append(head,body);wrap.append(table);
  if(person.summary.rows.length){
    const summary=make("table"),b=make("tbody");
    for(const r of person.summary.rows.slice(0,6)){
      const row=make("tr");for(const c of person.summary.columns)row.append(make("td",r.cells?.[c.key]??"—"));b.append(row);
    }
    summary.append(b);wrap.append(summary);
  }
}
async function runMapping(apply){
  if(!IS_ADMIN||!mapDraft||mapBusy)return;
  const epoch=mapEpoch;let person;
  try{person=mappingCandidate();}catch(err){mappingError(dashboardMessage(err));return;}
  setMapBusy(true);mappingError("Đang đọc dữ liệu thực từ Sheet…");
  try{
    const data=await requestDashboard("preview",{person});
    if(epoch!==mapEpoch||!IS_ADMIN||!mapDraft)return;
    if(person.columns.some(c=>c.sourceRange&&data.person.columns.find(x=>x.key===c.key)?.sourceRange!==c.sourceRange))throw Object.assign(new Error(),{code:"UPDATE_APPS_SCRIPT"});
    if(apply){
      const i=people.findIndex(p=>p.id===data.person.id);if(i<0)return;
      // Migrate row colors by displayed position when changing alignment modes.
      if(!people[i].source||mapUsesRanges(people[i])!==mapUsesRanges(data.person)){
        const previous=people[i].rows||[];
        for(let j=0;j<data.person.rows.length&&j<previous.length;j++){
          if(previous[j].format)data.person.rows[j].format=clone(previous[j].format);
          if(previous[j].cellFormats)data.person.rows[j].cellFormats=clone(previous[j].cellFormats);
        }
      }
      people[i]=data.person;markDashboardDirty();closeMapping();render();
    }else{renderMappingPreview(data.person);mappingError("Đã đọc thành công. Nhấn Áp dụng mapping để đưa vào bản chỉnh sửa.");}
  }catch(err){if(epoch===mapEpoch)mappingError(dashboardMessage(err));}
  finally{if(epoch===mapEpoch)setMapBusy(false);}
}
function closeMapping(){mapEpoch++;mapBusy=false;mapDraft=null;mapHeaders=[];$("mappingDialog").close();}
$("closeMapping").onclick=()=>{if(!mapBusy)closeMapping();};
$("mappingDialog").addEventListener("cancel",e=>{if(mapBusy)e.preventDefault();else{mapEpoch++;mapDraft=null;mapHeaders=[];}});
$("previewMapping").onclick=()=>runMapping(false);
$("applyMapping").onclick=()=>runMapping(true);
updateDashboardControls();
reloadDashboard({discard:true});

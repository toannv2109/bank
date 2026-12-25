/* CẤU HÌNH CỘT MẶC ĐỊNH: key giữ nguyên khi phát triển logic sau. */
const DEFAULT_COLUMNS = [
  { key: "name", label: "Name", width: 105, visible: true },
  { key: "amount", label: "Số tiền gửi", width: 145, visible: true, numeric: true },
  { key: "start", label: "Ngày gửi", width: 115, visible: true },
  { key: "today", label: "Ngày hiện tại", width: 125, visible: true },
  { key: "days", label: "Số ngày đã gửi", width: 125, visible: true, numeric: true },
  { key: "interest", label: "Lãi", width: 105, visible: true, numeric: true },
  { key: "end", label: "Ngày rút", width: 115, visible: true },
  { key: "received", label: "Lãi nhận", width: 115, visible: true, numeric: true },
];

/* DỮ LIỆU MINH HỌA — chưa nhập Google Sheets hoặc tính lãi. */
const DEFAULT_PEOPLE = [
  { id: "person-thanh", name: "Thanh", rowCount: 5 },
  { id: "person-thuy", name: "Thuy", rowCount: 3 },
];
const DEFAULT_SUMMARY_ROWS = [
  { key: "total", label: "Tổng lãi" },
  { key: "old", label: "Lãi cũ" },
  { key: "withdrawn", label: "Đã nhận" },
  { key: "balance", label: "Còn lại" },
];
const DEFAULT_SUMMARY_COLUMNS = [
  { key: "label", label: "Nội dung", width: 142 },
  { key: "value", label: "Giá trị", width: 120 },
];
const DEMO_ROW = {
  amount: "100,000,000", start: "05/02/2026",
  today: "—", days: "—", interest: "—", end: "—", received: "—"
};
const STORAGE_KEY = "bank-simple-columns-v1";
const PEOPLE_KEY = "bank-simple-people-v1";

const $ = id => document.getElementById(id);
let IS_ADMIN = false; // Chỉ bật sau khi máy chủ xác nhận phiên đăng nhập.
const clone = x => JSON.parse(JSON.stringify(x));
const make = (tag, content, className) => {
  const el = document.createElement(tag);
  if (content !== undefined) el.textContent = content;
  if (className) el.className = className;
  return el;
};
function validColumns(value) {
  return Array.isArray(value) && value.length > 0 &&
    value.every(c => c && typeof c.key === "string" && c.key &&
      typeof c.label === "string" && c.label.trim() &&
      typeof c.visible === "boolean" && Number.isFinite(c.width) &&
      c.width >= 60 && c.width <= 500) &&
    value.some(c => c.visible) && new Set(value.map(c => c.key)).size === value.length;
}
function loadColumns() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (validColumns(value)) return value;
  } catch (_) {}
  return clone(DEFAULT_COLUMNS);
}
// Mẫu cột mặc định chỉ dành cho người mới. Người hiện có dùng person.columns.
let columns = clone(DEFAULT_COLUMNS);
let DASHBOARD_READY = false;
let draft = [];
let columnOwnerId = "";
const newId = () => globalThis.crypto?.randomUUID?.() || "id-" + Date.now() + "-" + Math.random().toString(36).slice(2);
function createRow(values = {}) { return { id: newId(), values: clone(values) }; }
// Mỗi người có danh sách khoản gửi và bảng tổng kết độc lập.
function createSummary() {
  return {
    columns: clone(DEFAULT_SUMMARY_COLUMNS),
    rows: DEFAULT_SUMMARY_ROWS.map(r => ({
      id: newId(), metric: r.key, cells: { label: r.label, value: "" }
    })),
  };
}
function normalizeSummary(summary) {
  if (!summary || !Array.isArray(summary.columns) || !Array.isArray(summary.rows) ||
      !summary.columns.some(c => c.key === "label") ||
      !summary.columns.some(c => c.key === "value") ||
      new Set(summary.columns.map(c => c.key)).size !== summary.columns.length ||
      summary.columns.some(c => typeof c.key !== "string" || typeof c.label !== "string" ||
        !Number.isFinite(c.width) || c.width < 60 || c.width > 500) ||
      new Set(summary.rows.map(r => r.id)).size !== summary.rows.length ||
      summary.rows.some(r => typeof r.id !== "string" || !r.cells || typeof r.cells !== "object" ||
        Array.isArray(r.cells))) return createSummary();
  return summary;
}
function createPerson(name, rowCount = 1, values = {}, id = newId()) {
  return { id, name, columns: clone(columns), rows: Array.from({ length: rowCount }, () => createRow(values)), summary: createSummary() };
}
function loadPeople() {
  try {
    const data = JSON.parse(localStorage.getItem(PEOPLE_KEY));
    if (Array.isArray(data) && new Set(data.map(p => p.id)).size === data.length &&
        data.every(p => typeof p.id === "string" && p.id && typeof p.name === "string" && p.name.trim() && Array.isArray(p.rows) &&
          new Set(p.rows.map(r => r.id)).size === p.rows.length &&
          p.rows.every(r => typeof r.id === "string" && r.id && r.values && typeof r.values === "object" && !Array.isArray(r.values)))) {
      // V2/V3: tạo bản sao cấu hình cột chung cho từng người, giữ hàng và tổng kết cũ.
      return data.map(p => ({
        ...p,
        columns: clone(validColumns(p.columns) ? p.columns : columns),
        summary: normalizeSummary(p.summary),
      }));
    }
  } catch (_) {}
  return DEFAULT_PEOPLE.map(p => createPerson(p.name, p.rowCount, DEMO_ROW, p.id));
}
let people = [];
let selectedPerson = "all";
let editingPersonId = "";
let paintPersonId = "";
let colorContext = null;
// Lựa chọn nhiều ô trong chế độ tô màu; chỉ thuộc một người hiện hành.
let paintSelected = new Set();
let paintCells = new Map();
let paintAnchor = "";
let paintMulti = false;
let paintDrag = null;
let paintSkipClick = false;
let paintToolbar = null;
const isColor = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
function readFormat(format) {
  const result = {};
  if (isColor(format?.bg)) result.bg = format.bg;
  if (isColor(format?.fg)) result.fg = format.fg;
  return result;
}
// Màu riêng của ô được ưu tiên hơn hàng, hàng được ưu tiên hơn cột.
function effectiveFormat(owner, columnKey, tableOwner) {
  return {
    ...readFormat(tableOwner?.columnFormats?.[columnKey]),
    ...readFormat(owner.format),
    ...readFormat(owner.cellFormats?.[columnKey]),
  };
}
function formatForTarget(target, scope) {
  const { owner, tableOwner, columnKey } = target;
  if (scope === "row") return readFormat(owner.format);
  if (scope === "column") return readFormat(tableOwner.columnFormats?.[columnKey]);
  return readFormat(owner.cellFormats?.[columnKey]);
}
function scopeTargets(scope) {
  if (!colorContext) return [];
  const unique = new Map();
  for (const target of colorContext.targets) {
    const key = scope === "row" ? target.tableLabel + "|" + target.rowKey
      : scope === "column" ? target.tableLabel + "|" + target.columnKey : target.key;
    unique.set(key, target);
  }
  return [...unique.values()];
}
function selectedFormat() {
  return colorContext ? formatForTarget(colorContext.targets[0], $("colorScope").value) : {};
}
function refreshColorPreview() {
  if (!colorContext) return;
  const scope = $("colorScope").value;
  const first = colorContext.targets[0];
  const base = scope === "cell"
    ? effectiveFormat(first.owner, first.columnKey, first.tableOwner)
    : selectedFormat();
  $("colorPreview").style.backgroundColor = $("useBackground").checked ? $("backgroundColor").value : base.bg || "#ffffff";
  $("colorPreview").style.color = $("useForeground").checked ? $("foregroundColor").value : base.fg || "#263340";
}
function loadColorControls() {
  if (!colorContext) return;
  const selected = selectedFormat();
  const scope = $("colorScope").value;
  const first = colorContext.targets[0];
  const inherited = scope === "cell" ? effectiveFormat(first.owner, first.columnKey, first.tableOwner) : selected;
  const targets = scopeTargets(scope);
  $("colorTarget").textContent = targets.length === 1
    ? first.tableLabel + " · " + (scope === "column" ? "Cả cột: " + first.columnLabel :
      scope === "row" ? "Cả hàng: " + first.rowLabel : first.rowLabel + " · " + first.columnLabel)
    : "Áp dụng cho " + targets.length + " " + (scope === "column" ? "cột" : scope === "row" ? "hàng" : "ô") + " đã chọn";
  $("useBackground").checked = !!selected.bg || !selected.fg;
  $("useForeground").checked = !!selected.fg;
  $("backgroundColor").value = selected.bg || inherited.bg || "#fff2cc";
  $("foregroundColor").value = selected.fg || inherited.fg || "#263340";
  $("colorError").textContent = "";
  refreshColorPreview();
}
function openSelectedColorDialog() {
  if (!IS_ADMIN) return;
  const targets = [...paintSelected].map(key => paintCells.get(key)).filter(Boolean);
  if (!targets.length) return;
  colorContext = { targets };
  $("colorTitle").textContent = "Tô màu — " + targets[0].person.name;
  $("colorScope").value = "cell";
  loadColorControls();
  $("colorDialog").showModal();
}
function closeColorDialog() {
  $("colorDialog").close();
  colorContext = null;
}
function applyColor(clear = false) {
  if (!IS_ADMIN) return;
  if (!colorContext) return;
  const scope = $("colorScope").value;
  if (!clear && !$("useBackground").checked && !$("useForeground").checked) {
    $("colorError").textContent = "Chọn màu nền hoặc màu chữ.";
    return;
  }
  for (const target of scopeTargets(scope)) {
    const { owner, tableOwner, columnKey } = target;
    const next = clear ? {} : formatForTarget(target, scope);
    if (!clear && $("useBackground").checked && isColor($("backgroundColor").value)) next.bg = $("backgroundColor").value;
    if (!clear && $("useForeground").checked && isColor($("foregroundColor").value)) next.fg = $("foregroundColor").value;
    if (scope === "row") owner.format = next;
    else if (scope === "column") {
      if (!tableOwner.columnFormats || typeof tableOwner.columnFormats !== "object" || Array.isArray(tableOwner.columnFormats)) tableOwner.columnFormats = {};
      if (clear) delete tableOwner.columnFormats[columnKey];
      else tableOwner.columnFormats[columnKey] = next;
    } else {
      if (!owner.cellFormats || typeof owner.cellFormats !== "object" || Array.isArray(owner.cellFormats)) owner.cellFormats = {};
      if (clear) delete owner.cellFormats[columnKey];
      else owner.cellFormats[columnKey] = next;
    }
  }
  savePeople();
  closeColorDialog();
  render();
}
function updatePaintSelection() {
  for (const [key, target] of paintCells) {
    const selected = paintSelected.has(key);
    target.cell.classList.toggle("paint-selected", selected);
    target.cell.setAttribute("aria-selected", selected ? "true" : "false");
  }
  if (paintToolbar) {
    const count = paintSelected.size;
    paintToolbar.apply.textContent = "Tô màu (" + count + " ô)";
    paintToolbar.apply.disabled = !count;
    paintToolbar.clear.disabled = !count;
    paintToolbar.multi.classList.toggle("paint-active", paintMulti);
    paintToolbar.multi.setAttribute("aria-pressed", paintMulti ? "true" : "false");
  }
}
function resetPaintSelection() {
  paintSelected.clear();
  paintAnchor = "";
  paintDrag = null;
  paintSkipClick = false;
  updatePaintSelection();
}
function selectRange(fromKey, toKey, base = new Set()) {
  const a = paintCells.get(fromKey), b = paintCells.get(toKey);
  if (!a || !b || a.tableLabel !== b.tableLabel) return false;
  const r1 = Math.min(a.rowIndex, b.rowIndex), r2 = Math.max(a.rowIndex, b.rowIndex);
  const c1 = Math.min(a.colIndex, b.colIndex), c2 = Math.max(a.colIndex, b.colIndex);
  paintSelected = new Set(base);
  for (const [key, t] of paintCells) {
    if (t.tableLabel === a.tableLabel && t.rowIndex >= r1 && t.rowIndex <= r2 && t.colIndex >= c1 && t.colIndex <= c2) {
      paintSelected.add(key);
    }
  }
  updatePaintSelection();
  return true;
}
function selectPaintCell(key, event) {
  if (paintSkipClick) { paintSkipClick = false; return; }
  const add = !!(event?.ctrlKey || event?.metaKey || paintMulti);
  if (event?.shiftKey && paintAnchor && selectRange(paintAnchor, key, add ? paintSelected : new Set())) return;
  if (add) {
    if (paintSelected.has(key)) paintSelected.delete(key);
    else paintSelected.add(key);
  } else {
    paintSelected = new Set([key]);
  }
  paintAnchor = key;
  updatePaintSelection();
}
function renderPaintToolbar() {
  const box = make("div", undefined, "paint-hint paint-toolbar");
  const hint = make("div", "Kéo chọn vùng, Shift + bấm để chọn dải, Ctrl/⌘ + bấm để chọn thêm từng ô.", "paint-instruction");
  const controls = make("div", undefined, "paint-controls");
  const multi = make("button", "Chọn nhiều");
  multi.title = "Bật để bấm chọn nhiều ô trên điện thoại hoặc không cần giữ Ctrl";
  multi.onclick = () => { paintMulti = !paintMulti; updatePaintSelection(); };
  const clear = make("button", "Bỏ chọn");
  clear.onclick = resetPaintSelection;
  const apply = make("button", "Tô màu (0 ô)", "primary");
  apply.onclick = openSelectedColorDialog;
  controls.append(multi, clear, apply);
  box.append(hint, controls);
  paintToolbar = { multi, clear, apply };
  return box;
}
function decorateColorCell(cell, person, owner, columnKey, columnLabel, tableLabel, rowLabel) {
  const tableOwner = tableLabel === "Tổng kết" ? person.summary : person;
  const style = effectiveFormat(owner, columnKey, tableOwner);
  if (style.bg) cell.style.setProperty("background-color", style.bg, "important");
  if (style.fg) cell.style.setProperty("color", style.fg, "important");
  if (!IS_ADMIN || paintPersonId !== person.id) return;
  const tableRows = tableLabel === "Tổng kết" ? person.summary.rows : person.rows;
  const tableColumns = tableLabel === "Tổng kết" ? person.summary.columns : person.columns.filter(c => c.visible);
  const rowKey = owner === tableOwner.headerFormat ? "header" : owner.id;
  const key = tableLabel + "|" + rowKey + "|" + columnKey;
  const target = { key, cell, person, owner, tableOwner, rowKey, columnKey, columnLabel, tableLabel, rowLabel,
    rowIndex: tableRows.indexOf(owner) + 1, colIndex: tableColumns.findIndex(c => c.key === columnKey) };
  paintCells.set(key, target);
  cell.classList.add("paintable");
  cell.tabIndex = 0;
  cell.title = "Bấm hoặc kéo để chọn ô";
  const choose = ev => {
    if (ev?.target?.closest?.("button")) return;
    ev?.preventDefault?.();
    selectPaintCell(key, ev);
  };
  cell.onclick = choose;
  cell.onkeydown = ev => {
    if (ev.key === "Enter" || ev.key === " ") { paintSkipClick = false; choose(ev); }
  };
  cell.onpointerdown = ev => {
    paintSkipClick = false;
    if (ev.button !== 0 || ev.pointerType === "touch" || ev.shiftKey || ev.target?.closest?.("button")) return;
    paintDrag = { start: key, moved: false, base: (ev.ctrlKey || ev.metaKey || paintMulti) ? new Set(paintSelected) : new Set() };
  };
  cell.onpointerenter = ev => {
    if (!paintDrag || !(ev.buttons & 1) || (key === paintDrag.start && !paintDrag.moved)) return;
    if (selectRange(paintDrag.start, key, paintDrag.base)) {
      paintDrag.moved = true;
      paintAnchor = paintDrag.start;
    }
  };
}
function finishPaintDrag() {
  if (paintDrag?.moved) paintSkipClick = true;
  paintDrag = null;
}
document.addEventListener("pointerup", finishPaintDrag);
document.addEventListener("pointercancel", finishPaintDrag);
if ($("colorScope")) {
$("colorScope").onchange = loadColorControls;
for (const id of ["useBackground","useForeground","backgroundColor","foregroundColor"]) {
  $(id).oninput = refreshColorPreview;
  $(id).onchange = refreshColorPreview;
}
$("closeColor").onclick = $("cancelColor").onclick = closeColorDialog;
$("clearColor").onclick = () => applyColor(true);
$("colorForm").onsubmit = e => { e.preventDefault(); applyColor(); };
}
function savePeople() {
  if (!IS_ADMIN) return;
  if (typeof markDashboardDirty === "function") markDashboardDirty();
}
function refreshFilter() {
  if (selectedPerson !== "all" && !people.some(p => p.id === selectedPerson)) selectedPerson = "all";
  const all = make("option", "Tất cả (" + people.length + ")");
  all.value = "all";
  $("personFilter").replaceChildren(all);
  for (const p of people) {
    const option = make("option", p.name);
    option.value = p.id;
    $("personFilter").append(option);
  }
  $("personFilter").value = selectedPerson;
}
function filteredPeople() {
  return selectedPerson === "all" ? people : people.filter(p => p.id === selectedPerson);
}
function showPersonDialog(id = "") {
  if (!IS_ADMIN || !DASHBOARD_READY) return;
  editingPersonId = id;
  const p = people.find(x => x.id === id);
  $("personTitle").textContent = p ? "Sửa người" : "Thêm người";
  $("personName").value = p?.name || "";
  $("initialRows").value = "1";
  $("initialRowsField").hidden = !!p;
  $("initialRows").disabled = !!p;
  $("deletePerson").hidden = !p;
  $("personError").textContent = "";
  $("personDialog").showModal();
  $("personName").focus();
}
function closePersonDialog() {
  $("personDialog").close();
  editingPersonId = "";
}
$("personFilter").onchange = () => {
  selectedPerson = $("personFilter").value;
  render();
};
if ($("addPerson")) {
$("addPerson").onclick = () => showPersonDialog();
$("closePerson").onclick = $("cancelPerson").onclick = closePersonDialog;
$("personForm").onsubmit = e => {
  e.preventDefault();
  if (!IS_ADMIN) return;
  const name = $("personName").value.trim();
  if (!name) { $("personError").textContent = "Nhập tên người."; return; }
  if (people.some(p => p.id !== editingPersonId && p.name.toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"))) {
    $("personError").textContent = "Tên này đã tồn tại. Thêm ký hiệu phân biệt nếu cần.";
    return;
  }
  if (editingPersonId) {
    const p = people.find(x => x.id === editingPersonId);
    if (!p) return;
    p.name = name;
  } else {
    const rowCount = Number($("initialRows").value);
    if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 100) {
      $("personError").textContent = "Số dòng ban đầu phải từ 1 đến 100."; return;
    }
    const p = createPerson(name, rowCount);
    people.push(p);
    // Hiển thị tất cả bảng sau khi thêm người mới.
    selectedPerson = "all";
    savePeople();
    closePersonDialog();
    render();
    document.getElementById("section-" + p.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  savePeople();
  closePersonDialog();
  render();
};
$("deletePerson").onclick = () => {
  if (!IS_ADMIN) return;
  const p = people.find(x => x.id === editingPersonId);
  if (!p || !confirm("Xóa bảng của " + p.name + " khỏi Dashboard? Dữ liệu Google Sheets không bị xóa.")) return;
  people = people.filter(x => x.id !== p.id);
  if (selectedPerson === p.id) selectedPerson = "all";
  savePeople();
  closePersonDialog();
  render();
};

}

function render() {
  refreshFilter();
  paintCells = new Map();
  paintToolbar = null;
  $("tables").replaceChildren();
  const shown = filteredPeople();
  if (!shown.length) $("tables").append(make("div", !DASHBOARD_READY ? (typeof dashboardLoading !== "undefined" && !dashboardLoading ? "Chưa tải được dữ liệu. Kiểm tra kết nối và nhấn Làm mới." : "Đang tải dữ liệu…") : IS_ADMIN ? "Chưa có bảng. Chọn + Thêm người hoặc Nhập bố cục V9." : "Chưa có bảng được công bố.", "empty-state"));
  for (const person of shown) {
    const visible = person.columns.filter(c => c.visible);
    const section = make("section", undefined, "person");
    section.id = "section-" + person.id;
    const personHeader = make("div", undefined, "person-header");
    const personTitle = make("div", undefined, "person-title");
    personTitle.append(make("h2", person.name));
    if (IS_ADMIN) personTitle.append(make("span", person.rows.length + " hàng · " + visible.length + " cột" + (person.source ? " · Google Sheets" : " · Chưa mapping"), "row-count"));
    personHeader.append(personTitle);
    if (IS_ADMIN) {
    const headerActions = make("div", undefined, "person-actions");
    const customize = make("button", "⚙ Cột riêng");
    customize.title = "Tùy chỉnh cột bảng khoản gửi của " + person.name;
    customize.setAttribute("aria-label", "Tùy chỉnh cột riêng của " + person.name);
    customize.onclick = () => showColumnDialog(person.id);
    const edit = make("button", "Sửa");
    edit.title = "Đổi tên hoặc xóa người";
    edit.onclick = () => showPersonDialog(person.id);
    const paint = make("button", paintPersonId === person.id ? "✓ Xong tô màu" : "🎨 Tô màu", paintPersonId === person.id ? "paint-active" : "");
    paint.title = "Tô màu hàng, cột hoặc ô của " + person.name;
    paint.setAttribute("aria-pressed", paintPersonId === person.id ? "true" : "false");
    paint.onclick = () => {
      paintPersonId = paintPersonId === person.id ? "" : person.id;
      paintMulti = false;
      resetPaintSelection();
      render();
    };
    const mapping = make("button", "Liên kết dữ liệu");
    mapping.title = "Chọn sheet, cột và ô nguồn cho " + person.name;
    mapping.onclick = () => { if (typeof showMappingDialog === "function") showMappingDialog(person.id); };
    headerActions.append(mapping, customize, paint, edit);
    personHeader.append(headerActions);
    }
    section.append(personHeader);
    if (IS_ADMIN && paintPersonId === person.id) {
      section.append(renderPaintToolbar());
    }
    if (!person.headerFormat || typeof person.headerFormat !== "object") person.headerFormat = {};
    const wrap = make("div", undefined, "table-scroll");
    const table = make("table");
    const manualRows = IS_ADMIN && !person.source;
    const tableWidth = visible.reduce((sum, c) => sum + c.width, 0) + (manualRows ? 36 : 0);
    table.style.width = tableWidth + "px";
    section.style.width = tableWidth + "px";
    section.style.maxWidth = "100%";
    const cols = make("colgroup");
    const head = make("thead");
    const headerRow = make("tr");
    for (const column of visible) {
      const col = make("col");
      col.style.width = column.width + "px";
      cols.append(col);
      const th = make("th", column.label);
      th.scope = "col";
      decorateColorCell(th, person, person.headerFormat, column.key, column.label, "Tiền gửi", "Tiêu đề");
      headerRow.append(th);
    }
    if (manualRows) {
    const actionCol = make("col");
    actionCol.style.width = "36px";
    cols.append(actionCol);
    const actionHead = make("th", "", "action-th");
    actionHead.setAttribute("aria-label", "Thao tác dòng");
    headerRow.append(actionHead);
    }
    head.append(headerRow);
    const body = make("tbody");
    for (const item of person.rows) {
      const row = make("tr");
      for (const column of visible) {
        const rawValue = item.values?.[column.key];
        const value = rawValue !== undefined && rawValue !== null ? (rawValue === "" ? "—" : rawValue) : (column.key === "name" && !column.sourceCol ? person.name : "—");
        const td = make("td", value, column.numeric ? "numeric" : "");
        td.dataset.col = column.key;
        decorateColorCell(td, person, item, column.key, column.label, "Tiền gửi", "Hàng " + (person.rows.indexOf(item) + 1));
        row.append(td);
      }
      if (manualRows) {
      const actions = make("td", undefined, "action-td");
      const del = make("button", "×");
      del.type = "button";
      del.title = "Xóa dòng";
      del.setAttribute("aria-label", "Xóa dòng của " + person.name);
      del.onclick = () => {
        if (!confirm("Xóa dòng này?")) return;
        person.rows = person.rows.filter(r => r.id !== item.id);
        savePeople();
        render();
      };
      actions.append(del);
      row.append(actions);
      }
      body.append(row);
    }
    if (!person.rows.length) {
      const row = make("tr");
      const cell = make("td", IS_ADMIN ? (person.source ? "Không có dòng dữ liệu phù hợp trong Sheet." : "Chưa có hàng. Chọn Liên kết dữ liệu.") : "Chưa có khoản gửi.");
      cell.colSpan = visible.length + (manualRows ? 1 : 0);
      row.append(cell);
      body.append(row);
    }
    table.append(cols, head, body);
    wrap.append(table);
    section.append(wrap);

    const summaryRow = make("div", undefined, "summary-row");
    if (manualRows) {
    const add = make("button", "+ Thêm hàng", "row-button add-row");
    add.title = "Thêm riêng một hàng vào bảng khoản gửi của " + person.name;
    add.onclick = () => { person.rows.push(createRow()); savePeople(); render(); };
    summaryRow.append(add);
    } else if (IS_ADMIN && person.source) {
      summaryRow.append(make("span", "Thêm/xóa dòng trong Google Sheets rồi làm mới.", "source-row-hint"));
    }
    summaryRow.append(renderSummary(person));
    section.append(summaryRow);
    $("tables").append(section);
  }
  // Loại khỏi lựa chọn những ô bị ẩn/xóa hoặc không còn thuộc người đang xem.
  paintSelected = new Set([...paintSelected].filter(key => paintCells.has(key)));
  if (!paintCells.has(paintAnchor)) paintAnchor = "";
  updatePaintSelection();
}
// Chỉ thay cấu trúc tổng kết của người hiện hành. Lãi thật sẽ tính sau.
function renderSummary(person) {
  const data = person.summary;
  if (!data.headerFormat || typeof data.headerFormat !== "object") data.headerFormat = {};
  const panel = make("div", undefined, "summary-panel");
  const tools = make("div", undefined, "summary-tools");
  const label = make("span", "Tổng kết", "summary-title");
  tools.append(label);
  if (IS_ADMIN) {
  const addRow = make("button", "+ Hàng", "row-button");
  addRow.title = "Thêm hàng tổng kết của " + person.name;
  addRow.onclick = () => {
    data.rows.push({ id: newId(), metric: "custom_" + newId(), cells: { label: "Chỉ tiêu mới" } });
    savePeople();
    render();
  };
  const addCol = make("button", "+ Cột", "row-button");
  addCol.title = "Thêm cột tổng kết của " + person.name;
  addCol.onclick = () => {
    data.columns.push({ key: "custom_" + newId(), label: "Cột mới", width: 120 });
    savePeople();
    render();
  };
  tools.append(addRow, addCol);
  }
  panel.append(tools);
  const wrap = make("div", undefined, "summary-scroll");
  const table = make("table", undefined, "summary summary-editable");
  table.style.width = (data.columns.reduce((sum, c) => sum + c.width, 0) + (IS_ADMIN ? 32 : 0)) + "px";
  const cols = make("colgroup");
  const head = make("thead");
  const header = make("tr");
  for (const col of data.columns) {
    const cg = make("col");
    cg.style.width = col.width + "px";
    cols.append(cg);
    const th = make("th");
    th.scope = "col";
    if (IS_ADMIN) {
    const box = make("div", undefined, "summary-colhead");
    const name = make("input");
    name.type = "text";
    name.value = col.label;
    name.maxLength = 60;
    name.setAttribute("aria-label", "Tên cột tổng kết " + col.label);
    name.title = paintPersonId === person.id ? "Chọn ô để tô màu" : "Sửa tên cột";
    name.readOnly = paintPersonId === person.id;
    name.onchange = () => {
      col.label = name.value.trim() || col.label;
      name.value = col.label;
      savePeople();
    };
    box.append(name);
    if (col.key !== "label" && col.key !== "value") {
      const remove = make("button", "×", "summary-delete");
      remove.type = "button";
      remove.title = "Xóa cột tổng kết";
      remove.setAttribute("aria-label", "Xóa cột " + col.label);
      remove.onclick = () => {
        if (!confirm("Xóa cột tổng kết này của " + person.name + "?")) return;
        data.columns = data.columns.filter(c => c.key !== col.key);
        for (const r of data.rows) {
          delete r.cells[col.key];
          if (r.sources) delete r.sources[col.key];
          if (r.cellFormats) delete r.cellFormats[col.key];
        }
        if (data.columnFormats) delete data.columnFormats[col.key];
        if (data.headerFormat?.cellFormats) delete data.headerFormat.cellFormats[col.key];
        savePeople(); render();
      };
      box.append(remove);
    }
    th.append(box);
    } else { th.textContent = col.label; }
    decorateColorCell(th, person, data.headerFormat, col.key, col.label, "Tổng kết", "Tiêu đề");
    header.append(th);
  }
  if (IS_ADMIN) {
  const actionCol = make("col");
  actionCol.style.width = "32px";
  cols.append(actionCol);
  const actionHead = make("th", "", "action-th");
  actionHead.setAttribute("aria-label", "Xóa hàng tổng kết");
  header.append(actionHead);
  }
  head.append(header);
  const body = make("tbody");
  for (const item of data.rows) {
    const row = make("tr");
    if (item.metric === "balance") row.className = "balance-row";
    for (const col of data.columns) {
      const cell = make("td", undefined, col.key === "label" ? "summary-label-cell" : "summary-value-cell");
      if (IS_ADMIN && col.key === "label" && !item.sources?.label) {
        const input = make("input");
        input.type = "text";
        input.value = item.cells.label || "";
        input.maxLength = 100;
        input.title = paintPersonId === person.id ? "Chọn ô để tô màu" : "Sửa tên hàng tổng kết";
        input.readOnly = paintPersonId === person.id;
        input.setAttribute("aria-label", "Tên hàng tổng kết");
        input.onchange = () => {
          item.cells.label = input.value.trim();
          input.value = item.cells.label;
          savePeople();
        };
        cell.append(input);
      } else {
        cell.textContent = item.cells[col.key] === "" || item.cells[col.key] == null ? "—" : item.cells[col.key];
      }
      decorateColorCell(cell, person, item, col.key, col.label, "Tổng kết", item.cells.label || ("Hàng " + (data.rows.indexOf(item) + 1)));
      row.append(cell);
    }
    if (IS_ADMIN) {
    const actions = make("td", undefined, "action-td");
    const del = make("button", "×");
    del.title = "Xóa hàng tổng kết";
    del.setAttribute("aria-label", "Xóa hàng tổng kết " + (item.cells.label || ""));
    del.onclick = () => {
      if (!confirm("Xóa hàng tổng kết này của " + person.name + "?")) return;
      data.rows = data.rows.filter(r => r.id !== item.id);
      savePeople(); render();
    };
    actions.append(del); row.append(actions);
    }
    body.append(row);
  }
  if (!data.rows.length) {
    const row = make("tr");
    const cell = make("td", IS_ADMIN ? "Chọn + Hàng để thêm chỉ tiêu." : "Chưa có tổng kết.");
    cell.colSpan = data.columns.length + (IS_ADMIN ? 1 : 0);
    row.append(cell); body.append(row);
  }
  table.append(cols, head, body);
  wrap.append(table);
  panel.append(wrap);
  return panel;
}
function renderColumns() {
  const list = $("columnList");
  const header = make("div", undefined, "col-head");
  for (const label of ["Hiện", "Tên cột", "Rộng (px)", "Thứ tự / xóa"]) {
    header.append(make("div", label));
  }
  list.replaceChildren(header);
  draft.forEach((c, i) => {
    const row = make("div", undefined, "col-row");
    const check = make("input");
    check.type = "checkbox";
    check.checked = c.visible;
    check.setAttribute("aria-label", "Hiển thị " + c.label);
    check.onchange = () => { c.visible = check.checked; };
    const name = make("input");
    name.type = "text";
    name.value = c.label;
    name.setAttribute("aria-label", "Tên cột " + (i + 1));
    name.oninput = () => { c.label = name.value; };
    const width = make("input");
    width.type = "number";
    width.min = "60"; width.max = "500";
    width.value = c.width;
    width.setAttribute("aria-label", "Chiều rộng cột " + (i + 1));
    width.oninput = () => { c.width = Number(width.value); };
    const actions = make("div", undefined, "col-actions");
    const up = make("button", "↑");
    up.title = "Đưa lên"; up.disabled = i === 0;
    up.onclick = () => move(i, -1);
    const down = make("button", "↓");
    down.title = "Đưa xuống"; down.disabled = i === draft.length - 1;
    down.onclick = () => move(i, 1);
    const remove = make("button", "×");
    remove.title = "Xóa cột tùy chỉnh";
    remove.disabled = DEFAULT_COLUMNS.some(d => d.key === c.key);
    remove.onclick = () => { draft.splice(i, 1); renderColumns(); };
    actions.append(up, down, remove);
    row.append(check, name, width, actions);
    list.append(row);
  });
}
function move(i, delta) {
  const target = i + delta;
  if (target < 0 || target >= draft.length) return;
  [draft[i], draft[target]] = [draft[target], draft[i]];
  renderColumns();
}
function showColumnDialog(personId = "") {
  if (!IS_ADMIN || !DASHBOARD_READY) return;
  const p = personId ? people.find(x => x.id === personId) : null;
  if (personId && !p) return;
  columnOwnerId = p ? p.id : "";
  draft = clone(p ? p.columns : columns);
  $("dialogTitle").textContent = p ? "Cột riêng — " + p.name : "Cột mặc định";
  $("columnScopeHint").textContent = p
    ? "Chỉ thay đổi bảng tiền gửi của " + p.name + ". Các người khác không đổi."
    : "Dùng cho người mới được thêm; không thay đổi bảng của người hiện có.";
  $("resetColumns").textContent = p ? "Dùng mẫu mặc định" : "Khôi phục ban đầu";
  $("settingError").textContent = "";
  renderColumns();
  $("columnDialog").showModal();
}
if ($("openColumns")) {
$("openColumns").onclick = () => showColumnDialog();
$("addColumn").onclick = () => {
  if (!IS_ADMIN) return;
  draft.push({ key: "custom_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    label: "Cột mới", width: 115, visible: true });
  renderColumns();
};
$("resetColumns").onclick = () => {
  if (!IS_ADMIN) return;
  draft = clone(columnOwnerId ? columns : DEFAULT_COLUMNS);
  $("settingError").textContent = "";
  renderColumns();
};
$("saveColumns").onclick = () => {
  if (!IS_ADMIN) return;
  if (!draft.some(c => c.visible)) {
    $("settingError").textContent = "Cần hiển thị ít nhất một cột.";
    return;
  }
  if (draft.some(c => !c.label.trim() || !Number.isFinite(c.width) || c.width < 60 || c.width > 500)) {
    $("settingError").textContent = "Tên cột không được trống, chiều rộng từ 60 đến 500 px.";
    return;
  }
  const next = draft.map(c => ({ ...c, label: c.label.trim() }));
  if (!validColumns(next)) {
    $("settingError").textContent = "Cấu hình cột không hợp lệ.";
    return;
  }
  if (columnOwnerId) {
    const p = people.find(x => x.id === columnOwnerId);
    if (!p) return;
    p.columns = clone(next);
    savePeople();
  } else {
    // Mẫu dùng cho người mới; lưu chung khi công bố Dashboard.
    columns = clone(next);
    savePeople();
  }
  render();
  $("columnDialog").close();
};
}
// Auth-client gọi sau khi máy chủ xác nhận phiên. Luôn xóa dữ liệu admin khi đổi vai trò.
function setAdminMode(enabled) {
  IS_ADMIN = enabled === true;
  DASHBOARD_READY = false;
  document.body.dataset.mode = IS_ADMIN ? "admin" : "viewer";
  $("adminControls").hidden = !IS_ADMIN;
  $("pageTitle").textContent = IS_ADMIN ? "Quản trị sổ tiền gửi" : "Sổ tiền gửi";
  $("pageSubtitle").textContent = IS_ADMIN ? "Google Sheets · Bố cục và mapping" : "Xem thông tin theo từng người";
  $("loginButton").hidden = IS_ADMIN;
  $("logoutButton").hidden = !IS_ADMIN;
  paintPersonId = "";
  paintMulti = false;
  resetPaintSelection();
  for (const id of ["columnDialog", "personDialog", "colorDialog", "mappingDialog"]) {
    if ($(id)?.open) $(id).close();
  }
  editingPersonId = "";
  columnOwnerId = "";
  colorContext = null;
  columns = clone(DEFAULT_COLUMNS);
  people = [];
  render();
  if (typeof dashboardRoleChanged === "function") dashboardRoleChanged();
}
render();

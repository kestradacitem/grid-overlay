const PRESETS = [
  { name: "None (rulers & guides only)", container: 0, text: 0, columns: 0, gutter: 0 },
  { name: "Center line only", container: 0, text: 0, columns: 0, gutter: 0, center: true },
  { name: "Email 600 (text 520)", container: 600, text: 520, columns: 0, gutter: 0 },
  { name: "Email 660 (text 520)", container: 660, text: 520, columns: 0, gutter: 0 },
  { name: "Email 660 · 2 columns", container: 660, text: 600, columns: 2, gutter: 20 },
  { name: "Mobile 375 (24 margins)", container: 375, text: 327, columns: 0, gutter: 0 },
  { name: "Web 1200 · 12 columns", container: 1200, text: 1140, columns: 12, gutter: 24 },
  { name: "Web 1440 · 12 columns", container: 1440, text: 1280, columns: 12, gutter: 32 },
];
const DEFAULTS = { layout: PRESETS[3], color: "Magenta", opacity: 0.6, baseline: 0, offsetX: 0, showCenter: true, showLabels: true, edgeLines: true, rulers: true, snap: true };
const $ = id => document.getElementById(id);
const pre = $("preset");
[...PRESETS.map(p => p.name), "Custom"].forEach(n => pre.add(new Option(n, n)));
let tabId;

function fill(S) {
  const L = S.layout;
  pre.value = PRESETS.some(p => p.name === L.name) ? L.name : "Custom";
  for (const k of ["container", "text", "columns", "gutter"]) $(k).value = L[k];
  $("color").value = S.color; $("opacity").value = S.opacity; $("baseline").value = String(S.baseline);
  $("showCenter").checked = S.showCenter; $("showLabels").checked = S.showLabels; $("edgeLines").checked = S.edgeLines; $("rulers").checked = S.rulers; $("snap").checked = S.snap; $("offsetX").value = S.offsetX;
}
chrome.storage.sync.get(DEFAULTS, fill);
const set = patch => chrome.storage.sync.set(patch);

pre.onchange = () => { const p = PRESETS.find(p => p.name === pre.value); if (p) { set({ layout: p }); fill({ ...readAll(), layout: p }); } };
const customLayout = () => {
  const n = k => Math.max(0, Number($(k).value) || 0);
  const L = { name: `Custom ${n("container")}`, container: n("container"), text: n("text"), columns: Math.round(n("columns")), gutter: n("gutter") };
  pre.value = "Custom"; set({ layout: L });
};
for (const k of ["container", "text", "columns", "gutter"]) $(k).oninput = customLayout;
$("color").onchange = () => set({ color: $("color").value });
$("opacity").oninput = () => set({ opacity: Number($("opacity").value) });
$("baseline").onchange = () => set({ baseline: Number($("baseline").value) });
$("showCenter").onchange = () => set({ showCenter: $("showCenter").checked });
$("showLabels").onchange = () => set({ showLabels: $("showLabels").checked });
$("edgeLines").onchange = () => set({ edgeLines: $("edgeLines").checked });
$("rulers").onchange = () => set({ rulers: $("rulers").checked });
$("snap").onchange = () => set({ snap: $("snap").checked });
$("measure").onclick = () => { toTab({ type: "measure" }); window.close(); };
$("offsetX").oninput = () => set({ offsetX: Number($("offsetX").value) || 0 });
function readAll() {
  return { color: $("color").value, opacity: Number($("opacity").value), baseline: Number($("baseline").value),
           showCenter: $("showCenter").checked, showLabels: $("showLabels").checked, edgeLines: $("edgeLines").checked, rulers: $("rulers").checked, snap: $("snap").checked, offsetX: Number($("offsetX").value) || 0 };
}

const btn = $("toggle");
const showState = r => { const on = !!r?.visible; btn.textContent = on ? "Hide" : "Show"; btn.classList.toggle("on", on);
  if (r?.error) { btn.disabled = true; btn.textContent = "N/A"; btn.title = "Not available on this page"; } };
const toTab = msg => chrome.runtime.sendMessage({ type: "toTab", tabId, msg });
chrome.tabs.query({ active: true, currentWindow: true }, async ([t]) => {
  tabId = t?.id;
  try { const r = await chrome.tabs.sendMessage(tabId, { type: "state" }); showState(r); } catch { showState({ visible: false }); }
});
btn.onclick = async () => showState(await toTab({ type: "toggle" }));
$("clear").onclick = () => toTab({ type: "clear" });

// ---------- saved guide sets (chrome.storage.local: { guideSets: { name: { h, v, layout, offsetX, saved } } }) ----------
const inTab = new URLSearchParams(location.search).has("import");   // opened as a tab so the file picker can't close it
const setMsg = msg => { $("setMsg").textContent = msg; };
const getSets = () => new Promise(r => chrome.storage.local.get({ guideSets: {} }, v => r(v.guideSets || {})));
const putSets = sets => new Promise(r => chrome.storage.local.set({ guideSets: sets }, r));
async function listSets(select) {
  const sets = await getSets(), sel = $("setList");
  sel.innerHTML = "";
  const names = Object.keys(sets).sort((a, b) => a.localeCompare(b));
  names.forEach(n => sel.add(new Option(`${n}  (${sets[n].h.length + sets[n].v.length})`, n)));
  if (!names.length) sel.add(new Option("— none saved —", ""));
  if (select && sets[select]) sel.value = select;
  return sets;
}
listSets();
chrome.tabs.query({ active: true, currentWindow: true }, ([t]) => {
  if (inTab) return;
  try { const u = new URL(t.url); $("setName").value = `${u.hostname.replace(/^www\./, "")} ${new Date().toISOString().slice(0, 10)}`; } catch {}
});
if (inTab) { for (const id of ["toggle", "measure", "clear", "saveSet", "loadSet"]) $(id).disabled = true; setMsg("Import page: choose a file. Then close this tab and use Load from the toolbar icon."); }

$("saveSet").onclick = async () => {
  const name = $("setName").value.trim();
  if (!name) return setMsg("Type a name first.");
  const g = await toTab({ type: "getGuides" });
  if (!g || g.error || !Array.isArray(g.h)) return setMsg("Can't read guides on this page.");
  if (!g.h.length && !g.v.length) return setMsg("No guides on the page yet. Drag some from the rulers first.");
  const sets = await getSets();
  if (sets[name] && !$("saveSet").dataset.confirm) { $("saveSet").dataset.confirm = "1"; $("saveSet").textContent = "Overwrite?"; return setMsg(`"${name}" exists. Click again to overwrite.`); }
  delete $("saveSet").dataset.confirm; $("saveSet").textContent = "Save";
  const s = await new Promise(r => chrome.storage.sync.get(DEFAULTS, r));
  sets[name] = { h: g.h, v: g.v, layout: s.layout, offsetX: s.offsetX, saved: new Date().toISOString() };
  await putSets(sets); await listSets(name);
  setMsg(`Saved "${name}": ${g.h.length} horizontal, ${g.v.length} vertical.`);
};
$("setName").oninput = () => { delete $("saveSet").dataset.confirm; $("saveSet").textContent = "Save"; };

$("loadSet").onclick = async () => {
  const name = $("setList").value, set = (await getSets())[name];
  if (!set) return setMsg("Nothing selected.");
  await new Promise(r => chrome.storage.sync.set({ layout: set.layout || DEFAULTS.layout, offsetX: set.offsetX || 0 }, r));
  const r = await toTab({ type: "setGuides", h: set.h, v: set.v });
  if (!r || r.error) return setMsg("Can't load guides on this page.");
  chrome.storage.sync.get(DEFAULTS, fill); showState(r);
  setMsg(`Loaded "${name}" (${r.lines} guides).`);
};

$("delSet").onclick = async () => {
  const name = $("setList").value, sets = await getSets();
  if (!sets[name]) return setMsg("Nothing selected.");
  if ($("delSet").dataset.confirm !== name) { $("delSet").dataset.confirm = name; $("delSet").textContent = "Sure?"; return setMsg(`Click again to delete "${name}".`); }
  delete sets[name]; delete $("delSet").dataset.confirm; $("delSet").textContent = "Delete";
  await putSets(sets); await listSets(); setMsg(`Deleted "${name}".`);
};
$("setList").onchange = () => { delete $("delSet").dataset.confirm; $("delSet").textContent = "Delete"; };

$("exportSets").onclick = async () => {
  const sets = await getSets();
  if (!Object.keys(sets).length) return setMsg("Nothing saved to export.");
  const blob = new Blob([JSON.stringify({ app: "Grid Overlay", version: 1, guideSets: sets }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `grid-overlay-guides-${new Date().toISOString().slice(0, 10)}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setMsg(`Exported ${Object.keys(sets).length} set(s) to Downloads.`);
};

$("importSets").onclick = () => {
  if (!inTab) { chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?import=1") }); window.close(); return; }
  $("importFile").click();
};
$("importFile").onchange = async () => {
  const f = $("importFile").files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text()), incoming = data.guideSets || {};
    const ok = Object.entries(incoming).filter(([, s]) => s && Array.isArray(s.h) && Array.isArray(s.v));
    if (!ok.length) throw new Error("no guide sets in file");
    const sets = await getSets(); let renamed = 0;
    for (let [n, s] of ok) { let k = n, i = 2; while (sets[k] && JSON.stringify(sets[k]) !== JSON.stringify(s)) { k = `${n} (${i++})`; } if (k !== n) renamed++; sets[k] = s; }
    await putSets(sets); await listSets();
    setMsg(`Imported ${ok.length} set(s)${renamed ? `, ${renamed} renamed to avoid overwriting` : ""}. Close this tab and use Load from the toolbar icon.`);
  } catch (e) { setMsg(`Import failed: ${e.message}`); }
  $("importFile").value = "";
};

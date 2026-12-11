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

// Spacing analyzer (same rules as the Mac app). px = RGBA bytes, w/h = image pixels, s = pixels per CSS px.
// vertical = true: walk rows top→bottom inside column band [b0,b1] (x); false: walk columns left→right inside row band (y).
function GO_analyze(px, w, h, s, vertical, b0, b1, a0, a1) {
  const bmax = vertical ? w - 1 : h - 1, amax = vertical ? h : w;
  const i0 = Math.max(0, Math.floor(b0 * s)), i1 = Math.min(bmax, Math.floor(b1 * s));
  const j0 = Math.max(0, Math.floor(a0 * s)), j1 = Math.min(amax, Math.floor(a1 * s));
  const idx = (a, b) => (vertical ? a * w + b : b * w + a) * 4;
  const diff = (p, q) => Math.max(Math.abs(px[p] - px[q]), Math.abs(px[p + 1] - px[q + 1]), Math.abs(px[p + 2] - px[q + 2]));
  if (!(i1 > i0 && j1 > j0)) return { vertical, b0, b1, segments: [] };
  const runs = [];
  let prevRef = idx(j0, i0);
  for (let a = j0; a < j1; a++) {
    const ref = idx(a, i0);
    let md = 0;
    for (let b = i0; b <= i1; b++) { const d = diff(idx(a, b), ref); if (d > md) md = d; if (md > 40) break; }
    const content = md > 40, last = runs[runs.length - 1];
    if (last && last.content === content && (content || diff(prevRef, ref) <= 12)) last.r1 = a + 1; // split only on a sharp edge
    else runs.push({ r0: a, r1: a + 1, content });
    prevRef = ref;
  }
  const minGap = Math.floor(3 * s), minRun = Math.floor(1.5 * s), cleaned = [];
  for (const run of runs) {
    const prev = cleaned[cleaned.length - 1];
    if (!run.content && run.r1 - run.r0 < minGap && prev && prev.content) run.content = true;
    if (prev && ((prev.content && run.content) || run.r1 - run.r0 < minRun)) prev.r1 = run.r1;
    else cleaned.push({ ...run });
  }
  return { vertical, b0, b1, segments: cleaned.map(r => ({ top: r.r0 / s, bottom: r.r1 / s, gap: !r.content })) };
}
if (typeof module !== "undefined") module.exports = GO_analyze;

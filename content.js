// Grid Overlay — layout grid, Photoshop-style rulers and guides, spacing scan and measure tool.
// Everything is drawn inside the web page only (not the browser tabs/address bar).
(() => {
  if (window.__gridOverlayLoaded) return;
  window.__gridOverlayLoaded = true;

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
  const COLORS = { Magenta: "255,0,153", Cyan: "0,191,255", Red: "255,38,38", Green: "26,217,77", Yellow: "255,217,0" };
  const DEFAULTS = { layout: PRESETS[3], color: "Magenta", opacity: 0.6, baseline: 0, offsetX: 0,
                     showCenter: true, showLabels: true, edgeLines: true, rulers: true, snap: true };
  const MC = "255,69,26";        // spacing-scan color
  const R = 18;                  // ruler thickness
  const SNAP = 6;                // snap distance (px)
  const FONT = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
  const RFONT = "9px ui-monospace, SFMono-Regular, Menlo, monospace";

  let S = { ...DEFAULTS };
  let visible = false, follow = false, scanning = false, capturing = false, measureMode = false;
  let hLines = [], vLines = [], order = [];    // guides in page coordinates; order = undo stack
  let scans = [];                              // scan results in page coordinates
  let meas = null;                             // measure-tool line {x0,y0,x1,y1} in page coordinates
  let drag = null;                             // active guide drag {kind, idx, snapped}
  let bandW = 200, bandH = 24;
  const mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  let host, canvas, ctx, layer, shim, rTop, rLeft, corner, raf = 0;

  chrome.storage.sync.get(DEFAULTS, v => { S = { ...DEFAULTS, ...v }; redraw(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "sync") return;
    for (const k in ch) S[k] = ch[k].newValue ?? DEFAULTS[k];
    redraw();
  });
  const save = patch => { Object.assign(S, patch); chrome.storage.sync.set(patch); redraw(); };

  const vw = () => document.documentElement.clientWidth || innerWidth;   // excludes scrollbar
  const vh = () => document.documentElement.clientHeight || innerHeight;
  const noGrid = () => !(S.layout.container > 0);
  const geom = () => {
    if (noGrid()) return { cx: vw() / 2 + (S.layout.center ? S.offsetX : 0), x0: Math.round(-scrollX), x1: Math.round(vw() - scrollX), none: true };   // page edges
    const cx = vw() / 2 + S.offsetX;
    return { cx, x0: Math.round(cx - S.layout.container / 2), x1: Math.round(cx + S.layout.container / 2) };
  };
  const guideRGB = () => (S.color === "Cyan" ? "255,0,153" : "0,190,230");

  // ---------- DOM ----------
  function build() {
    if (host?.isConnected) return;
    host = document.createElement("grid-overlay-root");
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block;";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      *{box-sizing:border-box}
      canvas{position:absolute;left:0;top:0;pointer-events:none}
      .shim{position:absolute;inset:0;pointer-events:auto;display:none}
      .rt,.rl,.corner{position:absolute;pointer-events:auto;touch-action:none}
      .rt{left:${R}px;top:0;right:0;height:${R}px;cursor:s-resize}
      .rl{left:0;top:${R}px;bottom:0;width:${R}px;cursor:e-resize}
      .corner{left:0;top:0;width:${R}px;height:${R}px;cursor:pointer}
      .gh,.gv{position:absolute;pointer-events:auto;touch-action:none}
      .gh{left:0;right:0;height:9px;margin-top:-4px;cursor:row-resize}
      .gv{top:0;bottom:0;width:9px;margin-left:-4px;cursor:col-resize}
    </style>`;
    canvas = document.createElement("canvas");
    layer = document.createElement("div");
    shim = document.createElement("div"); shim.className = "shim";
    rTop = document.createElement("div"); rTop.className = "rt"; rTop.title = "Drag down to add a horizontal guide";
    rLeft = document.createElement("div"); rLeft.className = "rl"; rLeft.title = "Drag right to add a vertical guide";
    corner = document.createElement("div"); corner.className = "corner"; corner.title = "Measure tool (⌃⇧M) · Esc to exit";
    root.append(canvas, layer, shim, rTop, rLeft, corner);
    document.documentElement.appendChild(host);
    ctx = canvas.getContext("2d");

    rTop.addEventListener("pointerdown", e => newGuide(e, "h"));
    rLeft.addEventListener("pointerdown", e => newGuide(e, "v"));
    corner.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); setMeasure(!measureMode); });
    shim.addEventListener("pointerdown", measureDown);
  }

  function redraw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }

  // ---------- drawing ----------
  function render() {
    if (!visible) { if (host) host.style.display = "none"; return; }
    build();
    host.style.display = "block";
    canvas.style.visibility = capturing ? "hidden" : "visible";
    const dpr = devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + "px"; canvas.style.height = H + "px";
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const L = S.layout, a = +S.opacity, rgb = COLORS[S.color] || COLORS.Magenta, grgb = guideRGB();
    const col = al => `rgba(${rgb},${Math.max(0, Math.min(1, al))})`;
    const sx = scrollX, sy = scrollY;
    const { cx, x0, x1 } = geom();
    const top0 = S.rulers ? R : 0;

    const line = (p, q, r, s, style, dash = []) => {
      ctx.strokeStyle = style; ctx.lineWidth = 1; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(p, q); ctx.lineTo(r, s); ctx.stroke();
    };
    const vline = (x, al, dash = []) => line(x + 0.5, 0, x + 0.5, H, col(al), dash);
    const tag = (t, x, y, bg, align = "center") => {
      ctx.font = FONT; ctx.setLineDash([]);
      const w = ctx.measureText(t).width + 8;
      const lx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
      ctx.fillStyle = bg; ctx.fillRect(Math.round(lx), Math.round(y), w, 14);
      ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(t, Math.round(lx) + 4, Math.round(y) + 7.5);
    };
    // dimension line with end ticks and a centered number; vertical=true measures along y
    const dim = (vertical, p0, p1, at, rgbStr, label) => {
      if (Math.abs(p1 - p0) < 1) return;
      const st = `rgb(${rgbStr})`;
      ctx.strokeStyle = st; ctx.setLineDash([]); ctx.lineWidth = 1; ctx.beginPath();
      if (vertical) {
        ctx.moveTo(at + 0.5, p0 + 1); ctx.lineTo(at + 0.5, p1 - 1);
        ctx.moveTo(at - 4, p0 + 0.5); ctx.lineTo(at + 5, p0 + 0.5); ctx.moveTo(at - 4, p1 - 0.5); ctx.lineTo(at + 5, p1 - 0.5);
      } else {
        ctx.moveTo(p0 + 1, at + 0.5); ctx.lineTo(p1 - 1, at + 0.5);
        ctx.moveTo(p0 + 0.5, at - 4); ctx.lineTo(p0 + 0.5, at + 5); ctx.moveTo(p1 - 0.5, at - 4); ctx.lineTo(p1 - 0.5, at + 5);
      }
      ctx.stroke();
      if (vertical) tag(label, at + 7, (p0 + p1) / 2 - 7, st, "left");
      else tag(label, (p0 + p1) / 2, at - 18, st);
    };

    // ----- layout grid -----
    const none = noGrid();
    if (!none) {
    vline(x0, a); vline(x1 - 1, a);
    let in0 = x0, in1 = x1;
    if (L.text > 0 && L.text < L.container) {
      in0 = Math.round(cx - L.text / 2); in1 = Math.round(cx + L.text / 2);
      ctx.fillStyle = col(a * 0.12); ctx.fillRect(x0, 0, in0 - x0, H); ctx.fillRect(in1, 0, x1 - in1, H);
      vline(in0, a * 0.9, [6, 4]); vline(in1 - 1, a * 0.9, [6, 4]);
    }
    if (L.columns > 1) {
      const n = L.columns, g = L.gutter, cw = (in1 - in0 - g * (n - 1)) / n;
      ctx.fillStyle = col(a * 0.10);
      for (let i = 0; i < n; i++) ctx.fillRect(in0 + i * (cw + g), 0, cw, H);
    }
    if (S.showCenter) vline(Math.round(cx), a * 0.7, [2, 4]);
    }
    const centerOnly = none && S.layout.center;
    if (centerOnly) {
      vline(Math.round(cx), Math.min(1, a + 0.2));
      tag(`center ${Math.round(cx + sx)}` + (S.offsetX ? `  offset ${S.offsetX}` : ""), cx, top0 + 4, col(Math.min(1, a + 0.2)));
    }
    if (S.baseline > 0) {
      const bx0 = none ? 0 : x0, bx1 = none ? W : x1;
      ctx.strokeStyle = col(a * 0.22); ctx.setLineDash([]); ctx.beginPath();
      for (let y = -(sy % S.baseline); y < H; y += S.baseline) { ctx.moveTo(bx0, Math.round(y) + 0.5); ctx.lineTo(bx1, Math.round(y) + 0.5); }
      ctx.stroke();
    }

    // ----- spacing scans -----
    for (const r of scans) {
      const first = r.segments[0], last = r.segments[r.segments.length - 1];
      if (!first) continue;
      const A = g => Math.round(r.vertical ? g - sy : g - sx);
      const B = g => Math.round(r.vertical ? g - sx : g - sy);
      const P = (p, q) => (r.vertical ? [q, p] : [p, q]);
      const b0 = B(r.b0), b1 = B(r.b1), bm = Math.round((b0 + b1) / 2);
      const seg = (p1, q1, p2, q2) => { ctx.moveTo(...P(p1, q1)); ctx.lineTo(...P(p2, q2)); };
      ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.strokeStyle = `rgba(${MC},.35)`; ctx.beginPath();
      for (const b of [b0, b1]) seg(A(first.top), b + 0.5, A(last.bottom), b + 0.5);
      ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = `rgba(${MC},.8)`; ctx.beginPath();
      for (const s of r.segments.slice(1)) seg(A(s.top) + 0.5, b0, A(s.top) + 0.5, b1);
      ctx.stroke();
      if (r.vertical && S.edgeLines) {     // extend every top/bottom border across the whole page
        ctx.setLineDash([5, 4]); ctx.strokeStyle = `rgba(${MC},.45)`; ctx.beginPath();
        for (const s of r.segments.slice(1)) { const y = A(s.top) + 0.5; ctx.moveTo(0, y); ctx.lineTo(b0, y); ctx.moveTo(b1, y); ctx.lineTo(W, y); }
        ctx.stroke(); ctx.setLineDash([]);
      }
      for (const s of r.segments) {
        if (!s.gap) continue;
        const len = s.bottom - s.top; if (len < 1) continue;
        const p0 = A(s.top), p1 = A(s.bottom);
        ctx.strokeStyle = `rgb(${MC})`; ctx.beginPath();
        seg(p0 + 1, bm + 0.5, p1 - 1, bm + 0.5); seg(p0 + 0.5, bm - 4, p0 + 0.5, bm + 5); seg(p1 - 0.5, bm - 4, p1 - 0.5, bm + 5);
        ctx.stroke();
        const t = String(Math.round(len));
        if (r.vertical) tag(t, bm + 7, (p0 + p1) / 2 - 7, `rgb(${MC})`, "left");
        else tag(t, (p0 + p1) / 2, bm - 20, `rgb(${MC})`);
      }
    }

    // ----- guides + every distance between them -----
    const gst = `rgb(${grgb})`;
    const hs = [...new Set(hLines)].sort((p, q) => p - q), vs = [...new Set(vLines)].sort((p, q) => p - q);
    for (const gy of hs) line(0, Math.round(gy - sy) + 0.5, W, Math.round(gy - sy) + 0.5, gst);
    for (const gx of vs) line(Math.round(gx - sx) + 0.5, 0, Math.round(gx - sx) + 0.5, H, gst);
    // horizontal guides: distance between each neighbor, stacked along the left
    const hx = top0 + 6;
    for (let i = 1; i < hs.length; i++) dim(true, Math.round(hs[i - 1] - sy), Math.round(hs[i] - sy), hx, grgb, String(Math.round(hs[i] - hs[i - 1])));
    // vertical guides: container edge → guide → guide → container edge, along the top
    const vy = top0 + (S.showLabels && !none ? 54 : centerOnly ? 38 : 22);
    if (vs.length) {   // container left → each guide → container right, every neighbor pair
      const chain = [...new Set([...(none ? [] : [x0, x1]), ...(centerOnly ? [Math.round(cx)] : []), ...vs.map(v => Math.round(v - sx))])].sort((p, q) => p - q);
      for (let i = 1; i < chain.length; i++) dim(false, chain[i - 1], chain[i], vy, grgb, String(chain[i] - chain[i - 1]));
    }
    // position labels on each guide
    for (const gy of hs) { const y = Math.round(gy - sy); if (y > top0 - 8 && y < H) tag(`y ${Math.round(gy)}`, W - 4, y - 15, gst, "right"); }
    for (const gx of vs) { const x = Math.round(gx - sx); if (x > top0 && x < W) tag(`x ${Math.round(gx - sx - x0)}`, x + 3, H - 18, gst, "left"); }
    if (drag?.snapped) { const d = drag; const p = d.kind === "h" ? hLines[d.idx] - sy : vLines[d.idx] - sx;
      tag("snap", d.kind === "h" ? W / 2 : p + 4, d.kind === "h" ? p + 3 : H / 2, gst, d.kind === "h" ? "center" : "left"); }

    // follow-the-cursor line
    if (follow) {
      const y = Math.round(mouse.y);
      line(0, y + 0.5, W, y + 0.5, col(a), [4, 3]);
      const gy = y + sy, above = hs.filter(v => v < gy).pop();
      let t = `y ${Math.round(gy)}`; if (above !== undefined) t += `  Δ ${Math.round(gy - above)}`;
      tag(t, Math.max(top0 + 60, x0 - 8), y - 15, col(Math.min(1, a + 0.25)), "right");
    }

    // measure-tool line
    if (meas) {
      const p = { x: meas.x0 - sx, y: meas.y0 - sy }, q = { x: meas.x1 - sx, y: meas.y1 - sy };
      const dx = Math.round(Math.abs(meas.x1 - meas.x0)), dy = Math.round(Math.abs(meas.y1 - meas.y0));
      ctx.lineWidth = 3; ctx.setLineDash([]); ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.lineWidth = 1;
      line(p.x, p.y, q.x, q.y, "#0A58CA");
      for (const c of [p, q]) { ctx.fillStyle = "#fff"; ctx.fillRect(c.x - 3, c.y - 3, 7, 7); ctx.fillStyle = "#0A58CA"; ctx.fillRect(c.x - 2, c.y - 2, 5, 5); }
      const len = Math.round(Math.hypot(dx, dy));
      const label = dx && dy ? `${len}  (${dx} × ${dy})` : String(len);
      tag(label, (p.x + q.x) / 2, (p.y + q.y) / 2 - 20, "#0A58CA");
    }

    // size labels
    if (S.showLabels && !none) {
      const bg = col(Math.min(1, a + 0.2));
      tag(String(L.container), cx, top0 + 4, bg);
      if (L.text > 0 && L.text < L.container) tag(String(L.text), cx, top0 + 20, bg);
      if (S.offsetX) tag(`offset ${S.offsetX}`, cx, top0 + 36, bg);
    }

    // ----- rulers (top: 0 = container left edge; left: 0 = page top) -----
    for (const el of [rTop, rLeft, corner]) el.style.display = S.rulers ? "block" : "none";
    if (S.rulers) {
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(255,255,255,.94)"; ctx.fillRect(0, 0, W, R); ctx.fillRect(0, 0, R, H);
      ctx.strokeStyle = "#555"; ctx.lineWidth = 1; ctx.font = RFONT; ctx.fillStyle = "#333"; ctx.textBaseline = "top";
      ctx.beginPath();
      const ox = x0;                                     // top ruler origin (screen x)
      for (let v = Math.ceil((R - ox) / 10) * 10; ox + v < W; v += 10) {
        const x = Math.round(ox + v) + 0.5, len = v % 100 === 0 ? R : v % 50 === 0 ? 9 : 5;
        ctx.moveTo(x, R - len); ctx.lineTo(x, R);
        if (v % 100 === 0) ctx.fillText(String(v), x + 2, 1);
      }
      for (let v = Math.ceil((sy + R) / 10) * 10; v - sy < H; v += 10) {
        const y = Math.round(v - sy) + 0.5, len = v % 100 === 0 ? R : v % 50 === 0 ? 9 : 5;
        ctx.moveTo(R - len, y); ctx.lineTo(R, y);
        if (v % 100 === 0) { ctx.save(); ctx.translate(1, y + 2); ctx.rotate(Math.PI / 2); ctx.fillText(String(v), 0, -9); ctx.restore(); }
      }
      ctx.moveTo(0, R - 0.5); ctx.lineTo(W, R - 0.5); ctx.moveTo(R - 0.5, 0); ctx.lineTo(R - 0.5, H);
      ctx.stroke();
      // container span + guide marks on the rulers
      if (!none) { ctx.fillStyle = col(0.25); ctx.fillRect(Math.max(R, x0), 0, x1 - Math.max(R, x0), 3); }
      ctx.fillStyle = gst;
      for (const gx of vs) ctx.fillRect(Math.round(gx - sx) - 1, R - 6, 3, 6);
      for (const gy of hs) ctx.fillRect(R - 6, Math.round(gy - sy) - 1, 6, 3);
      ctx.fillStyle = measureMode ? "#07336E" : "#fff"; ctx.fillRect(0, 0, R - 1, R - 1);
      ctx.strokeStyle = measureMode ? "#fff" : "#07336E"; ctx.beginPath();
      ctx.moveTo(4, R - 5.5); ctx.lineTo(R - 5, R - 5.5); ctx.moveTo(4.5, R - 8); ctx.lineTo(4.5, R - 3); ctx.moveTo(R - 5.5, R - 8); ctx.lineTo(R - 5.5, R - 3);
      ctx.stroke();
    }

    // grab handles for guides (rebuilt each frame; drags are tracked on window, so this is safe)
    layer.textContent = "";
    hs.forEach(gy => { const el = document.createElement("div"); el.className = "gh"; el.style.top = Math.round(gy - sy) + "px";
      el.title = "Drag to move · drag onto the ruler to delete"; el.addEventListener("pointerdown", e => startDrag(e, "h", gy)); layer.appendChild(el); });
    vs.forEach(gx => { const el = document.createElement("div"); el.className = "gv"; el.style.left = Math.round(gx - sx) + "px";
      el.title = "Drag to move · drag onto the ruler to delete"; el.addEventListener("pointerdown", e => startDrag(e, "v", gx)); layer.appendChild(el); });
    layer.style.display = measureMode ? "none" : "block";
    shim.style.display = drag || measureMode ? "block" : "none";
    shim.style.cursor = drag ? (drag.kind === "h" ? "row-resize" : "col-resize") : "crosshair";
  }

  // ---------- screenshot of the page (for snapping and the spacing scan) ----------
  let cap = null, grabbing = null;
  const capKey = () => [scrollX, scrollY, innerWidth, innerHeight, devicePixelRatio].join();
  function grab(force) {
    if (!force && cap?.key === capKey()) return Promise.resolve(cap);
    if (grabbing) return grabbing;
    grabbing = (async () => {
      const key = capKey();
      capturing = true; render();                     // our own lines must not be in the picture
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40))));
      let res;
      try { res = await chrome.runtime.sendMessage({ type: "capture" }); } finally { capturing = false; render(); }
      if (!res?.ok) throw new Error(res?.error || "capture failed");
      const bmp = await createImageBitmap(await (await fetch(res.data)).blob());
      const oc = new OffscreenCanvas(bmp.width, bmp.height), octx = oc.getContext("2d", { willReadFrequently: true });
      octx.drawImage(bmp, 0, 0);
      cap = { key, w: bmp.width, h: bmp.height, s: bmp.width / innerWidth, px: octx.getImageData(0, 0, bmp.width, bmp.height).data };
      return cap;
    })().finally(() => { grabbing = null; });
    return grabbing;
  }
  // visible edges (text, images, color changes) near the pointer, from the screenshot
  function pixelEdges(kind, x, y) {
    if (!cap || cap.key !== capKey()) return [];
    const r = kind === "h"
      ? GO_analyze(cap.px, cap.w, cap.h, cap.s, true, Math.max(0, x - 60), Math.min(vw(), x + 60), Math.max(0, y - 30), Math.min(vh(), y + 30))
      : GO_analyze(cap.px, cap.w, cap.h, cap.s, false, Math.max(0, y - 12), Math.min(vh(), y + 12), Math.max(0, x - 30), Math.min(vw(), x + 30));
    return r.segments.slice(1).map(g => g.top);
  }

  // ---------- snapping to page content ----------
  // Edges (top/bottom for "h", left/right for "v") of the elements and the text line under the pointer.
  function edgesAt(kind, cxp, cyp) {
    const out = [];
    const add = r => { if (r && r.width > 0 && r.height > 0) out.push(...(kind === "h" ? [r.top, r.bottom] : [r.left, r.right])); };
    const probeX = kind === "h" ? Math.min(Math.max(cxp, 0), vw() - 1) : cxp;
    const probeY = kind === "v" ? Math.min(Math.max(cyp, 0), vh() - 1) : cyp;
    const els = document.elementsFromPoint(probeX, probeY).filter(el => el !== host && el !== document.documentElement && el !== document.body);
    els.slice(0, 6).forEach(el => add(el.getBoundingClientRect()));
    const range = document.caretRangeFromPoint?.(probeX, probeY);
    if (range?.startContainer?.nodeType === 3) {
      const r = document.createRange(); r.selectNodeContents(range.startContainer);
      for (const rc of r.getClientRects()) if (kind === "h" ? (probeY >= rc.top - 2 && probeY <= rc.bottom + 2) : (probeX >= rc.left - 2 && probeX <= rc.right + 2)) add(rc);
    }
    for (const sc of scans) if (sc.vertical === (kind === "h")) for (const s of sc.segments) out.push(kind === "h" ? s.top - scrollY : s.top - scrollX);
    const { x0, x1 } = geom();
    if (kind === "v" && !noGrid()) out.push(x0, x1);
    if (kind === "v" && noGrid() && S.layout.center) out.push(Math.round(geom().cx));
    return out;
  }
  function snapValue(kind, client, other, noSnap, selfIdx) {
    if (noSnap || !S.snap) return { v: client, snapped: false };
    const x = kind === "h" ? other : client, y = kind === "h" ? client : other;
    const list = kind === "h" ? hLines : vLines, off = kind === "h" ? scrollY : scrollX;
    const guides = list.filter((g, i) => i !== selfIdx).map(g => g - off);
    const nearest = cand => { let best = null;
      for (const c of cand) if (Math.abs(c - client) <= SNAP && (best === null || Math.abs(c - client) < Math.abs(best - client))) best = c;
      return best; };
    // priority: other guides, then what you see (pixel edges), then page element boxes
    const best = nearest(guides) ?? nearest(pixelEdges(kind, x, y)) ?? nearest(edgesAt(kind, x, y));
    return best === null ? { v: client, snapped: false } : { v: best, snapped: true };
  }

  // ---------- guide dragging ----------
  function newGuide(e, kind) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const list = kind === "h" ? hLines : vLines;
    list.push(Math.round(kind === "h" ? e.clientY + scrollY : e.clientX + scrollX));
    order.push({ k: kind, v: list[list.length - 1] });
    beginDrag(kind, list.length - 1);
  }
  function startDrag(e, kind, value) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const list = kind === "h" ? hLines : vLines;
    beginDrag(kind, list.indexOf(value));
  }
  function beginDrag(kind, idx) {
    if (idx < 0) return;
    drag = { kind, idx, snapped: false };
    if (S.snap) grab().catch(() => {});
    const list = kind === "h" ? hLines : vLines;
    const onRuler = ev => S.rulers && (kind === "h" ? ev.clientY < R : ev.clientX < R);
    const offPage = ev => (kind === "h" ? ev.clientY < 0 || ev.clientY > vh() : ev.clientX < 0 || ev.clientX > vw());
    const move = ev => {
      ev.preventDefault();
      const c = kind === "h" ? ev.clientY : ev.clientX, other = kind === "h" ? ev.clientX : ev.clientY;
      const s = snapValue(kind, c, other, ev.altKey || onRuler(ev), drag.idx);
      const old = list[drag.idx], nv = Math.round(s.v + (kind === "h" ? scrollY : scrollX));
      order.forEach(o => { if (o.k === kind && o.v === old) o.v = nv; });
      list[drag.idx] = nv; drag.snapped = s.snapped;
      render();
    };
    const up = ev => {
      removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true);
      if (onRuler(ev) || offPage(ev)) { const v = list[drag.idx]; list.splice(drag.idx, 1); order = order.filter(o => !(o.k === kind && o.v === v)); }
      drag = null; render();
    };
    addEventListener("pointermove", move, true); addEventListener("pointerup", up, true);
    render();
  }

  // ---------- measure tool ----------
  function setMeasure(on) { measureMode = on; if (on) { setVisible(true); meas = null; } redraw(); }
  function measureDown(e) {
    if (!measureMode || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const snapPt = (ev, x, y) => {
      if (ev.ctrlKey || ev.altKey) return { x, y };
      const sx2 = snapValue("v", x, y, false, -1), sy2 = snapValue("h", y, x, false, -1);
      return { x: sx2.v, y: sy2.v };
    };
    grab().catch(() => {});
    const p = snapPt(e, e.clientX, e.clientY);
    meas = { x0: p.x + scrollX, y0: p.y + scrollY, x1: p.x + scrollX, y1: p.y + scrollY };
    const move = ev => {
      let q = snapPt(ev, ev.clientX, ev.clientY);
      if (ev.shiftKey) { const dx = Math.abs(q.x + scrollX - meas.x0), dy = Math.abs(q.y + scrollY - meas.y0); if (dx < dy) q.x = meas.x0 - scrollX; else q.y = meas.y0 - scrollY; }
      meas.x1 = q.x + scrollX; meas.y1 = q.y + scrollY; redraw();
    };
    const up = () => { removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); redraw(); };
    addEventListener("pointermove", move, true); addEventListener("pointerup", up, true);
    redraw();
  }

  // ---------- actions ----------
  function setVisible(v) { visible = v; if (!v) { follow = false; measureMode = false; } redraw(); }
  function pin(kind) {
    setVisible(true);
    const c = kind === "h" ? mouse.y : mouse.x, other = kind === "h" ? mouse.x : mouse.y;
    const s = snapValue(kind, c, other, false, -1);
    const v = Math.round(s.v + (kind === "h" ? scrollY : scrollX));
    const list = kind === "h" ? hLines : vLines;
    if (!list.includes(v)) { list.push(v); order.push({ k: kind, v }); }
    redraw();
  }
  function undo() {
    const o = order.pop(); if (!o) return;
    const list = o.k === "h" ? hLines : vLines, i = list.lastIndexOf(o.v);
    if (i >= 0) list.splice(i, 1); else undo();
    redraw();
  }
  function clearAll() { hLines = []; vLines = []; order = []; scans = []; meas = null; redraw(); }

  async function scan() {
    if (scanning) return;
    scanning = true; setVisible(true);
    try {
      const c = await grab(true), px = c.px, bmp = { width: c.w, height: c.h };
      const s = c.s, mx = mouse.x, my = mouse.y;
      const v = GO_analyze(px, bmp.width, bmp.height, s, true, Math.max(0, mx - bandW / 2), Math.min(vw(), mx + bandW / 2), 0, vh());
      const h = GO_analyze(px, bmp.width, bmp.height, s, false, Math.max(0, my - bandH / 2), Math.min(vh(), my + bandH / 2), 0, vw());
      const toPage = (r, da, db) => ({ ...r, b0: r.b0 + db, b1: r.b1 + db, segments: r.segments.map(g => ({ ...g, top: g.top + da, bottom: g.bottom + da })) });
      scans = [toPage(v, scrollY, scrollX), toPage(h, scrollX, scrollY)];
    } catch (e) {
      console.warn("[Grid Overlay] scan failed:", e);
    } finally {
      scanning = false; redraw();
    }
  }

  // ---------- input ----------
  addEventListener("mousemove", e => { mouse.x = e.clientX; mouse.y = e.clientY; if (follow) redraw(); }, { passive: true, capture: true });
  addEventListener("scroll", () => visible && redraw(), { passive: true, capture: true });
  addEventListener("resize", () => visible && redraw());
  addEventListener("keyup", e => { if (e.key === "Escape" && measureMode) setMeasure(false); }, true);

  // Ctrl+Shift + key (⌃⇧ on Mac). Ctrl+Shift+G (show/hide) is a browser shortcut handled by background.js.
  addEventListener("keydown", e => {
    if (!e.ctrlKey || !e.shiftKey || e.metaKey || e.altKey) return;
    const always = ["KeyH", "KeyP", "KeyV", "KeyS", "KeyM"];
    if (!visible && !always.includes(e.code)) return;
    switch (e.code) {
      case "KeyH": follow = !follow; setVisible(true); break;
      case "KeyP": pin("h"); break;
      case "KeyV": pin("v"); break;
      case "KeyM": setMeasure(!measureMode); break;
      case "KeyR": save({ rulers: !S.rulers }); break;
      case "KeyZ": undo(); break;
      case "KeyK": clearAll(); break;
      case "KeyS": scan(); break;
      case "BracketLeft": bandW = Math.max(20, bandW - 40); bandH = Math.max(8, bandH - 8); if (scans.length) scan(); break;
      case "BracketRight": bandW = Math.min(1400, bandW + 40); bandH = Math.min(400, bandH + 8); if (scans.length) scan(); break;
      case "KeyE": save({ edgeLines: !S.edgeLines }); break;
      case "KeyB": save({ baseline: [0, 4, 8][([0, 4, 8].indexOf(S.baseline) + 1) % 3] }); break;
      case "KeyL": { const i = PRESETS.findIndex(p => p.name === S.layout.name); save({ layout: PRESETS[(i + 1) % PRESETS.length] }); break; }
      case "ArrowLeft": save({ offsetX: S.offsetX - 1 }); break;
      case "ArrowRight": save({ offsetX: S.offsetX + 1 }); break;
      case "ArrowDown": save({ offsetX: S.offsetX - 10 }); break;
      case "ArrowUp": save({ offsetX: S.offsetX + 10 }); break;
      case "Digit0": save({ offsetX: 0 }); break;
      default: return;
    }
    e.preventDefault(); e.stopPropagation();
  }, true);

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m.type === "toggle") setVisible(!visible);
    else if (m.type === "show") setVisible(!!m.on);
    else if (m.type === "clear") clearAll();
    else if (m.type === "measure") setMeasure(!measureMode);
    else if (m.type === "getGuides") {
      // vertical guides are saved relative to the layout's center line, so they survive window-width changes
      const cx = geom().cx;
      return reply({ h: [...new Set(hLines)].sort((a, b) => a - b), v: [...new Set(vLines)].sort((a, b) => a - b).map(x => Math.round(x - cx)) });
    }
    else if (m.type === "setGuides") {
      const apply = () => {
        const cx = geom().cx, num = a => (Array.isArray(a) ? a.map(Number).filter(Number.isFinite) : []);
        hLines = num(m.h).map(Math.round); vLines = num(m.v).map(d => Math.round(cx + d));
        order = [...hLines.map(v => ({ k: "h", v })), ...vLines.map(v => ({ k: "v", v }))];
        setVisible(true);
      };
      // the popup may have just changed the layout; read it first so the center line is right
      chrome.storage.sync.get(DEFAULTS, v => { S = { ...DEFAULTS, ...v }; apply(); reply({ visible, lines: hLines.length + vLines.length }); });
      return true;
    }
    reply({ visible, lines: hLines.length + vLines.length });
  });
})();

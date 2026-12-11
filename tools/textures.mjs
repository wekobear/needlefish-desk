// The 2D art of the desk, drawn with canvas: wood, the cutting mat, key legends, screens,
// paper, the night view... Everything is original artwork made here, in site/models/tex.
// The key and book layouts are written next to their atlases for blender/scene_*.py.
//   node tools/textures.mjs [name ...]      (no names: everything)
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "site", "models", "tex");
const WANT = new Set(process.argv.slice(2));
const only = (name) => !WANT.size || WANT.has(name.split(".")[0]);

const ALIAS = { "inter-300": "Inter300", "inter-400": "Inter400", "inter-500": "Inter500", "inter-600": "Inter600",
  "space-mono-400": "Mono", "space-mono-700": "MonoBold", "syne-800": "Syne" };
for (const f of await readdir(join(ROOT, "tools", "fonts"))) {
  const key = f.replace(".ttf", "");
  if (ALIAS[key]) GlobalFonts.registerFromPath(join(ROOT, "tools", "fonts", f), ALIAS[key]);
}
// a handwriting face for pencil annotations and the sticky note: the Mac's own if there is one, else italic Inter
const HAND_FILE = ["Supplemental/Bradley Hand Bold.ttf", "Supplemental/Bradley Hand.ttf"].map((f) => join("/System/Library/Fonts", f)).find(existsSync);
const HAND = HAND_FILE && GlobalFonts.registerFromPath(HAND_FILE, "Hand") ? "Hand" : "Inter400";
const hand = (px) => (HAND === "Hand" ? `${px}px Hand` : `italic ${px}px Inter400`);

await mkdir(OUT, { recursive: true });
const cv = (w, h) => { const c = createCanvas(w, h); return [c, c.getContext("2d")]; };
const out = async (name, c) => { await writeFile(join(OUT, name), c.toBuffer("image/png")); console.log("tex", name); };
const json = (name, data) => writeFile(join(OUT, name), JSON.stringify(data));
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rnd = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };

function noise(seed) {
  const r = rnd(seed), p = new Uint8Array(256), g = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; g[i] = r(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const h = (x, y) => g[p[(p[x & 255] + (y & 255)) & 255]];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
const fbm = (n, x, y, oct = 4, gain = 0.5) => { let s = 0, a = 1, t = 0; for (let i = 0; i < oct; i++) { s += n(x, y) * a; t += a; x = x * 2.03 + 7.1; y = y * 1.97 + 3.3; a *= gain; } return s / t; };

function pixels(w, h, fn) {
  const [c, g] = cv(w, h), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = fn(x, y), i = (y * w + x) * 4;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = p.length > 3 ? p[3] : 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function text(g, str, x, y, font, color, align = "center", baseline = "middle") {
  g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = baseline; g.fillText(str, x, y);
}
function paperGrain(g, w, h, amount = 10, seed = 5) {
  const n = noise(seed), img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const k = (n((i / 4) % w, (i / 4 / w) | 0) - 0.5) * amount * 2; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  g.putImageData(img, 0, 0);
}
const arrow = (g, cx, cy, r, dir) => {      // dir: 0 up, 1 right, 2 down, 3 left
  const a = -Math.PI / 2 + dir * Math.PI / 2;
  g.beginPath();
  for (let k = 0; k < 3; k++) { const t = a + k * Math.PI * 2 / 3; g.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r); }
  g.closePath(); g.fill();
};

// ------------------------------------------------------------------- wood ---
function wood(w, h, light, dark, bands, seed) {
  const n = noise(seed), L = rgb(light), D = rgb(dark), M = mix(L, D, 0.45);
  return pixels(w, h, (x, y) => {
    const u = x / w, v = y / h;
    const wave = fbm(n, u * 2.2, v * 9.0, 3) * 0.75 + fbm(n, u * 0.7 + 9, v * 2.5, 3) * 0.45;
    const s = v * bands + wave * 1.5, f = s - Math.floor(s);
    const band = sm(0.0, 0.04, f) * (1 - sm(0.10, 0.24, f));           // thin darker streaks in pale oak, faint
    const grain = fbm(n, u * 30, v * 300, 3) * 0.16 + fbm(n, u * 3, v * 60, 2) * 0.10;
    const c = mix(mix(L, M, fbm(n, u * 5, v * 5, 2) * 0.5), D, band * 0.30 * (0.6 + fbm(n, u * 12, v * 40, 2) * 0.5));
    return [c[0] * (1 - grain), c[1] * (1 - grain), c[2] * (1 - grain)];
  });
}

// ------------------------------------------------------------------- keys ---
const KB_COLORS = { a: ["#EBE1CC", "#4A3F33"], m: ["#4E3D2E", "#E6DCC8"], s: ["#E5907A", "#4A241C"] };
const ROWS = [
  [["esc", "Escape", 1, "s"], ...Array.from({ length: 12 }, (_, i) => ["F" + (i + 1), "F" + (i + 1), 1, "m"]),
   ["prt", "PrintScreen", 1, "m"], ["del", "Delete", 1, "m"], ["home", "Home", 1, "m"]],
  [[["!", "1"], "Digit1"], [["@", "2"], "Digit2"], [["#", "3"], "Digit3"], [["$", "4"], "Digit4"], [["%", "5"], "Digit5"], [["^", "6"], "Digit6"],
   [["&", "7"], "Digit7"], [["*", "8"], "Digit8"], [["(", "9"], "Digit9"], [[")", "0"], "Digit0"], [["_", "-"], "Minus"], [["+", "="], "Equal"],
   ["backspace", "Backspace", 2, "m"], ["pgup", "PageUp", 1, "m"]],
  [["tab", "Tab", 1.5, "m"], ...[..."QWERTYUIOP"].map((c) => [c, "Key" + c]), [["{", "["], "BracketLeft"], [["}", "]"], "BracketRight"], ["|", "Backslash", 1, "m"], ["pgdn", "PageDown", 1.5, "m"]],
  [["caps", "CapsLock", 1.75, "m"], ...[..."ASDFGHJKL"].map((c) => [c, "Key" + c]), [[":", ";"], "Semicolon"], [['"', "'"], "Quote"], ["enter", "Enter", 2.25, "s"], ["ins", "Insert", 1, "m"]],
  [["shift", "ShiftLeft", 2.25, "m"], ...[..."ZXCVBNM"].map((c) => [c, "Key" + c]), [["<", ","], "Comma"], [[">", "."], "Period"], [["?", "/"], "Slash"],
   ["shift", "ShiftRight", 1.75, "m"], ["^", "ArrowUp", 1, "a"], ["end", "End", 1, "m"]],
  [["ctrl", "ControlLeft", 1.25, "m"], ["cmd", "MetaLeft", 1.25, "m"], ["alt", "AltLeft", 1.25, "m"], ["", "Space", 6.25, "a"], ["alt", "AltRight", 1.25, "m"],
   ["fn", "Fn", 1.25, "m"], ["ctrl", "ControlRight", 1.25, "m"], ["<", "ArrowLeft", 1, "a"], ["v", "ArrowDown", 1, "a"], [">", "ArrowRight", 1, "a"]],
];

function keyboard() {
  const CW = 128, CH = 128, W = CW * 16, H = CH * 6, [c, g] = cv(W, H), layout = [];
  let k = 0;
  ROWS.forEach((row, r) => {
    let x = 0;
    for (const [label, code, w = 1, kind = "a"] of row) {
      const x0 = x * CW, y0 = r * CH, bw = w * CW, [bg, ink] = KB_COLORS[kind];
      layout.push({ i: k++, row: r, x, w, label, code, kind });
      g.fillStyle = bg; g.fillRect(x0, y0, bw, CH);
      // a faint shade on the lower band (the sides of the cap) and a soft light on top
      const grad = g.createLinearGradient(0, y0, 0, y0 + CH);
      grad.addColorStop(0, "rgba(0,0,0,0.10)"); grad.addColorStop(0.12, "rgba(0,0,0,0)"); grad.addColorStop(0.88, "rgba(0,0,0,0)"); grad.addColorStop(1, "rgba(0,0,0,0.13)");
      g.fillStyle = grad; g.fillRect(x0, y0, bw, CH);
      const cx = x0 + bw / 2, cy = y0 + CH / 2;
      g.fillStyle = ink;
      if (["^", "v", "<", ">"].includes(label)) arrow(g, cx, cy, 17, { "^": 0, ">": 1, v: 2, "<": 3 }[label]);
      else if (Array.isArray(label)) { text(g, label[0], cx, cy - 20, "27px Inter600", ink); text(g, label[1], cx, cy + 22, "40px Inter600", ink); }
      else if (label.length === 1) text(g, label, cx, cy + 3, "46px Inter600", ink);
      else text(g, label.toLowerCase(), cx, cy + 2, `${label.length > 6 ? 21 : 26}px Inter600`, ink);
      x += w;
    }
  });
  return Promise.all([out("kb_keys.png", c), json("kb_layout.json", layout)]);
}

function kbIcons() {
  const S = 128, [c, g] = cv(S * 4, S), ink = "#4A2A1E", bg = ["#E8967E", "#D9D1C1", "#E8967E", "#E8967E"];
  bg.forEach((b, i) => { g.fillStyle = b; g.fillRect(i * S, 0, S, S); });
  const sun = (cx, r) => {
    g.strokeStyle = ink; g.lineWidth = 6; g.lineCap = "round";
    g.beginPath(); g.arc(cx, 64, r, 0, Math.PI * 2); g.stroke();
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r + 7), 64 + Math.sin(a) * (r + 7)); g.lineTo(cx + Math.cos(a) * (r + 15), 64 + Math.sin(a) * (r + 15)); g.stroke(); }
  };
  sun(64, 17); sun(192, 9);
  g.fillStyle = ink;                                               // speaker
  g.beginPath(); g.moveTo(292, 54); g.lineTo(306, 54); g.lineTo(322, 38); g.lineTo(322, 90); g.lineTo(306, 74); g.lineTo(292, 74); g.closePath(); g.fill();
  g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.arc(324, 64, 14, -0.9, 0.9); g.stroke();
  g.beginPath(); g.arc(448, 66, 20, -Math.PI / 2 + 0.5, Math.PI * 1.5 - 0.5); g.stroke();   // power
  g.beginPath(); g.moveTo(448, 36); g.lineTo(448, 62); g.stroke();
  return out("kb_icons.png", c);
}

const LAPTOP = [
  [["esc", 1, "Escape"], ...Array.from({ length: 12 }, (_, i) => ["F" + (i + 1), 1, "F" + (i + 1)]), ["tid", 1, "Fn"]],
  [["~", 1, "Backquote"], ...[..."1234567890"].map((d) => [d, 1, "Digit" + d]), ["-", 1, "Minus"], ["=", 1, "Equal"], ["delete", 1.5, "Backspace"]],
  [["tab", 1.5, "Tab"], ...[..."QWERTYUIOP"].map((s) => [s, 1, "Key" + s]), ["[", 1, "BracketLeft"], ["]", 1, "BracketRight"], ["\\", 1, "Backslash"]],
  [["caps", 1.75, "CapsLock"], ...[..."ASDFGHJKL"].map((s) => [s, 1, "Key" + s]), [";", 1, "Semicolon"], ["'", 1, "Quote"], ["return", 1.75, "Enter"]],
  [["shift", 2.25, "ShiftLeft"], ...[..."ZXCVBNM"].map((s) => [s, 1, "Key" + s]), [",", 1, "Comma"], [".", 1, "Period"], ["/", 1, "Slash"], ["shift", 2.25, "ShiftRight"]],
  [["fn", 1, "Fn"], ["ctrl", 1, "ControlLeft"], ["opt", 1, "AltLeft"], ["cmd", 1.25, "MetaLeft"], ["", 6, "Space"], ["cmd", 1.25, "MetaRight"], ["opt", 1, "AltRight"], ["<", 1, "ArrowLeft"], ["^", 1, "ArrowUp"], [">", 1, "ArrowRight"]],
];
function laptopKeys() {
  const U = 160, R = 128, W = 2368, H = R * 6, [c, g] = cv(W, H), layout = [];
  let k = 0;
  LAPTOP.forEach((row, r) => {
    let x = 0;
    for (const [label, w, code] of row) {
      const x0 = x * U, y0 = r * R, bw = w * U;
      layout.push({ i: k++, row: r, x, w, label, code });
      g.fillStyle = "#121214"; g.fillRect(x0, y0, bw, R);
      g.fillStyle = "#1C1C1F"; rr(g, x0 + 4, y0 + 4, bw - 8, R - 8, 10); g.fill();
      const cx = x0 + bw / 2, cy = y0 + R / 2 + 2;
      g.fillStyle = "#E2E5EA";
      if (["<", "^", ">"].includes(label)) arrow(g, cx, cy, 16, { "^": 0, ">": 1, "<": 3 }[label]);
      else if (label === "tid") { g.strokeStyle = "#E2E5EA"; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, 24, 0, Math.PI * 2); g.stroke(); }
      else if (label.length === 1) text(g, label, cx, cy + 2, "44px Inter500", "#E2E5EA");
      else text(g, label, cx, cy + 1, `${label.length > 4 ? 22 : 30}px Inter500`, "#E2E5EA");
      x += w;
    }
  });
  return Promise.all([out("laptop_keys.png", c), json("laptop_layout.json", layout)]);
}

// ------------------------------------------------------------------ desk ---
function cuttingMat() {
  const W = 2048, H = 1492, cm = W / 78.1, [c, g] = cv(W, H);
  g.fillStyle = "#2F6B4C"; g.fillRect(0, 0, W, H);
  const n = noise(21), img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const k = (n((i / 4) % W * 0.05, (i / 4 / W) | 0) - 0.5) * 14; d[i] += k; d[i + 1] += k * 1.2; d[i + 2] += k; }
  g.putImageData(img, 0, 0);
  g.strokeStyle = "rgba(196,224,168,0.30)"; g.lineWidth = 1.2;
  for (let x = 3; x <= 75; x += 1) { g.beginPath(); g.moveTo(x * cm, 3 * cm); g.lineTo(x * cm, H - 3 * cm); g.stroke(); }
  for (let y = 3; y <= 54; y += 1) { g.beginPath(); g.moveTo(3 * cm, y * cm); g.lineTo(W - 3 * cm, y * cm); g.stroke(); }
  g.strokeStyle = "rgba(222,238,178,0.62)"; g.lineWidth = 2.2;
  for (let x = 5; x <= 75; x += 5) { g.beginPath(); g.moveTo(x * cm, 3 * cm); g.lineTo(x * cm, H - 3 * cm); g.stroke(); }
  for (let y = 5; y <= 55; y += 5) { g.beginPath(); g.moveTo(3 * cm, y * cm); g.lineTo(W - 3 * cm, y * cm); g.stroke(); }
  g.strokeStyle = "rgba(222,238,178,0.42)"; g.lineWidth = 1.4;              // angle guides from the top left
  for (const a of [15, 30, 45, 60, 75]) { g.beginPath(); g.moveTo(3 * cm, 3 * cm); g.lineTo(3 * cm + Math.cos(a * Math.PI / 180) * 40 * cm, 3 * cm + Math.sin(a * Math.PI / 180) * 40 * cm); g.stroke(); }
  g.strokeStyle = "rgba(222,238,178,0.55)"; g.lineWidth = 2.5; g.strokeRect(3 * cm, 3 * cm, 72 * cm, 51 * cm);
  g.fillStyle = "rgba(230,240,190,0.85)";
  for (let x = 0; x <= 78; x++) { const long = x % 5 === 0; g.fillRect(x * cm - 0.6, 0, 1.2, long ? cm * 1.6 : cm * 0.7); if (long && x % 10 === 0) text(g, String(x), x * cm, cm * 2.3, "26px Mono", "rgba(230,240,190,0.85)"); }
  for (let y = 0; y <= 57; y++) { const long = y % 5 === 0; g.fillRect(0, y * cm - 0.6, long ? cm * 1.6 : cm * 0.7, 1.2); if (long && y % 10 === 0) text(g, String(y), cm * 2.3, y * cm, "26px Mono", "rgba(230,240,190,0.85)"); }
  g.save(); g.translate(cm * 2.4, H * 0.62); g.rotate(-Math.PI / 2);
  text(g, "SELF-HEALING CUTTING MAT · 3 MM · CM", 0, 0, "24px Mono", "rgba(230,240,190,0.8)", "left");
  g.restore();
  return out("cutting_mat.png", c);
}

// ---------------------------------------------------------------- screens ---
function phoneScreen() {
  const W = 1170, H = 2532, [c, g] = cv(W, H);
  let gr = g.createLinearGradient(0, 0, W * 0.6, H); gr.addColorStop(0, "#1B1440"); gr.addColorStop(0.5, "#2B1B63"); gr.addColorStop(1, "#0B0820");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (const [x, y, r, col] of [[W * 0.25, H * 0.3, 520, "#6C3BD6"], [W * 0.85, H * 0.45, 620, "#B04BD8"], [W * 0.5, H * 0.75, 700, "#2430A8"], [W * 0.7, H * 0.2, 380, "#E070B0"]]) {
    try { g.filter = "blur(90px)"; } catch { /* no filter: hard edge is fine */ }
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col + "88"); rg.addColorStop(1, col + "00");
    g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); g.filter = "none";
  }
  text(g, "22:47", W / 2, 430, "200px Inter300", "rgba(255,255,255,0.94)");
  text(g, "Thursday, 10 December", W / 2, 285, "54px Inter500", "rgba(255,255,255,0.9)");
  g.fillStyle = "#060608"; rr(g, W / 2 - 158, 26, 316, 86, 44); g.fill();            // the island
  g.fillStyle = "rgba(255,255,255,0.85)"; rr(g, W / 2 - 140, H - 44, 280, 10, 5); g.fill();
  return out("phone_screen.png", c);
}

function laptopScreen() {
  const W = 1280, H = 800, [c, g] = cv(W, H), ink = "#121212";
  g.fillStyle = "#F4F3F0"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#E2E0DB"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 108); g.lineTo(W, 108); g.stroke();
  const av = g.createLinearGradient(64, 30, 128, 94); av.addColorStop(0, "#F6A04E"); av.addColorStop(1, "#E2621C");
  g.fillStyle = av; g.beginPath(); g.arc(96, 54, 32, 0, Math.PI * 2); g.fill();
  text(g, "Ask the desk", 154, 44, "32px Inter500", ink, "left");
  text(g, "●", 154, 82, "22px Mono", "#3CB46A", "left");
  text(g, "online", 180, 82, "22px Mono", "#76746F", "left");
  g.fillStyle = "#FFFFFF"; g.strokeStyle = "#E8E6E1"; g.lineWidth = 2; rr(g, 44, 150, 880, 130, 32); g.fill(); g.stroke();
  text(g, "Hello. I'm a script that knows this desk by heart: pick a", 76, 196, "30px Inter400", ink, "left");
  text(g, "question below, or write your own.", 76, 240, "30px Inter400", ink, "left");
  g.font = "30px Inter400"; g.fillStyle = "#FFFFFF"; rr(g, W - 78, 118, 52, 52, 26); g.fill();
  g.strokeStyle = "#F4F3F0"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(W - 52, 154); g.lineTo(W - 52, 136); g.moveTo(W - 62, 146); g.lineTo(W - 52, 135); g.lineTo(W - 42, 146); g.stroke();
  let x = 44; g.font = "26px Inter400";
  for (const q of ["What is his job?", "Which companies has he worked for?", "Where should a newcomer start?", "Did he make a design system?", "What does he work in?"]) {
    const w = g.measureText(q).width + 56; g.fillStyle = "#FFFFFF"; g.strokeStyle = "#DCDAD5"; g.lineWidth = 2; rr(g, x, 566, w, 60, 30); g.fill(); g.stroke();
    text(g, q, x + 28, 598, "26px Inter400", ink, "left"); x += w + 12;
  }
  g.fillStyle = "#FFFFFF"; g.strokeStyle = "#DCDAD5"; rr(g, 44, 660, W - 160, 76, 38); g.fill(); g.stroke();
  text(g, "Type a question…", 76, 700, "28px Inter400", "#9C9A96", "left");
  g.fillStyle = ink; g.beginPath(); g.arc(W - 92, 698, 38, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#F7F6F3"; g.lineWidth = 6; g.beginPath(); g.moveTo(W - 92, 716); g.lineTo(W - 92, 682); g.moveTo(W - 105, 694); g.lineTo(W - 92, 680); g.lineTo(W - 79, 694); g.stroke();
  return out("laptop_screen.png", c);
}

function dots(g, str, x, y, size, pitch, color) {        // text as a dot-matrix, as on the little timer
  const [t, tg] = cv(1024, 256); text(tg, str, 4, 128, "150px MonoBold", "#fff", "left");
  const d = tg.getImageData(0, 0, 1024, 256).data; g.fillStyle = color;
  for (let j = 0; j < 256; j += size) for (let i = 0; i < 1024; i += size) if (d[(j * 1024 + i) * 4 + 3] > 120) { g.beginPath(); g.arc(x + i / size * pitch, y + j / size * pitch, pitch * 0.44, 0, Math.PI * 2); g.fill(); }
}
function timerFace() {
  const [c, g] = cv(1024, 616);
  g.fillStyle = "#000"; g.fillRect(0, 0, 1024, 616);
  dots(g, "25:00", 92, 108, 16, 22, "#F6F6F0");
  text(g, "Deep work", 96, 392, "50px Inter400", "#F6F6F0", "left");
  g.fillStyle = "#303032"; rr(g, 98, 464, 442, 8, 4); g.fill();
  g.fillStyle = "#FF7612"; g.beginPath(); g.arc(812, 468, 24, 0, Math.PI * 2); g.fill();
  return out("timer_face.png", c);
}

function calendarSheet() {
  const [c, g] = cv(1000, 1300), now = new Date();
  g.fillStyle = "#F6F3EC"; g.fillRect(0, 0, 1000, 1300);
  text(g, "THIS WEEK", 90, 120, `64px MonoBold`, "#1E1E22", "left", "alphabetic");
  text(g, "seven days ahead · GMT+2", 90, 170, "30px Mono", "#6E6A62", "left", "alphabetic");
  const x0 = 90, x1 = 960, y0 = 260, y1 = 1130, col = (x1 - x0) / 7;
  g.strokeStyle = "#CDC8BE"; g.lineWidth = 2; g.font = "26px Mono"; g.fillStyle = "#6E6A62";
  for (let h = 9; h <= 19; h++) { const y = y0 + (h - 9) / 10 * (y1 - y0); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.fillText(String(h).padStart(2, "0"), 20, y + 9); }
  for (let i = 0; i <= 7; i++) { g.beginPath(); g.moveTo(x0 + i * col, y0); g.lineTo(x0 + i * col, y1); g.stroke(); }
  for (let i = 0; i < 7; i++) text(g, now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }).toUpperCase(), x0 + i * col + 8, y0 - 24, `26px MonoBold`, i ? "#1E1E22" : "#F27828", "left", "alphabetic");
  g.fillStyle = "#1F4FFF"; rr(g, x0, 1180, x1 - x0, 90, 45); g.fill();
  text(g, "BOOK A SLOT →", (x0 + x1) / 2, 1225, `44px MonoBold`, "#FFFFFF");
  return out("calendar_sheet.png", c);
}

function sticky() {
  const [c, g] = cv(512, 512), gr = g.createLinearGradient(0, 0, 512, 512);
  gr.addColorStop(0, "#EFCB63"); gr.addColorStop(1, "#DFB13F"); g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  g.save(); g.translate(256, 250); g.rotate(-0.12); g.textAlign = "center";
  text(g, "<- pick a", 0, -50, hand(120), "#2A2118"); text(g, "time!", 0, 90, hand(130), "#2A2118");
  g.restore();
  return out("sticky_note.png", c);
}

// ------------------------------------------------------------------ paper ---
function stencil() {
  const W = 2048, H = 1317, [c, g] = cv(W, H), n = noise(31);
  const steel = pixels(W, H, (x, y) => { const k = 196 + (n(x * 0.002, y * 0.5) - 0.5) * 26 + (n(x * 0.01, y * 0.01) - 0.5) * 14; return [k, k, k - 4]; });
  g.drawImage(steel, 0, 0);
  g.strokeStyle = "#6B6862"; g.fillStyle = "#6B6862"; g.lineWidth = 3; g.font = "26px Mono"; g.textBaseline = "alphabetic";
  for (let i = 0; i <= 210; i++) { const long = i % 10 === 0, x = 70 + i * 9; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, long ? 70 : i % 5 === 0 ? 46 : 26); g.stroke(); if (long) g.fillText(String(i), x + 4, 98); }
  text(g, "MAIL KIT 2.0", 1700, 150, "54px Inter600", "#5E5B56");
  text(g, "SEE THE CASE →", 1500, 980, "76px Inter600", "#6B6862");
  g.globalCompositeOperation = "destination-out";                  // the cut-outs
  const hole = (x, y, w, h, r) => { rr(g, x, y, w, h, r); g.fill(); };
  hole(760, 250, 1150, 330, 40); hole(760, 640, 640, 46, 23); hole(820, 720, 560, 46, 23); hole(880, 800, 500, 46, 23); hole(940, 880, 440, 46, 23);
  hole(760, 990, 620, 100, 50); hole(760, 1120, 500, 150, 30); hole(1320, 1120, 590, 150, 30); hole(760, 60, 420, 46, 23); hole(1960, 100, 0, 0, 0);
  g.beginPath(); g.arc(1830, 160, 26, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = "source-over";
  g.strokeStyle = "rgba(70,66,60,0.55)"; g.lineWidth = 6; g.strokeRect(56, 0, W - 56, H);
  return out("stencil.png", c);
}

function ticket() {
  const W = 256, H = 754, front = cv(W, H), back = cv(W, H);
  for (const [c, g, side] of [front, back]) { g.fillStyle = "#F4F1EA"; g.fillRect(0, 0, W, H); }
  let [c, g] = front;
  // the stub on the left, the house's name set along the right edge (inside the perforation), and
  // between them the lines of the ticket, each short enough to clear both
  g.fillStyle = "#1E1E22"; g.save(); g.translate(214, 44); g.rotate(Math.PI / 2); text(g, "MACHOL SHALEM", 0, 0, "30px MonoBold", "#1E1E22", "left", "alphabetic"); g.restore();
  g.save(); g.translate(26, 46); g.rotate(Math.PI / 2); g.fillStyle = "#1E1E22"; g.fillRect(0, 0, 520, 20); g.restore();
  const mid = 121, small = "13px Mono", faint = "#8A867F";
  text(g, "ADMIT ONE", mid, 150, "28px MonoBold", "#1E1E22");
  text(g, "ONE NIGHT OF", mid, 190, small, "#55524D"); text(g, "NEW DANCE", mid, 210, small, "#55524D");
  text(g, "SHOW", mid, 246, small, faint); text(g, "WEEKDAY", mid, 266, small, faint);
  text(g, "STAGE 1     8 PM", mid, 296, small, faint); text(g, "ROW 7    SEAT 15", mid, 318, small, faint);
  text(g, "PRICE 90 NIS", mid, 350, small, faint);
  g.fillStyle = "#1E1E22"; for (let x = 52; x < 190; x += 5) if ((x * 7) % 3) g.fillRect(x, 390, 2 + (x % 2), 130);
  text(g, "GUEST *MATINEE", mid, 580, small, "#55524D");
  g.strokeStyle = "#B9B4AA"; g.setLineDash([6, 6]); g.strokeRect(14, 14, W - 28, H - 28); g.setLineDash([]);
  [c, g] = back;
  text(g, "MACHOL SHALEM", 128, 120, "22px MonoBold", "#8A867F"); text(g, "single entry", 128, 156, "18px Mono", "#8A867F");
  text(g, "Hold on to it until", 128, 600, "14px Mono", "#A8A39A"); text(g, "the curtain call.", 128, 622, "14px Mono", "#A8A39A");
  return Promise.all([out("ticket_front.png", front[0]), out("ticket_back.png", back[0])]);
}

function badge() {
  const W = 544, H = 800, [c, g] = cv(W, H);
  g.fillStyle = "#0E1630"; g.fillRect(0, 0, W, H);
  text(g, "digital", 54, 110, "46px Inter500", "#FF5A46", "left", "alphabetic"); text(g, "MBA", 54, 170, "62px Syne", "#FFFFFF", "left", "alphabetic");
  g.font = "22px Inter400"; g.fillStyle = "#D9DCE6";
  ["A one-page site for Mail.ru Group", "Made for phones first, in Webflow", "UX/UI design, 2021"].forEach((l, i) => g.fillText(l, 54, 236 + i * 34));
  g.fillStyle = "#F2785A"; rr(g, 54, 420, W - 108, 92, 46); g.fill();
  text(g, "OPEN THE CASE", W / 2 - 22, 468, "38px Inter600", "#FFFFFF"); g.strokeStyle = "#FFFFFF"; g.lineWidth = 5; g.lineCap = "round";
  g.beginPath(); g.moveTo(W / 2 + 116, 466); g.lineTo(W / 2 + 176, 466); g.moveTo(W / 2 + 156, 446); g.lineTo(W / 2 + 178, 466); g.lineTo(W / 2 + 156, 486); g.stroke();
  text(g, "Tap here to read how it was made", W / 2, 560, "19px Inter400", "#AEB3C4");
  const [b, bg] = cv(W, H); bg.fillStyle = "#F4F1EA"; bg.fillRect(0, 0, W, H);
  text(bg, "Digital MBA", 54, 120, "44px Syne", "#121212", "left", "alphabetic");
  bg.font = "22px Inter400"; bg.fillStyle = "#55524D"; ["A landing page for a business school programme,", "designed mobile first and built in Webflow."].forEach((l, i) => bg.fillText(l, 54, 170 + i * 32));
  bg.fillStyle = "#0E1630"; rr(bg, 54, 560, 160, 70, 35); bg.fill(); text(bg, "MAIL.RU", 134, 596, "22px Inter600", "#FFFFFF");
  text(bg, "UX/UI design · a case study", 54, 700, "19px Inter400", "#8A867F", "left");
  return Promise.all([out("badge_front.png", c), out("badge_back.png", b)]);
}

function card() {
  const W = 1024, H = 1754, [c, g] = cv(W, H);
  g.fillStyle = "#EFE8D8"; g.fillRect(0, 0, W, H); paperGrain(g, W, H, 7, 8);
  text(g, "Same place, new offer", W / 2, H - 110, "30px Mono", "#9A948A");
  return out("stencil_card.png", c);
}

function cork() {
  const n = noise(41), L = rgb("#C89B6A"), D = rgb("#6E4A2C");
  return out("cork.png", pixels(512, 384, (x, y) => { const s = fbm(n, x * 0.08, y * 0.08, 3), chip = n(x * 0.9, y * 0.9); return chip > 0.74 ? mix(L, D, 0.8) : mix(D, L, 0.35 + s * 0.65); }));
}

function pegboard() {
  const W = 1536, H = 1280, [c, g] = cv(W, H), pitch = W / 24;
  g.fillStyle = "#E6DECC"; g.fillRect(0, 0, W, H); paperGrain(g, W, H, 6, 9);
  for (let j = 0; j < 20; j++) for (let i = 0; i < 24; i++) {
    const x = pitch * (i + 0.5), y = pitch * (j + 0.5);
    const gr = g.createRadialGradient(x - 2, y - 2, 1, x, y, 13); gr.addColorStop(0, "#15110E"); gr.addColorStop(0.7, "#231D18"); gr.addColorStop(0.86, "#9C927F"); gr.addColorStop(1, "rgba(230,222,204,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill();
  }
  return out("pegboard.png", c);
}

function papers() {
  const S = 1024, [c, g] = cv(S, S);
  // the poster (the left half): a figure standing in a pool of green light, on black
  g.fillStyle = "#07090B"; g.fillRect(0, 0, 512, S);
  const glow = g.createRadialGradient(250, 540, 20, 250, 540, 330);
  glow.addColorStop(0, "rgba(70,190,160,0.55)"); glow.addColorStop(1, "rgba(70,190,160,0)");
  g.fillStyle = glow; g.fillRect(0, 180, 512, 760);
  try { g.filter = "blur(3px)"; } catch { /* crisp is fine too */ }
  const ink = (color, build) => { g.fillStyle = color; g.beginPath(); build(); g.fill(); };
  ink("#17635A", () => {                                       // the body, weight on the back leg, one hip pushed out
    g.moveTo(196, 410); g.bezierCurveTo(150, 470, 160, 560, 196, 610); g.bezierCurveTo(230, 660, 300, 680, 318, 640);
    g.bezierCurveTo(336, 600, 330, 500, 300, 420); g.bezierCurveTo(270, 380, 220, 380, 196, 410); g.closePath();
  });
  ink("#134F48", () => { g.moveTo(205, 630); g.bezierCurveTo(190, 700, 186, 760, 190, 840); g.lineTo(232, 840); g.bezierCurveTo(238, 760, 250, 700, 262, 650); g.closePath(); });   // the legs
  ink("#1B7568", () => { g.moveTo(280, 650); g.bezierCurveTo(292, 720, 316, 780, 330, 830); g.lineTo(368, 818); g.bezierCurveTo(350, 760, 330, 700, 318, 630); g.closePath(); });
  ink("#2A9483", () => { g.moveTo(200, 420); g.bezierCurveTo(176, 470, 170, 530, 184, 590); g.bezierCurveTo(200, 610, 226, 600, 222, 570); g.bezierCurveTo(214, 520, 222, 470, 240, 440); g.closePath(); });   // the near arm
  ink("#2A9483", () => { g.ellipse(262, 350, 46, 56, 0.12, 0, Math.PI * 2); });                                   // the head
  ink("#C23B4E", () => { g.ellipse(268, 300, 40, 24, 0.15, 0, Math.PI * 2); });                                   // the cap
  g.filter = "none";
  g.fillStyle = "#E9E3D5"; g.fillRect(32, 20, 44, 44); g.fillRect(436, 20, 44, 44);                              // the magnets' seats
  g.fillStyle = "#C94436";
  for (const x of [54, 458]) { g.beginPath(); g.arc(x, 42, 14, 0, Math.PI * 2); g.fill(); }
  // three instant photos in the right half, one to a cell (256 × 341): each pinned print shows a whole one
  const photo = (x, y, sky, ground, extra) => {
    const w = 256, h = 341;
    g.fillStyle = "#F3EFE6"; g.fillRect(x, y, w, h);
    g.save(); g.beginPath(); g.rect(x + 16, y + 16, w - 32, h - 86); g.clip();
    g.fillStyle = sky; g.fillRect(x, y, w, h);
    g.fillStyle = ground; g.fillRect(x, y + 150, w, h);
    extra(x, y); g.restore();
    g.fillStyle = "rgba(0,0,0,0.06)"; g.fillRect(x + w - 4, y, 4, h);                                             // a curl at the edge
  };
  photo(512, 0, "#BFD9E6", "#7FA8BC", (x, y) => {                                 // two figures standing in the sea
    g.fillStyle = "#E8E2D6"; g.fillRect(x + 52, y + 92, 38, 90); g.fillRect(x + 118, y + 104, 36, 78);
    g.fillStyle = "#2A2A2A"; for (const [cx, cy] of [[71, 82], [136, 94]]) { g.beginPath(); g.arc(x + cx, y + cy, 14, 0, 7); g.fill(); }
  });
  photo(768, 0, "#DCC9A8", "#A8895F", (x, y) => {                                  // an orange cat asleep on a warm floor
    g.fillStyle = "#E39A55"; g.beginPath(); g.ellipse(x + 128, y + 178, 78, 46, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(x + 66, y + 150, 36, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x + 40, y + 140); g.lineTo(x + 48, y + 104); g.lineTo(x + 66, y + 122); g.closePath();
    g.beginPath(); g.moveTo(x + 66, y + 120); g.lineTo(x + 86, y + 102); g.lineTo(x + 96, y + 124); g.closePath(); g.fill();
    g.fillStyle = "#7A4A22"; g.beginPath(); g.ellipse(x + 56, y + 158, 9, 3, 0.3, 0, 7); g.ellipse(x + 80, y + 150, 9, 3, -0.3, 0, 7); g.fill();
  });
  photo(512, 341, "#C9D6C2", "#8FA684", (x, y) => {                                // two figures in a field
    g.fillStyle = "#4A5548"; g.fillRect(x + 70, y + 86, 42, 100); g.fillRect(x + 136, y + 96, 40, 90);
    g.fillStyle = "#D8B9A0"; for (const [cx, cy] of [[91, 76], [156, 86]]) { g.beginPath(); g.arc(x + cx, y + cy, 15, 0, 7); g.fill(); }
  });
  return out("pegboard_papers.png", c);
}

function tag() {
  const [c, g] = cv(128, 384);
  g.fillStyle = "#F6F4EE"; rr(g, 8, 8, 112, 368, 26); g.fill();
  g.fillStyle = "#15110E"; g.beginPath(); g.arc(64, 40, 12, 0, Math.PI * 2); g.fill();
  g.save(); g.translate(84, 90); g.rotate(Math.PI / 2); text(g, "Home", 0, 0, "44px Inter600", "#1A1A1A", "left", "alphabetic"); g.restore();
  g.fillStyle = "#FC3F1D"; g.fillRect(74, 70, 20, 170);
  return out("key_tag.png", c);
}

function padButtons() {
  const S = 128, [c, g] = cv(S * 4, S);
  [["A", "#18A484"], ["B", "#D62834"], ["X", "#BFC0C5"], ["Y", "#BFC0C5"]].forEach(([l, col], i) => {
    g.fillStyle = col; g.fillRect(i * S, 0, S, S); g.fillStyle = l === "X" || l === "Y" ? "#FFFFFF" : "#FFFFFF"; text(g, l, i * S + 64, 66, "58px Inter600", "#FFFFFF");
  });
  return out("gamepad_buttons.png", c);
}

function shelfPrint() {
  const W = 712, H = 496, [c, g] = cv(W, H), n = noise(51);
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#F3D9C8"); gr.addColorStop(0.55, "#E9C3C9"); gr.addColorStop(0.7, "#C9A7B8");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.fillStyle = "#B58EA6"; g.beginPath(); g.moveTo(0, 330); g.quadraticCurveTo(180, 190, 400, 320); g.quadraticCurveTo(560, 240, W, 310); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  g.fillStyle = "#9C7F97"; g.beginPath(); g.moveTo(0, 400); g.quadraticCurveTo(240, 300, W, 390); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  g.fillStyle = "#D9B98E"; g.beginPath(); g.moveTo(0, 450); g.quadraticCurveTo(300, 380, W, 440); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  g.fillStyle = "#EFE3D2"; g.fillRect(470, 250, 120, 100);                                                 // a domed house
  g.beginPath(); g.arc(530, 250, 62, Math.PI, 0); g.fill(); g.fillStyle = "#B98A7A"; g.beginPath(); g.arc(530, 250, 62, Math.PI, 0); g.lineTo(592, 236); g.lineTo(468, 236); g.fill();
  for (const [x, y, r, col] of [[160, 300, 34, "#6B7F6A"], [220, 322, 26, "#7F947A"], [640, 330, 30, "#6B7F6A"], [90, 330, 24, "#8FA48A"]]) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = "#7A5A44"; g.fillRect(x - 3, y + r - 4, 6, 30); }
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const k = (n((i / 4) % W * 0.9, (i / 4 / W) | 0) - 0.5) * 16; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  g.putImageData(img, 0, 0);
  return out("shelf_print.png", c);
}

const BOOKS = [
  ["#A33B2E", "DESIGN", 0.030, 0.225], ["#1F2A44", "INTERFACE", 0.040, 0.238], ["#1C1C1C", "TYPOGRAPHY", 0.024, 0.205], ["#E6DCC3", "GRID SYSTEMS", 0.034, 0.220],
  ["#5B6236", "MOTION", 0.020, 0.190], ["#6B1F2A", "COLOR", 0.028, 0.212], ["#2E6B6B", "UX RESEARCH", 0.038, 0.230], ["#C9A24A", "LAYOUT", 0.022, 0.196],
  ["#F1EEE6", "ACCESSIBILITY", 0.026, 0.182], ["#3A3F6B", "PSYCHOLOGY", 0.032, 0.215], ["#8A5A3A", "CINEMA", 0.018, 0.200], ["#D9D2C0", "WEB DESIGN", 0.044, 0.168],
];
function books() {
  const W = 2048, H = 512, [c, g] = cv(W, H), layout = [], maxH = 0.245;
  let x = -0.20, u = 0;
  BOOKS.forEach(([col, title, w, h], i) => {
    const uw = w / 0.32, d = 0.135 + (i % 3) * 0.012, lean = i === BOOKS.length - 1 ? -11 : 0;
    layout.push({ x: x + w / 2, w, h, d, lean, u0: u / 0.32, u1: (u + w) / 0.32, title });
    const x0 = u / 0.32 * W, x1 = (u + w) / 0.32 * W;
    g.fillStyle = col; g.fillRect(x0, 0, x1 - x0, H);
    const dark = ["#E6DCC3", "#F1EEE6", "#D9D2C0", "#C9A24A"].includes(col);
    g.fillStyle = dark ? "#1E1E22" : "#EDE6D2";
    if (i % 3 === 0) { g.fillRect(x0, H * 0.06, x1 - x0, 6); g.fillRect(x0, H * 0.9, x1 - x0, 6); }
    g.save(); g.translate((x0 + x1) / 2 + 8, H * (1 - h / maxH) + 34); g.rotate(Math.PI / 2);
    text(g, title, 0, 0, "30px Inter600", dark ? "#1E1E22" : "#EDE6D2", "left", "middle"); g.restore();
    g.fillStyle = dark ? "rgba(30,30,34,0.5)" : "rgba(237,230,210,0.5)"; g.fillRect(x0 + (x1 - x0) * 0.25, H - 60, (x1 - x0) * 0.5, 10);
    g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(x1 - 4, 0, 4, H); g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(x0, 0, 3, H);
    x += w + 0.002; u += w + 0.002;
  });
  return Promise.all([out("book_spines.png", c), json("books_layout.json", layout)]);
}

function mug() {
  const n = noise(61), A = rgb("#C7963F"), B = rgb("#8E6226");
  const c = pixels(512, 256, (x, y) => { const ring = 0.5 + 0.5 * Math.sin(y * 0.19 + fbm(n, x * 0.02, y * 0.05, 3) * 5); return mix(A, B, ring * 0.35 + fbm(n, x * 0.3, y * 0.3, 2) * 0.25); });
  return out("mug_glaze.png", c);
}
function grille() {
  return out("mic_grille.png", pixels(1024, 512, (x, y) => {
    const d = Math.hypot((x % 16) - 8, (y % 14) - 7);
    return d < 4.2 ? [26, 26, 28] : [92 + (y % 14) * 2, 90 + (y % 14) * 2, 94 + (y % 14) * 2];
  }));
}

function cameraDisplay() {
  const W = 1024, H = 700, [c, g] = cv(W, H);
  g.fillStyle = "#0A0A0C"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#1E1E22"; g.fillRect(0, 84, W, H - 168);
  for (let i = 0; i < 14; i++) { g.fillStyle = "#3A3A40"; g.fillRect(80 + (i % 7) * 124, 130 + Math.floor(i / 7) * 150, 96, 110); }
  g.fillStyle = "#E6E6E6"; g.font = "30px Mono"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("SCENE 01 · TAKE 01", 40, 42);
  g.textAlign = "right"; g.fillText("00:00:12", W - 40, 42);
  g.fillStyle = "#E1281E"; g.beginPath(); g.arc(W - 270, 42, 12, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#F0F0F0"; g.beginPath(); g.moveTo(40, H - 58); g.lineTo(40, H - 26); g.lineTo(66, H - 42); g.fill();
  g.fillStyle = "#5A5A5A"; g.fillRect(96, H - 45, W - 136, 6); g.fillRect(96, H - 45, (W - 136) * 0.16, 6);
  return out("camera_display.png", c);
}

// -------------------------------------------------------------------- city ---
function city() {
  const W = 2048, H = 1536, [c, g] = cv(W, H), r = rnd(77);
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#070B1A"); sky.addColorStop(0.45, "#101C3A"); sky.addColorStop(0.72, "#263258"); sky.addColorStop(1, "#151A2C");
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(255,255,255,0.55)"; for (let i = 0; i < 90; i++) g.fillRect(r() * W, r() * H * 0.35, 2, 2);
  const layers = [[0.42, "#0C1226", 0.09, 0.5], [0.50, "#101A34", 0.13, 0.75], [0.56, "#16213F", 0.19, 1.0]];  // [base line, colour, window chance, size]
  layers.forEach(([base, col, chance, size], li) => {
    let x = -40;
    while (x < W) {
      const w = (40 + r() * 150) * (0.7 + size * 0.5), h = (H * (0.12 + r() * 0.36)) * (0.6 + size * 0.5), top = H * base - h;
      g.fillStyle = col; g.fillRect(x, top, w, H - top);
      if (r() < 0.3) { g.fillRect(x + w * 0.4, top - 26 - r() * 50, 5, 80); if (r() < 0.6) { g.fillStyle = "#E23A2E"; g.fillRect(x + w * 0.4 - 1, top - 28 - r() * 50, 7, 5); g.fillStyle = col; } }
      for (let wy = top + 14; wy < H - 60; wy += 16 + li * 5) for (let wx = x + 8; wx < x + w - 10; wx += 15 + li * 4) {
        const q = r(); if (q < chance * 0.55) { g.fillStyle = q < 0.04 ? "#F6C27A" : q < 0.06 ? "#FF7A59" : (q < chance * 0.25 ? "#CFE0FF" : "#8FA6D6"); g.fillRect(wx, wy, 4 + li * 2, 6 + li * 2); }
      }
      x += w + 4 + r() * 12;
    }
  });
  for (let i = 0; i < 70; i++) {                 // lights of the street below, out of focus
    const x = r() * W, y = H * (0.86 + r() * 0.14), rad = 10 + r() * 26, warm = r() < 0.6;
    try { g.filter = "blur(7px)"; } catch { /* crisp is fine */ }
    const bo = g.createRadialGradient(x, y, 0, x, y, rad); bo.addColorStop(0, warm ? "rgba(255,196,120,0.75)" : "rgba(190,214,255,0.6)"); bo.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = bo; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); g.filter = "none";
  }
  return out("city_night.png", c);
}

// ------------------------------------------------------------ sketchbook ---
function shot(g, x, y, w, h, accent, kind) {       // a taped-on screen of the flow, drawn as a wireframe
  g.save(); g.shadowColor = "rgba(60,45,20,0.28)"; g.shadowBlur = 18; g.shadowOffsetY = 8; g.fillStyle = "#FBFAF7"; rr(g, x, y, w, h, 14); g.fill(); g.restore();
  g.strokeStyle = "#D8D2C6"; g.lineWidth = 2; rr(g, x, y, w, h, 14); g.stroke();
  g.fillStyle = accent; rr(g, x + w * 0.30, y + h * 0.03, w * 0.40, 10, 5); g.fill();   // a colour plate at the top
  g.fillStyle = "#1E1E22"; rr(g, x + w * 0.18, y + h * 0.08, w * 0.46, 12, 6); g.fill();   // the title
  const pale = css(mix(rgb(accent), [255, 255, 255], 0.72));
  if (kind === "phone") {                              // a phone screen: a big picture, a headline, a button
    const gr = g.createLinearGradient(x, y + h * 0.16, x + w, y + h * 0.62); gr.addColorStop(0, accent); gr.addColorStop(1, pale);
    g.fillStyle = gr; rr(g, x + 18, y + h * 0.16, w - 36, h * 0.42, 10); g.fill();
    g.fillStyle = "rgba(255,255,255,0.85)"; g.beginPath(); g.arc(x + w * 0.5, y + h * 0.37, w * 0.13, 0, 7); g.fill();
    g.fillStyle = "#1E1E22"; rr(g, x + 18, y + h * 0.63, w * 0.78, 18, 9); g.fill(); rr(g, x + 18, y + h * 0.63 + 28, w * 0.58, 18, 9); g.fill();
    g.fillStyle = accent; rr(g, x + 18, y + h - 76, w - 36, 46, 23); g.fill();
    g.fillStyle = "#C9C3B8"; rr(g, x + 18, y + h - 118, w * 0.7, 9, 4); g.fill();
  } else {                                             // a web page: a hero picture beside a headline, three cards, a button
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, accent); gr.addColorStop(1, pale);
    g.fillStyle = gr; rr(g, x + 18, y + h * 0.15, w * 0.46, h - 0.15 * h - 60, 10); g.fill();
    g.fillStyle = "rgba(255,255,255,0.85)"; g.beginPath(); g.arc(x + w * 0.41, y + h * 0.33, w * 0.07, 0, 7); g.fill();
    g.fillStyle = "#1E1E22"; rr(g, x + w * 0.55, y + h * 0.17, w * 0.41, 22, 11); g.fill(); rr(g, x + w * 0.55, y + h * 0.17 + 32, w * 0.33, 22, 11); g.fill();
    g.fillStyle = "#C9C3B8"; for (let i = 0; i < 3; i++) rr(g, x + w * 0.55, y + h * 0.36 + i * 24, w * (0.40 - i * 0.07), 10, 5), g.fill();
    g.fillStyle = "#1E1E22"; rr(g, x + w * 0.55, y + h - 132, w * 0.28, 34, 17); g.fill();
    g.fillStyle = accent; rr(g, x + w * 0.55, y + h - 88, w * 0.28, 34, 17); g.fill();
  }
  g.save(); g.translate(x + w / 2, y + 4); g.rotate(-0.04); g.fillStyle = "rgba(232,214,150,0.72)"; g.fillRect(-70, -14, 140, 30); g.restore();   // tape
}
const SPREADS = [
  [["2. Cash back", "#3B6FE0", "wide"], ["3. For the family", "#F06AA7", "phone"], ["4. Plus Kids", "#7B61FF", "wide"], ["5. Promo code", "#FF8A3D", "phone"]],
  [["6. More with Plus", "#18A484", "wide"], ["7. Music", "#7B61FF", "phone"], ["8. Films and series", "#E2503D", "wide"], ["9. Delivery", "#FFB02E", "phone"]],
  [["1. Welcome", "#3B6FE0", "phone"], ["1a. Sign in with a code", "#7B61FF", "wide"], ["1b. Phone number", "#18A484", "phone"], ["1c. What you get", "#F06AA7", "wide"]],
];
const NOTES = ["points with the loyalty card", "add up to 5 close ones", "a calmer blue for kids", "enter a code, activate", "one subscription, many services", "the first month is a gift",
  "titles that read at a glance", "an address and a time", "one screen, one question", "less typing, more taps", "the country code first", "three tiles, clear prices"];
function sketches() {
  return Promise.all(SPREADS.map((items, s) => {
    const W = 3200, H = 2048, [c, g] = cv(W, H);             // a page 1600 x 2048: the proportion of the real page (0.172 x 0.222 m)
    g.fillStyle = "#F1EBDD"; g.fillRect(0, 0, W, H); paperGrain(g, W, H, 9, 12 + s);
    g.strokeStyle = "rgba(120,100,70,0.18)"; g.lineWidth = 6; g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();      // the gutter
    items.forEach(([title, accent, kind], i) => {
      const col = i % 2, row = i >> 1, x = col * W / 2, y = row * H / 2;
      g.fillStyle = "#2A2118"; g.save(); g.translate(x + 120, y + 120); g.rotate((i % 3 - 1) * 0.012);
      text(g, title, 0, 0, hand(74), "#2A2118", "left", "alphabetic");
      g.restore();
      const pw = kind === "phone" ? 560 : 900, ph = kind === "phone" ? 660 : 560;
      shot(g, x + (W / 2 - pw) / 2 + 30, y + 200, pw, ph, accent, kind);
      text(g, NOTES[s * 4 + i], x + W / 4 + 30, y + 190 + ph + 86, hand(40), "#4A3F33");
    });
    return out(`sketch_spread_${s + 1}.png`, c);
  }));
}

// a tileable normal map of short fur: fine streaks, each pixel's slope turned into a normal
function furNormal() {
  const S = 512, n = noise(91), h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {          // noise stretched along y (the way the fur lies), wrapped
    const sx = x / S * 48, sy = y / S * 9, tilt = n(x / S * 6, y / S * 6) * 0.6;
    h[y * S + x] = fbm(n, sx + tilt, sy, 3) * 0.7 + n(((x * 3) % S) / S * 64, ((y * 9) % S) / S * 10) * 0.3;
  }
  return out("fur_normal.png", pixels(S, S, (x, y) => {
    const at = (dx, dy) => h[((y + dy + S) % S) * S + ((x + dx + S) % S)];
    const nx = (at(-1, 0) - at(1, 0)) * 5.0, ny = (at(0, -1) - at(0, 1)) * 5.0, nz = 1.0, len = Math.hypot(nx, ny, nz);
    return [(nx / len * 0.5 + 0.5) * 255, (ny / len * 0.5 + 0.5) * 255, (nz / len * 0.5 + 0.5) * 255];
  }));
}

function placeholders() {           // replaced by blender/stills.py when it has rendered
  const wall = cv(1920, 1080), wg = wall[1], gr = wg.createLinearGradient(0, 0, 0, 1080);
  gr.addColorStop(0, "#6E7580"); gr.addColorStop(0.6, "#A9AE9A"); gr.addColorStop(0.62, "#3E6B3A"); gr.addColorStop(1, "#254A2A");
  wg.fillStyle = gr; wg.fillRect(0, 0, 1920, 1080);
  const pad = cv(1171, 1783), pg = pad[1], pg2 = pg.createLinearGradient(0, 0, 1171, 1783); pg2.addColorStop(0, "#1B2B4A"); pg2.addColorStop(1, "#0C1020");
  pg.fillStyle = pg2; pg.fillRect(0, 0, 1171, 1783);
  const lcd = cv(256, 64), lg = lcd[1]; lg.fillStyle = "#2E1604"; lg.fillRect(0, 0, 256, 64); text(lg, "HELLO, I'M RAPH", 128, 34, "24px MonoBold", "#FFB02E");
  return Promise.all([out("monitor_wallpaper.png", wall[0]), out("ipad_still.png", pad[0]), out("kb_lcd.png", lcd[0])]);
}

// --------------------------------------------------------------------- run ---
const JOBS = {
  desk_wood: () => out("desk_wood.png", wood(2048, 1024, "#DBB992", "#5E3B22", 21, 1)),
  shelf_walnut: () => out("shelf_walnut.png", wood(1024, 256, "#6B4529", "#2E1B10", 9, 2)),
  kb_keys: keyboard, kb_icons: kbIcons, laptop_keys: laptopKeys, cutting_mat: cuttingMat,
  phone_screen: phoneScreen, laptop_screen: laptopScreen, timer_face: timerFace, calendar_sheet: calendarSheet, sticky_note: sticky,
  stencil, ticket, badge, stencil_card: card, cork, pegboard, pegboard_papers: papers, key_tag: tag, gamepad_buttons: padButtons,
  shelf_print: shelfPrint, book_spines: books, mug_glaze: mug, mic_grille: grille, camera_display: cameraDisplay, city_night: city,
  sketches, fur_normal: furNormal, placeholders,
};
const jobs = Object.entries(JOBS).filter(([name]) => only(name));
const t0 = Date.now();
for (const [, run] of jobs) await run();
console.log(`textures: ${jobs.length} jobs in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

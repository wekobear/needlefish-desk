// The small displays, each redrawn live on a canvas that takes the place of its baked picture (the
// camera's only while it plays, the tablet's from its first frame).
//   timer     a working 25-minute timer on a dot-matrix screen (blender/bake.py left a still of one)
//   calendar  the week planner pinned to the cork board: the coming seven days and a button that opens booking
//   phone     dark at rest; it wakes, unlocked, as the camera arrives
//   tablet    plays the short 3D loops one after another, like stories; in the close-up its caption has controls
//   camera    its swung-out screen plays a reel back, with a playback interface drawn over it
import * as THREE from "three";
import { el } from "./controls.js";

const load = (url) => new Promise((done) => { const pic = new Image(); pic.onload = () => done(pic); pic.onerror = () => done(null); pic.src = url; });

/** a canvas to stand in for one of a mesh's pictures. `slot` names the material property it fills,
 *  from the first `mount()` on: the baked picture stays on show until then */
function livePicture(mesh, width, height, slot = "emissiveMap", sharpness = 1) {
  const sheet = document.createElement("canvas");
  sheet.width = width; sheet.height = height;
  const pen = sheet.getContext("2d");
  const texture = new THREE.CanvasTexture(sheet);
  texture.flipY = false;                    // a picture made for glTF has its first row at the top
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = sharpness;
  const mount = () => { mesh.material[slot] = texture; mesh.material.needsUpdate = true; };
  return { sheet, pen, texture, mount };
}

const TYPE = "Consolas, 'Space Mono', 'Courier New', monospace";

// ------------------------------------------------------------------ timer ---
const FOCUS = 25 * 60;                      // s: one session
const LIT = "rgb(246,246,240)", PICT_ON = "rgb(92,92,96)", PICT_OFF = "rgb(34,34,36)";
const SIGNAL = "rgb(255,118,18)", RAIL = "rgb(48,48,50)";
// the dot-matrix characters, a row a number: the left-hand dot is the highest bit
const DIGIT = {
  0: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], 1: [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  2: [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f], 3: [0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e],
  4: [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02], 5: [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  6: [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e], 7: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  8: [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e], 9: [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ":": [0, 0, 1, 0, 1, 0, 0],
};
const BELL = [0x3f, 0x21, 0x2d, 0x21, 0x2d, 0x21, 0x3f];

/** the timer: a click starts or pauses it, a long press sets it back; it goes on counting when the camera leaves */
export function setupTimer({ THREE, model }) {
  const mesh = model.getObjectByName("desk_timer_screen");
  if (!mesh) return null;
  const W = 1024, H = 616, RES = 2;         // the baked layout's units, drawn at twice the resolution
  const { pen, texture, mount } = livePicture(mesh, W * RES, H * RES);
  pen.scale(RES, RES);
  let left = FOCUS, deadline = 0, going = false, shown = "";
  /** the dots of one character block with its top left at (x, y); says how wide the block is */
  const stamp = (x, y, rows, pitch, radius, on, off) => {
    const columns = rows.reduce((all, row) => all | row, 0).toString(2).length, span = columns * pitch;
    rows.forEach((row, r) => {
      for (let c = 0; c < columns; c++) {
        const ink = (row & (1 << (columns - 1 - c))) ? on : off;
        if (!ink) continue;
        pen.fillStyle = ink;
        pen.beginPath();
        pen.arc(x + c * pitch + pitch / 2, y + r * pitch + pitch / 2, radius, 0, Math.PI * 2);
        pen.fill();
      }
    });
    return span;
  };
  function paint(lamp) {
    const minutes = String(Math.floor(left / 60)).padStart(2, "0"), seconds = String(Math.floor(left % 60)).padStart(2, "0");
    const caption = left <= 0 ? "Break time" : going ? "Deep work" : left < FOCUS ? "On hold" : "Deep work";
    const signature = [minutes, seconds, caption, lamp].join("|");
    if (signature === shown) return;        // redrawn only when something on the screen has changed
    shown = signature;
    pen.fillStyle = "#000"; pen.fillRect(0, 0, W, H);
    let x = 92;
    for (const ch of `${minutes}:${seconds}`) x += stamp(x, 108, DIGIT[ch], 22, 8.8, LIT, null) + 22 * 1.6;
    stamp(792, 124, BELL, 16, 4.5, PICT_ON, PICT_OFF);
    pen.fillStyle = LIT;
    pen.font = "300 50px 'Segoe UI', system-ui, sans-serif";
    pen.textBaseline = "middle";
    pen.fillText(caption, 96, 392);
    const from = 98, to = 540, at = 468, share = 1 - left / FOCUS;
    const rail = (length) => { pen.beginPath(); pen.roundRect(from, at - 4, length, 8, 4); pen.fill(); };
    pen.fillStyle = RAIL; rail(to - from);
    if (share > 0) { pen.fillStyle = LIT; rail(Math.max(8, (to - from) * share)); }
    if (lamp) { pen.fillStyle = SIGNAL; pen.beginPath(); pen.arc(812, at, 24, 0, Math.PI * 2); pen.fill(); }
    texture.needsUpdate = true;
  }
  paint(true);
  mount();
  return {
    toggle() {
      if (left <= 0) left = FOCUS;          // a session that is over starts again from the top
      going = !going;
      if (going) deadline = performance.now() + left * 1000;
    },
    /** back to 25:00, stopped */
    reset() { going = false; left = FOCUS; },
    get running() { return going; },
    update() {
      if (going) { left = Math.max(0, (deadline - performance.now()) / 1000); if (left <= 0) going = false; }
      // the orange dot: blinking while counting, steady when stopped, flashing fast when the session is over
      const t = performance.now() / 1000;
      paint(left <= 0 ? Math.floor(t * 3) % 2 === 0 : going ? Math.floor(t) % 2 === 0 : true);
    },
  };
}

// ---------------------------------------------------------------- calendar ---
const PAGE = { w: 1000, h: 1300, left: 90, right: 40, top: 260, foot: 1130, from: 9, till: 19 };   // the sheet's layout
const INK = { sheet: "#f6f3ec", text: "#1e1e22", soft: "#6e6a62", rule: "#cdc8be", today: "#f27828", slot: "#1f4fff" };
const SLOT = { left: PAGE.left, right: PAGE.w - PAGE.right, top: PAGE.foot + 50, bottom: PAGE.foot + 140 };

/** the coming seven days as [{ key, label: "THU 10" }], starting today */
function weekFrom(today = new Date()) {
  const list = [];
  for (let t = today.getTime(); list.length < 7; t += 12 * 3600e3) {      // half a day at a time: right across the clock changes too
    const day = new Date(t);
    const label = day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }).toUpperCase();
    if (!list.some((known) => known.label === label)) list.push({ key: day.toDateString(), label });
  }
  return list;
}

/** the planner on the cork board, drawn from the real date: today in orange, and a button that opens the booking sheet */
export function setupCalendar({ THREE, root, renderer }) {
  const mesh = root.getObjectByName("wall_corkboard_sheet");
  if (!mesh) { console.warn("[calendar] no sheet on the cork board: the planner stays as it was printed"); return null; }
  const { pen, texture, mount } = livePicture(mesh, PAGE.w, PAGE.h, "map", renderer.capabilities.getMaxAnisotropy());
  const zone = new Intl.DateTimeFormat("en-GB", { timeZoneName: "shortOffset" }).formatToParts(new Date()).find((part) => part.type === "timeZoneName")?.value ?? "";
  function paint(days) {
    const right = PAGE.w - PAGE.right, across = (right - PAGE.left) / 7, span = PAGE.till - PAGE.from;
    const level = (hour) => PAGE.top + (hour - PAGE.from) / span * (PAGE.foot - PAGE.top);
    pen.fillStyle = INK.sheet; pen.fillRect(0, 0, PAGE.w, PAGE.h);
    pen.fillStyle = INK.text; pen.font = `bold 64px ${TYPE}`; pen.textBaseline = "alphabetic"; pen.textAlign = "left";
    pen.fillText("THIS WEEK", PAGE.left, 120);
    pen.fillStyle = INK.soft; pen.font = `400 30px ${TYPE}`;
    pen.fillText(`coming 7 days · ${zone}`, PAGE.left, 170);
    pen.strokeStyle = INK.rule; pen.lineWidth = 2;
    for (let hour = PAGE.from; hour <= PAGE.till; hour++) {   // an hour a line, numbered in the left margin
      pen.beginPath(); pen.moveTo(PAGE.left, level(hour)); pen.lineTo(right, level(hour)); pen.stroke();
      pen.fillStyle = INK.soft; pen.font = `400 26px ${TYPE}`;
      pen.fillText(String(hour).padStart(2, "0"), 20, level(hour) + 9);
    }
    for (let i = 0; i <= 7; i++) { pen.beginPath(); pen.moveTo(PAGE.left + i * across, PAGE.top); pen.lineTo(PAGE.left + i * across, PAGE.foot); pen.stroke(); }
    days.forEach((d, i) => { pen.fillStyle = i === 0 ? INK.today : INK.text; pen.font = `bold 26px ${TYPE}`; pen.fillText(d.label, PAGE.left + i * across + 8, PAGE.top - 24); });
    pen.fillStyle = INK.slot; pen.beginPath(); pen.roundRect(SLOT.left, SLOT.top, SLOT.right - SLOT.left, SLOT.bottom - SLOT.top, 45); pen.fill();
    pen.fillStyle = "#fff"; pen.font = `bold 44px ${TYPE}`; pen.textAlign = "center";
    pen.fillText("BOOK A SLOT  →", (SLOT.left + SLOT.right) / 2, SLOT.top + 60);
    pen.textAlign = "left";
    texture.needsUpdate = true;
  }
  paint(weekFrom());
  mount();
  return {
    /** does a hit on the sheet land on its button? */
    isBookButton(hit) {
      const onSheet = hit?.object === mesh || (mesh.children ?? []).includes(hit?.object);
      if (!onSheet || !hit.uv) return false;
      const x = hit.uv.x * PAGE.w, y = hit.uv.y * PAGE.h;         // glTF UVs: (0, 0) is the top left of the picture
      return x >= SLOT.left && x <= SLOT.right && y >= SLOT.top && y <= SLOT.bottom;
    },
  };
}

// ------------------------------------------------------------------- phone ---
/** the phone: dark at rest; it wakes, unlocked, as the camera arrives (0.4 s on, quicker off) */
export function setupPhone({ THREE, root, anisotropy = 1 }) {
  const mesh = root.getObjectByName("desk_phone_screen");
  if (!mesh) return { wake() {}, update() {} };
  const W = 1170, H = 2532;
  const { pen, texture, mount } = livePicture(mesh, W, H, "emissiveMap", anisotropy);
  const full = Math.max(mesh.material.emissiveIntensity, 1.2);
  mesh.material.emissiveIntensity = 0;
  const FADE = { on: 2.5, off: 4 };        // how fast the screen comes up, and goes down
  let level = 0, goal = 0, paper = null, minute = "";
  load("models/phone/screen.webp").then((img) => { paper = img; minute = ""; });
  function paint() {
    pen.fillStyle = "#0a0714"; pen.fillRect(0, 0, W, H);
    if (paper) pen.drawImage(paper, 0, 0, W, H);
    const now = new Date();                 // the lock screen's own clock
    const [hour, past] = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, "0"));
    pen.fillStyle = "rgba(255,255,255,0.92)"; pen.textAlign = "center";
    pen.font = "500 54px Inter, system-ui, sans-serif";
    pen.fillText(now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }), W / 2, 285);
    pen.font = "300 200px Inter, system-ui, sans-serif";
    pen.fillText(`${hour}:${past}`, W / 2, 500);
    pen.fillStyle = "rgba(255,255,255,0.3)"; pen.beginPath(); pen.roundRect(W / 2 - 140, H - 44, 280, 10, 5); pen.fill();
    minute = past;
    texture.needsUpdate = true;
  }
  paint();
  mount();
  return {
    wake(on) { goal = on ? 1 : 0; },
    update(dt) {
      if (!Number.isFinite(level)) level = 0;
      const now = new Date();
      if (paper && String(now.getMinutes()) !== minute) paint();
      if (level === goal) return;
      level = THREE.MathUtils.clamp(level + dt * (goal > level ? FADE.on : -FADE.off), 0, 1);
      mesh.material.emissiveIntensity = full * level * level;
    },
  };
}

// ------------------------------------------------------------------ tablet ---
const STORY = { w: 600, h: 914, top: 26, thick: 4, gap: 6, inset: 22 };   // the tablet's picture and its progress bars
/**
 * The tablet plays the short loops one after another, muted; in its close-up the caption gets
 * the controls (previous / next / sound) and a tap on the tablet skips to the next one. A loop
 * that cannot be played is shown as its still, moving slowly.
 */
export function setupTablet({ THREE, root, videos, onChange, anisotropy = 1 }) {
  const mesh = root.getObjectByName("desk_ipad_screen");
  const strip = el("div", "reel-controls");
  const earlier = el("button", "", "‹"), next = el("button", "", "›"), sound = el("button", "", "Sound on");
  for (const b of [earlier, next, sound]) b.type = "button";
  earlier.setAttribute("aria-label", "Earlier loop");
  next.setAttribute("aria-label", "Next loop");
  strip.append(earlier, next, sound);
  if (!mesh || !videos.length) {
    const idle = { controls: strip, index: 0, video: videos[0] };   // nothing to play: the calls are still answered
    for (const name of ["start", "update", "next", "prev"]) idle[name] = () => {};
    return idle;
  }
  const { pen, texture, mount } = livePicture(mesh, STORY.w, STORY.h, "emissiveMap", anisotropy);
  mesh.material.toneMapped = false;         // shown as it is, like the laptop's screen: a loop keeps its own colours
  const film = document.createElement("video");
  film.muted = true; film.playsInline = true; film.preload = "auto";
  film.setAttribute("playsinline", "");
  let index = 0, heard = false, started = false, poster = null, posterAt = 0;
  film.addEventListener("playing", () => { poster = null; });
  film.addEventListener("error", () => {                     // this one cannot be played: its still picture, with a slow push
    poster = null;
    load(videos[index].src.replace(/\.mp4$/, ".webp")).then((img) => { poster = img; posterAt = performance.now(); });
  });
  film.addEventListener("ended", () => play(index + 1));     // as stories do: the next one follows by itself
  function play(k) {
    index = ((k % videos.length) + videos.length) % videos.length;   // either way round the ring
    poster = null;
    film.src = videos[index].src;
    film.muted = !heard;
    film.play().catch(() => {});
    onChange?.(index);
  }
  const hear = (on) => {
    heard = on;
    film.muted = !on;
    sound.textContent = on ? "Sound off" : "Sound on";
    if (on && film.paused) film.play().catch(() => {});
  };
  earlier.onclick = () => play(index - 1);
  next.onclick = () => play(index + 1);
  sound.onclick = () => hear(!heard);
  function paint() {
    const { w, h } = STORY;
    pen.fillStyle = "#000"; pen.fillRect(0, 0, w, h);
    const now = performance.now();
    let played = 0;
    if (poster) {                           // the whole still, fitted to the height, with a slow push
      const k = Math.min(1, (now - posterAt) / 9000), s = 1.04 - 0.04 * k;
      const w = h * poster.width / poster.height * s, tall = h * s;
      pen.drawImage(poster, (STORY.w - w) / 2, (h - tall) / 2, w, tall);
      played = k;
    } else if (film.videoWidth) {
      const w = h * film.videoWidth / film.videoHeight;
      pen.drawImage(film, (STORY.w - w) / 2, 0, w, h);
      if (film.duration) played = film.currentTime / film.duration;
    }
    const n = videos.length, each = (STORY.w - 2 * STORY.inset - STORY.gap * (n - 1)) / n;
    for (let k = 0; k < n; k++) {           // one bar a loop: those behind are full, the present one fills
      const x = STORY.inset + k * (each + STORY.gap), f = k < index ? 1 : k === index ? played : 0;
      pen.fillStyle = "rgba(255, 255, 255, 0.35)"; pen.fillRect(x, STORY.top, each, STORY.thick);
      if (f > 0) { pen.fillStyle = "#fafafa"; pen.fillRect(x, STORY.top, each * f, STORY.thick); }
    }
    mount();                                // the baked still gives way to the first frame there is to show
    texture.needsUpdate = true;
  }
  return {
    /** the scene is up: the first loop starts, muted */
    start() { if (!started) { started = true; play(0); } },
    /** every frame; `focused` while the camera is at the tablet: leaving it silences the loop */
    update(focused) {
      if (!focused && heard) hear(false);
      if (started && (poster || (!film.paused && film.readyState >= 2))) paint();
    },
    next() { play(index + 1); },
    prev() { play(index - 1); },
    controls: strip,
    get index() { return index; },
    get video() { return videos[index]; },
  };
}

// ------------------------------------------------------------------- camera ---
const VIEW = { w: 1024, h: 720, band: 84, fps: 24, slate: "SCENE 01 · TAKE 01" };   // the baked frame's layout
const PAGE_LONG = 2400, PAGE_SPEED = 90;    // px: how long the page on the reel is, and how far it climbs a second

/** 83.4 s at 24 frames a second is 00:01:23:09 */
function timecode(seconds, fps) {
  return [0, Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60, Math.floor((seconds % 1) * fps)]
    .map((n) => String(n).padStart(2, "0")).join(":");
}

/** the camera's swung-out screen: a reel of a website being scrolled, under a playback interface with a
 *  live timecode and a blinking REC dot. It plays only while the screen is out in the close-up;
 *  otherwise the baked frame is back. */
export function setupCameraDisplay({ THREE, root }) {
  const mesh = root.getObjectByName("desk_camera_display");
  if (!mesh) return { update() {} };
  const folded = mesh.material.emissiveMap;                  // the frame the screen shows while it is folded away
  const { pen, texture, mount } = livePicture(mesh, VIEW.w, VIEW.h, "emissiveMap");
  const blocks = Array.from({ length: 40 }, (_, i) => ({
    shade: [40, 52, 70, 30, 60][i % 5],
    tall: 70 + (i * 37) % 120,
    wide: 0.3 + ((i * 53) % 60) / 100,
    mark: i % 7 === 0,
  }));
  let on = false, since = 0;
  function paint(now) {
    const { w, h, band } = VIEW, inner = h - 2 * band, risen = ((now - since) / 1000 * PAGE_SPEED) % PAGE_LONG;
    pen.fillStyle = "#000"; pen.fillRect(0, 0, w, h);
    pen.fillStyle = "#1e1e22"; pen.fillRect(0, band, w, inner);
    pen.save();
    pen.beginPath(); pen.rect(0, band, w, inner); pen.clip();   // the page climbs under a window that stays put
    let y = h - risen;
    for (const b of blocks) {
      pen.fillStyle = b.mark ? "#e2703a" : `rgb(${b.shade},${b.shade + 8},${b.shade + 20})`;
      const bw = (w - 160) * b.wide;
      pen.beginPath(); pen.roundRect(80 + (w - 160 - bw) / 2, y, bw, b.tall, 10); pen.fill();
      y += b.tall + 24;
    }
    pen.restore();
    const stamp = (now - since) / 1000;
    pen.fillStyle = "#e6e6e6"; pen.font = `400 30px ${TYPE}`; pen.textBaseline = "middle";
    pen.textAlign = "left"; pen.fillText(VIEW.slate, 40, 42);
    pen.textAlign = "right"; pen.fillText(timecode(stamp, VIEW.fps), w - 40, 42);
    if (Math.floor(now / 600) % 2 === 0) {                     // the recording dot, blinking
      pen.fillStyle = "#e1281e"; pen.beginPath(); pen.arc(w - 270, 42, 12, 0, Math.PI * 2); pen.fill();
    }
    pen.fillStyle = "#f0f0f0";                                  // the play mark
    pen.beginPath(); pen.moveTo(40, h - 58); pen.lineTo(40, h - 26); pen.lineTo(66, h - 42); pen.fill();
    pen.fillStyle = "#5a5a5a"; pen.fillRect(96, h - 45, w - 136, 6);
    pen.fillRect(96, h - 45, (w - 136) * risen / PAGE_LONG, 6);
    texture.needsUpdate = true;
  }
  return {
    /** `live` while the screen is out in the close-up */
    update(live) {
      if (live !== on) {
        on = live;
        since = performance.now();
        if (live) mount(); else { mesh.material.emissiveMap = folded; mesh.material.needsUpdate = true; }
      }
      if (on) paint(performance.now());
    },
  };
}

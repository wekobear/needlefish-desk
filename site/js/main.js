// The page: a desk in 3D where every object is a piece of work.
//
// blender/build.py models the room and blender/bake.py bakes its light in layers; scene.js loads
// the result (models/desk.glb) and three.js draws it. This module is the hub around the rest: the
// renderer and its camera (view.js), the loading bar, the pointer, and the wiring between the
// modules. A thing on the desk answers a click with a flight to the scene camera that frames it;
// there a caption (card.js) tells its story and a link opens the case on the monitor (live.js).
// Lamps switch, the blinds close, the keys type, the timer counts, the cat purrs, and the Desk /
// List switch shows the same work as plain text (ui.js).
import * as THREE from "three";
import { createUI } from "./ui.js";
import { createScene, LAYERS, LAYER } from "./scene.js";
import { createView } from "./view.js";
import { createCard } from "./card.js";
import { createMonitor, createChat } from "./live.js";
import { setupTimer, setupCalendar, setupPhone, setupTablet, setupCameraDisplay } from "./screens.js";
import { setupKeyboard } from "./keyboard.js";
import { setupBlinds, createContactShadows, setupCat, setupMouse, setupGuitar, setupPegboard } from "./toys.js";
import { createMotion } from "./motion.js";
import { deskSound } from "./sound.js";
import { PROJECTS, LABELS, AWARDS, FOCUS, LAMPS, MESSAGES, PERSONAL, CALENDAR, HINTS, CHAT } from "./content.js";

// ---------------------------------------------------------------- settings ---
// a phone or a tablet (a coarse pointer, or a window that narrow), read once: the page then loads
// the light scene, shows pages full screen and drops what needs a mouse
const HANDHELD = matchMedia("(pointer: coarse)").matches || innerWidth < 768;
const FILES_SHARE = 0.85;               // of the loading bar: the downloads. The rest is the GPU warm-up
const SCENE_EXPOSURE = 2 ** -0.4;       // the exposure the Blender scene was lit for
const OPEN_UP_STOPS = { guitar: 1.0 };  // extra stops in a close-up: the guitar sits in a dark corner, which a camera would open up
const EXPOSURE_FOLLOW = 3;              // 1/s: how fast the exposure follows
const LONG_PRESS_MS = 600;              // the timer is rewound by a press held at least this long
const WARM_SLICE_MS = 10;               // the warm-up uploads textures for this long, then lets a frame go by
const MAX_DT = 0.05;                    // s: after a stall (a hidden tab) the scene does not jump
const MAX_PIXEL_RATIO = 2;              // device pixels per CSS pixel at the most
const LIGHT_ATLASES = 3;                // scene.js bakes one light map per layer and per atlas (desk, decor, room)
const BOOK_SPREADS = 3;                 // page pictures the sketchbook cycles through
const GL = { antialias: true, powerPreference: "high-performance" };
const LENS = { fov: 40, near: 0.02, far: 50 };
const RAW_BITMAP = { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" };
const MINI_SITE = new URL("portfolio/", location.href).href;      // the little site the monitor shows
const NO_SCENE_NOTE = "This device cannot draw the 3D desk, so the same work is listed here as plain text instead.";

// what a click sets off, by the node it lands on
const CLICK_CLIPS = {
  "desk_ticket_a": ["ticket_out"],
  "desk_camera": ["camera_turn", "camera_screen"],
  "desk_badge_card": ["badge_flip"],
  "desk_stencil_plate": ["stencil_present"],
};
// a second click plays these back: they open on one click and close on the next
const SWITCHING = new Set(["ticket_out", "camera_turn", "camera_screen", "badge_flip", "stencil_present"]);
// folded again when the camera leaves the thing they belong to
const CLOSE_ON_LEAVE = { "desk_ticket_a": ["ticket_out"], "desk_camera": ["camera_turn", "camera_screen"] };
const HEAD_ON = new Set(["desk_monitor", "desk_laptop"]);           // a live layer lies over these: the camera keeps its pose
// the arc lamp's shade already shows in the home shot, so the slide need not reach it
const IN_SHOT_AT_HOME = new Set(["lamp_floor"]);
/** the sketchbook's four page meshes, by the part they play in a turn */
const BOOK_PARTS = {
  left: "desk_sketchbook_page_left", right: "desk_sketchbook_page_right",
  front: "desk_sketchbook_leaf_front", back: "desk_sketchbook_leaf_back",
};
/** the pill printed on the badge's front ("VIEW CASE"), as a share of its texture */
const PILL = { left: 54 / 544, right: 486 / 544, bottom: 420 / 800, top: 512 / 800 };
/** the parts that lift, flip or slide after baking: their baked shadow was left out, a live one follows them */
const SHADOWED = [
  { name: "desk_badge_card" }, { name: "desk_stencil_plate" }, { name: "desk_camera_turn", fadeAt: 0.06 }, { name: "desk_mouse" },
];
const LAMP_LAYERS = Object.values(LAMPS).map((lamp) => LAYER[lamp]);   // the bar and its LED share one layer
/** the mean weight of the four lamp layers, 0..1: the contact shadows dim with the lamps */
const lampLevel = () => [LAYER.screenbar, LAYER.nightlight, LAYER.floor, LAYER.shelf]
  .reduce((sum, l) => sum + desk.lighting.weights.value[l], 0) / 4;

const byId = (id) => document.getElementById(id);
const backButton = byId("back"), hintLine = byId("hint"), motionButton = byId("motion");

// ---------------------------------------------------------------- the page ---
let listChange = null;                  // boot sets it: the List was switched on (true) or off
const ui = createUI({ handheld: HANDHELD, onListToggle: (open) => listChange?.(open) });

/** a WebGL 2 context on a scratch canvas; null where the browser has none to give */
function scratchContext() {
  try {
    return document.createElement("canvas").getContext("webgl2");
  } catch {
    return null;
  }
}
if (!scratchContext()) {
  ui.fail(NO_SCENE_NOTE);
  throw new Error("No WebGL 2 on this device: the desk stays undrawn and the List is the page.");
}

// what boot() brings up; until then these are empty, and nothing that reads them is called before it
let desk, mixer, view, card, monitor, chat, timer, calendar, phone, tablet, cameraDisplay, motion, laptopScreen;
let blinds, cat, keyboard, guitar, pegboard, mouse, contactShadows;
const sceneCams = {};                   // the scene file's cameras by name
const clips = {};                       // the scene file's clips by name: { action, open, onDone? }
let spreads = [];                       // the sketchbook's page pictures
let inPlace = {};                       // node name => what a click does where it is (no close-up)
let pendingHover = null;                // the mouse event for the frame's hover check
let toyHolds = null;                    // "keys" or "paper" while the keyboard or the pegboard has the pointer

const renderer = new THREE.WebGLRenderer(GL);
renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
Object.assign(renderer, {              // the picture leaves in sRGB, through the AgX curve, at the scene's exposure
  outputColorSpace: THREE.SRGBColorSpace,
  toneMapping: THREE.AgXToneMapping,
  toneMappingExposure: SCENE_EXPOSURE,
});
document.body.append(renderer.domElement);
const canvas = renderer.domElement;
const cam = new THREE.PerspectiveCamera(LENS.fov, innerWidth / innerHeight, LENS.near, LENS.far);
fit();                                  // the drawing buffer and the camera's frame to the window

// --------------------------------------------------------------- progress ---
// progress has two parts: how far the scene file has come (by bytes), and how many of the other files
// are in (light maps, panorama, sketchbook)
const progress = { scene: 0, files: 0, of: 1 };
const showProgress = () => ui.progress(FILES_SHARE * (0.7 * progress.scene + 0.3 * progress.files / progress.of));
/** a file load that counts on the bar once it is in */
const counted = (promise) => promise.then((value) => { progress.files++; showProgress(); return value; });
/** the scene cannot come up: say so in the console and on the List, then stop */
const fail = (error) => { console.error(error); ui.fail(NO_SCENE_NOTE); throw error; };

// ---------------------------------------------------------------- picking ---
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
/** the nearest thing of the desk under a pointer position (null over the bare room) */
function pick(e) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  cam.updateMatrixWorld();              // nothing else updates a camera that sits outside the scene graph
  raycaster.setFromCamera(ndc, cam);
  return raycaster.intersectObject(desk.root, true)[0] ?? null;
}
const node = (name) => desk.root.getObjectByName(name);

// ------------------------------------------------------------------ clips ---
function isOpen(name) {
  return clips[name]?.open === true;
}

/** an action started but stopped on its first frame: still active, so its pose holds */
function hold(a) {
  a.play();
  a.paused = true;
  a.time = 0;
}

/** run a clip of the scene. A switching one opens on one call and closes on the next (it plays
 *  backwards); any other starts again from its first frame. */
function runClip(name) {
  const entry = clips[name];
  if (!entry) return;
  const action = entry.action;
  if (!SWITCHING.has(name)) { action.reset().play(); return; }
  const opening = !entry.open;
  entry.open = opening;
  action.timeScale = opening ? 1 : -1;
  if (action.time <= 0 && !opening) return;        // closed already: nothing to run back
  action.paused = false;
  action.enabled = true;
  action.play();
}

/** a thing's switching clips, run back to closed — each only while it is open */
function closeAgain(name) {
  for (const clip of CLOSE_ON_LEAVE[name] ?? []) if (isOpen(clip)) runClip(clip);
}

/** every clip of the scene file on one mixer, each held on its first frame (the rest pose) under
 *  its own name in `clips`. A clip that must do something once it has ended leaves `onDone` on
 *  its entry. */
function holdClips(sceneRoot, sceneClips) {
  const mixer = new THREE.AnimationMixer(sceneRoot);
  for (const clip of sceneClips) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;    // the last frame stays
    hold(action);
    clips[clip.name] = { action, open: false };
  }
  mixer.update(0);                      // the rest pose at once
  mixer.addEventListener("finished", clipEnded);
  return mixer;
}

/** a clip has run to its end: what its entry waits for runs, once */
function clipEnded(e) {
  const entry = Object.values(clips).find((candidate) => candidate.action === e.action);
  if (!entry?.onDone) return;
  const run = entry.onDone;
  entry.onDone = null;                  // cleared first: it runs once, whatever happens in it
  run();
}

// --------------------------------------------------------------- captions ---
const PROJECT_AT = Object.fromEntries(PROJECTS.map((p) => [p.node, p]));
const showProject = (p) => card.show(node(p.node),
  { from: p.meta, title: p.title, text: p.summary, linkLabel: "View case →" }, () => showCase(p.id));

/** the message a thing "sends" once the camera is close, under its project's title */
const showMessage = (name) => {
  const message = MESSAGES[name];
  card.show(node(name), { ...message, title: PROJECT_AT[name]?.title }, () => showCase(message.case));
};

const openInstagram = () => window.open(PERSONAL.instagram, "_blank", "noopener");

const showTablet = () => {
  const v = tablet.video;
  const where = `${PERSONAL.from} · ${tablet.index + 1}/${PERSONAL.videos.length}`;
  const caption = { from: where, title: v.title, text: v.tools, linkLabel: PERSONAL.link, extra: tablet.controls };
  card.show(node("desk_ipad"), caption, openInstagram);
};

/** a caption's link — a case, or the booking sheet — shows that page on the monitor; a phone gets it as a full-screen sheet */
function showCase(id) {
  const project = PROJECTS.find((p) => p.id === id);
  if (project) goTo("desk_monitor", project.page);
}
function openBooking() {
  if (!CALENDAR.booking) { location.href = CALENDAR.email; return; }
  goTo("desk_monitor", CALENDAR.booking);
}

// ----------------------------------------------------------------- focus ---
/** what runs once the camera has arrived at a thing; the default is its project's caption, unless
 *  the thing "sends" a message instead */
function arrivalFor(name, page) {
  switch (name) {
    case "desk_monitor": return () => monitor.show(page, goHome);
    case "desk_laptop": return () => chat.show(goHome);            // from here on the laptop shows the chat
    case "desk_ticket_a": return () => { if (isOpen("ticket_out")) showMessage("desk_ticket_a"); };
    case "desk_ipad": return showTablet;
    case "wall_corkboard": return () => card.show(node("wall_corkboard_sheet"),
      { from: CALENDAR.from, title: CALENDAR.title, text: CALENDAR.text, linkLabel: CALENDAR.link }, openBooking);
    case "desk_phone": return () => { phone.wake(true); runClip("phone_buzz"); };   // unlocked, lit, buzzing
    default: return () => { const p = PROJECT_AT[name]; if (p && !MESSAGES[name]) showProject(p); };
  }
}

/** fly to a thing's close-up; `page` is a case page for the monitor to show once there */
function goTo(name, page = "") {
  const sceneCam = sceneCams[FOCUS[name]];
  if (!sceneCam || (view.focused === name && !page)) return;
  ui.label(null);
  canvas.style.cursor = "";
  const leaving = view.focused;
  if (leaving === "desk_monitor" && name !== "desk_monitor") monitor?.hide();
  if (leaving === "desk_laptop" && name !== "desk_laptop") chat?.hide();
  if (leaving && leaving !== name) closeAgain(leaving);
  card.hide();
  if (name !== "desk_phone") phone.wake(false);
  view.focusOn(name, view.shotOf(sceneCam), sceneCam.userData.focus ?? 0.5, arrivalFor(name, page));
  showBack(true);
}

/** leave any close-up for the desk view: overlays, captions and lit screens go out first */
function goHome() {
  if (view.focused) closeAgain(view.focused);
  monitor?.hide();
  chat?.hide();
  card.hide();
  phone?.wake(false);
  view.back();
  showBack(false);
}

/** the Back plate, and the line of help beside it: what can be done where the camera is */
function showBack(inCloseUp) {
  backButton.style.display = inCloseUp ? "flex" : "none";
  const here = view.focused;
  const words = (h) => (HANDHELD ? h.mobile : h.desktop);       // the wording follows the pointer: "tap" and "slide" where a finger works
  hintLine.textContent = !inCloseUp ? words(HINTS.home)
    : here === "desk_keyboard" ? words(HINTS.keyboard)
    : here === "guitar" ? words(HINTS.guitar)
    : here === "wall_pegboard" ? words(HINTS.pegboard)
    : HEAD_ON.has(here) ? words(HINTS.screen)
    : words(HINTS.focus);
  hintLine.classList.toggle("off", inCloseUp && HANDHELD);
}

// ------------------------------------------------------------- sketchbook ---
/** a page picture, decoded off the main thread and read as data: no colour management, no flip */
const asTexture = (bitmap) => new THREE.Texture(bitmap);
const loadSpread = (url) => new THREE.ImageBitmapLoader().setOptions(RAW_BITMAP).loadAsync(url).then(asTexture);
const book = { page: 0, turning: false, left: null, right: null, front: null, back: null };   // page: the spread on show
const setMap = (mesh, texture) => { if (mesh) { mesh.material.map = texture; mesh.material.needsUpdate = true; } };

/** the leaf has come to rest: both pages show the spread it uncovered, and the clip is back on
 *  its first frame, held */
function spreadShown(entry, index) {
  setMap(book.left, spreads[index]);    // the leaf now lies over the left page
  setMap(book.front, spreads[index]);
  book.page = index;
  book.turning = false;
  const action = entry.action;
  action.reset();
  hold(action);
}

/** one turn of the leaf: the pictures are swapped while it is in the air, which takes the book
 *  to its next spread */
function turnLeaf() {
  const entry = clips["sketch_turn"];
  if (!entry || book.turning) return;
  const next = (book.page + 1) % spreads.length;
  setMap(book.front, spreads[book.page]);
  setMap(book.back, spreads[next]);
  setMap(book.right, spreads[next]);
  book.turning = true;
  const action = entry.action;
  action.reset();
  action.play();
  entry.onDone = () => spreadShown(entry, next);
}

// ------------------------------------------------------------- the pointer ---
/** which node a click on `hit` belongs to, among the things that answer a click — a lamp, a project,
 *  something that reacts where it stands: the node hit itself, or the nearest one above it up to the
 *  desk's root. The blinds answer as the word "blinds"; anything else is null. */
function owner(hit) {
  for (let n = hit?.object; n && n !== desk.scene; n = n.parent) {
    if (n.name.startsWith("room_blinds")) return "blinds";
    if (n.name in LAMPS || n.name in FOCUS || n.name in inPlace) return n;
  }
  return null;
}

/** the hit is on the badge's printed pill: only its front carries the print, in this rectangle of the texture */
function onPill(hit) {
  if (!hit?.uv || hit.object.material.name !== "TEX_badge_front_satin") return false;
  const { x, y } = hit.uv;
  return x > PILL.left && x < PILL.right && y > PILL.bottom && y < PILL.top;
}

/** what the cursor's label says over a thing: the blinds' word, a lamp's, a project's title, an
 *  award's, or the thing's own */
function labelFor(target) {
  if (target === "blinds") return LABELS.blinds;
  if (!target) return null;
  const name = target.name;
  return name in LAMPS ? LABELS.lamp : PROJECT_AT[name]?.title ?? AWARDS[name]?.label ?? LABELS[name] ?? null;
}

/** once per frame, for the last mouse position: the cursor and its label over what answers a click */
function refreshHover() {
  const e = pendingHover;
  pendingHover = null;
  if (view.focused === "wall_pegboard" && !view.flying && !view.dragging && pegboard) {
    const hit = pick(e);                  // a hand over a photo (it can be dragged), a pointer over what has a click
    canvas.style.cursor = pegboard.isPaper(hit) ? "grab" : owner(hit)?.name in inPlace ? "pointer" : "";
    return;
  }
  const still = !view.focused && !view.flying && !view.dragging && !ui.listOpen;
  const target = still ? owner(pick(e)) : null;
  canvas.style.cursor = target ? "pointer" : "";
  ui.label(labelFor(target), e.clientX, e.clientY);
}

/** no strum while the List is open or the camera is flying */
const strumBlocked = () => ui.listOpen || !!view?.flying;

/** the keyboard and the pegboard take a press for themselves; true when one of them did */
function toyTakes(e) {
  if (view.focused === "desk_keyboard" && keyboard?.takes(e)) { toyHolds = "keys"; keyboard.pointerDown(e); return true; }
  if (view.focused === "wall_pegboard" && !view.flying && pegboard?.grab(pick(e), e)) {
    toyHolds = "paper";
    canvas.style.cursor = "grabbing";
    return true;
  }
  return false;
}

function toyRelease() {
  if (toyHolds === "keys") keyboard.pointerUp();
  else if (toyHolds === "paper") { pegboard.drop(); canvas.style.cursor = "grab"; }
  toyHolds = null;
}

/** a lamp switches its light layer: on when it is (nearly) off, off otherwise */
function switchLamp(lamp) {
  const lampName = LAMPS[lamp.name], layer = LAYER[lampName];
  const on = desk.lighting.targets[layer] <= 0.05;
  desk.lighting.set(layer, on ? 1 : 0);
  deskSound.lamp({ on, name: lampName });          // two sounds: the brighter one for switching on
  if (lamp.name === "lamp_floor") runClip("lamp_swing");
}

/** the timer answers a press: held long, its spring runs back; otherwise it starts or pauses. The knob
 *  clicks in either way. */
function pressTimer(held) {
  if (held >= LONG_PRESS_MS) {           // held: let the spring back
    timer.reset();
    deskSound.unwind();
  } else {
    timer.toggle();
    if (timer.running) deskSound.wind(); else deskSound.button();   // the ratchet while it runs, a plain click when paused
  }
  runClip("timer_press");
}

/** called when a press is released without having become a drag; `held` is its length in ms */
function onTap(e, held) {
  const hit = pick(e), target = owner(hit), name = target?.name;
  if (target === "blinds") { blinds.toggle(); deskSound.blinds({ closing: blinds.closed }); return; }   // the slats move, not the camera
  if (view.focused === "wall_corkboard" && name === "wall_corkboard" && calendar?.isBookButton(hit)) { openBooking(); return; }
  if (!target) { if (view.focused) goHome(); return; }          // nothing there: out of the close-up
  if (name in LAMPS) { switchLamp(target); return; }
  if (name in inPlace) { inPlace[name](); return; }
  const here = view.focused === name;                           // already in its close-up
  if (name === "desk_badge_card" && onPill(hit)) { showCase("p6"); return; }   // the pill goes first, on either side of the badge
  if (here && name === "desk_ipad") { tablet.next(); return; }  // once there, a tap takes the next loop
  if (here && name === "guitar") { guitar?.tap(e); return; }    // once there, the tap plays the string closest to it
  if (name === "desk_timer" && timer) pressTimer(held);
  if (name === "desk_sketchbook") turnLeaf(); else (CLICK_CLIPS[name] ?? []).forEach(runClip);
  if (here && name === "desk_phone") {   // once there: the notification is shown, or put away
    if (card.open) card.hide(); else showMessage("desk_phone");
  }
  if (here && name === "desk_ticket_a") {   // once there: the ticket's message is shown, or put away
    if (isOpen("ticket_out")) showMessage("desk_ticket_a"); else card.hide();
  }
  goTo(name);
}

// --------------------------------------------------------- what the chat does ---
/** a chat link: mail opens in this tab, anything else in a new one */
const follow = (url) => window.open(url, url.startsWith("mailto:") ? "_self" : "_blank", "noopener");

/** an answer's button in the laptop's chat: fly to a thing, open a case, open the site, follow a link */
function chatAction(a) {
  if (a.show) goTo(a.show);
  else if (a.case) showCase(a.case);
  else if (a.site) goTo("desk_monitor", "");
  else if (a.href) follow(a.href);
}

// ---------------------------------------------------------- the keyboard's lamps ---
/** the keyboard's power button and sun buttons work on the lamps through these */
function lampControls() {
  let before = null;                    // the lamps' state while the power button has them off
  return {
    anyLampOn: () => LAMP_LAYERS.some((l) => desk.lighting.targets[l] > 0.05),
    setAllLamps(v) {
      LAMP_LAYERS.forEach((l) => desk.lighting.set(l, v));
      const on = v > 0;
      deskSound.lamp({ on, pan: 0.6 });
    },
    getDimmer: () => desk.lighting.dimmer,
    setDimmer(v) { desk.lighting.dimmer = v; },
    sleep(on) {
      if (on) { before = LAMP_LAYERS.map((l) => desk.lighting.targets[l]); LAMP_LAYERS.forEach((l) => desk.lighting.set(l, 0)); }
      else if (before) { LAMP_LAYERS.forEach((l, i) => desk.lighting.set(l, before[i])); before = null; }
    },
  };
}

// ------------------------------------------------------------- pan targets ---
/** the box around a thing: its node, and the parts the export moved out of it (named `<thing>_…`) */
function boundsOf(root, name) {
  const box = new THREE.Box3(), thing = root.getObjectByName(name);
  if (thing) box.setFromObject(thing);
  const prefix = `${name}_`;
  root.traverse((o) => { if (o.isMesh && o.name.startsWith(prefix)) box.expandByObject(o); });
  return box;
}

/** where each thing sits in the home camera's frame: metres to the right, up and ahead of it */
function slideTargets(root, home, names) {
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)];
  for (const axis of axes) axis.applyQuaternion(home.quat);
  return names.flatMap((name) => {
    const box = boundsOf(root, name);
    if (box.isEmpty()) return [];
    const at = box.getCenter(new THREE.Vector3()).sub(home.pos);
    return [{ x: at.dot(axes[0]), y: at.dot(axes[1]), depth: at.dot(axes[2]) }];
  });
}

// ----------------------------------------------------------- the tilt button ---
/** the tilt sensor. Where the browser lets it (Android) the sensor starts unasked; iOS needs a tap on
 *  the button first. No answer, and the button goes. */
function offerMotion(sensor) {
  // answered: nothing left to press
  const listen = () => sensor.enable().then((ok) => { motionButton.hidden = ok; return ok; });
  motionButton.onclick = () => listen().then((ok) => { if (!ok) motionButton.hidden = true; });   // no answer to a tap: stop offering
  listen().then((ok) => { if (!ok) motionButton.hidden = false; });                              // no answer by itself: offer the button
}

/** a scene camera's pose in the page's world */
function poseOf(sceneCam) {
  sceneCam.updateMatrixWorld(true);
  const pos = sceneCam.getWorldPosition(new THREE.Vector3()), quat = sceneCam.getWorldQuaternion(new THREE.Quaternion());
  return { pos, quat, fov: sceneCam.fov };
}

// ------------------------------------------------------------------- boot ---
async function boot() {
  // the build stamp is never taken from the cache: an updated page must not run against a scene file
  // the browser still holds from the previous build
  const buildFile = fetch("models/build.json", { cache: "no-store" });
  const version = await buildFile.then((response) => response.json()).then((build) => build.version, () => "dev");
  const versioned = (url) => `${url}?v=${version}`;
  const set = HANDHELD ? "mobile" : "desktop";
  progress.of = 1 + LIGHT_ATLASES * LAYERS.length + BOOK_SPREADS;    // the panorama, a light map per layer and atlas, the spreads
  const spreadLoads = [];
  for (let i = 0; i < BOOK_SPREADS; i++) spreadLoads.push(counted(loadSpread(versioned(`models/sketch/${set}/spread_${i + 1}.webp`))));
  const [scene, ...bitmaps] = await Promise.all([
    createScene({ renderer, mobile: HANDHELD, version, counted, onGlb: (share) => { progress.scene = share; showProgress(); } }),
    ...spreadLoads,
  ]).catch(fail);

  desk = scene;
  const root = desk.root;
  mixer = holdClips(root, desk.gltf.animations);
  for (const c of desk.gltf.cameras) sceneCams[c.name] = c;
  const sharp = renderer.capabilities.getMaxAnisotropy();
  // made at run time, after their materials exist: flagged, so that the GPU picks them up
  spreads = bitmaps.map((texture) => Object.assign(texture, {
    flipY: false,                       // the glTF convention
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: sharp,
    needsUpdate: true,
  }));

  // the pages get their own copies of their material, so that their pictures can be swapped while the book turns
  for (const [part, name] of Object.entries(BOOK_PARTS)) {
    const mesh = node(name);
    if (!mesh) continue;
    mesh.material = desk.copy(mesh.material);
    book[part] = mesh;
  }
  setMap(book.left, spreads[0]); setMap(book.right, spreads[0]); setMap(book.front, spreads[0]); setMap(book.back, spreads[1]);
  laptopScreen = node("desk_laptop_screen")?.material;   // no tone mapping on this screen: it shows exactly as made
  if (laptopScreen) { laptopScreen.toneMapped = false; laptopScreen.needsUpdate = true; }

  // the view
  const home = poseOf(sceneCams.CAM_Main);
  view = createView({
    THREE, camera: cam, scene: desk.scene, canvas, home, pick, onTap, mobile: HANDHELD,
    hooks: { takes: toyTakes, wheel: (e) => keyboard?.wheel(e) ?? false, back: goHome },
  });
  for (const name of HEAD_ON) view.fixed.add(name);

  // the overlays and the toys
  card = createCard({ THREE, lens: cam });                                  // the captions
  monitor = createMonitor({ THREE, root, focusCam: sceneCams.CAM_Focus_monitor, baseUrl: MINI_SITE, mobile: HANDHELD });
  chat = createChat({ THREE, root, focusCam: sceneCams.CAM_Focus_chat, script: CHAT, mobile: HANDHELD, run: chatAction });
  timer = setupTimer({ THREE, model: root });                                        // a working 25-minute timer
  calendar = setupCalendar({ THREE, root, renderer });        // the week planner on the cork board
  phone = setupPhone({ THREE, root, anisotropy: sharp });
  tablet = setupTablet({ THREE, root, videos: PERSONAL.videos, anisotropy: sharp,
    onChange: () => { if (view.focused === "desk_ipad" && card.open) showTablet(); } });
  cameraDisplay = setupCameraDisplay({ THREE, root });
  blinds = setupBlinds({ THREE, root, lighting: { weights: desk.lighting.weights, layers: LAYERS } });
  cat = setupCat(root);
  pegboard = setupPegboard({ THREE, model: root, camera: cam });
  inPlace = {
    cat: () => cat.purr(),               // a click makes Tom purr
    ...(pegboard?.touch ?? {}),
    ...Object.fromEntries(Object.keys(AWARDS).map((n) => [n, () => showCase("p7")])),   // each award stands for the email system's case
  };
  mouse = HANDHELD ? null : setupMouse({ THREE, model: root });
  guitar = setupGuitar({ THREE, root, camera: cam, pick, isBlocked: strumBlocked });
  contactShadows = createContactShadows({ THREE, scene: desk.scene, root, movers: SHADOWED, lightLevel: lampLevel });
  // what the slide limits are made from: everything that can be clicked must come at least half way into a narrow frame
  const clickable = [...new Set([...Object.keys(FOCUS), ...Object.keys(LAMPS), ...Object.keys(inPlace)])]
    .filter((n) => !IN_SHOT_AT_HOME.has(n));
  view.panTargets = slideTargets(root, home, clickable);
  keyboard = setupKeyboard({ THREE, root, view, pick, actions: lampControls() });
  motion = HANDHELD ? createMotion(THREE) : null;       // the phone's tilt steers the camera

  backButton.onclick = goHome;
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") {   // out of the List, or back from a close-up to the desk
      const listed = ui.listOpen;
      if (listed) ui.closeList();
      else if (view.focused) goHome();
    }
  });
  if (!HANDHELD) {
    // the strings sound only under a mouse with no button down: a pressed button is turning the view
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") { guitar?.lift(); return; }
      pendingHover = e;
      if (e.buttons || ui.listOpen || view.flying) guitar?.lift();
      else if (!view.focused || view.focused === "guitar") guitar?.move(e);
    });
    canvas.addEventListener("pointerleave", () => { pendingHover = null; ui.label(null); guitar?.lift(); });
  }
  addEventListener("pointermove", (e) => {   // the toy that holds the pointer follows it
    if (toyHolds === "keys") keyboard.pointerMove(e);
    else if (toyHolds === "paper") pegboard.move(e);
  });
  addEventListener("pointerup", toyRelease);
  addEventListener("pointercancel", toyRelease);
  listChange = (open) => { ui.label(null); if (open && view.focused) goHome(); };
  showBack(false);

  // shaders and textures are got ready here, in pieces, while the loader still covers the page:
  // compiling them all in one first frame would stall it. Shaders first, then the textures a few per frame.
  await warmGpu();
  ui.progress(1);
  ui.ready(() => { hintLine.hidden = false; });
  tablet?.start();                      // the films begin only now, and without sound
  monitor?.preload?.();
  if (motion) offerMotion(motion);
  renderer.setAnimationLoop(renderFrame);
  // a handle for tests
  window.viewer = {
    THREE, renderer, scene: desk.scene, camera: cam, root, view, desk, cams: sceneCams,
    focusOn: goTo, goHome, play: runClip, turnPage: turnLeaf,
    actions: () => clips, get keyboard() { return keyboard; }, get guitar() { return guitar; }, touches: () => Object.keys(inPlace),
    ownerAt: (x, y) => { const target = owner(pick({ clientX: x, clientY: y })); return target === "blinds" ? target : target?.name ?? null; },
  };
}

// ----------------------------------------------------------------- the frame ---
let motionShare = 1;                     // the used share of the phone's turn: it eases down where the turn would reach a wall
const frameClock = new THREE.Timer();

function renderFrame(now) {
  if (ui.listOpen) return;              // with the List up there is nothing to animate
  if (pendingHover) refreshHover();
  if (canvas.clientWidth !== innerWidth || canvas.clientHeight !== innerHeight) fit();
  frameClock.update(now);
  const dt = Math.min(frameClock.getDelta(), MAX_DT);
  mixer.update(dt);
  desk.lighting.update(dt);
  for (const toy of [blinds, keyboard, mouse, guitar, pegboard]) toy?.update(dt);
  followExposure(dt);
  contactShadows.update();
  cat.update(dt);
  followPhone(dt);
  view.update(now, dt);
  renderer.render(desk.scene, cam);
  for (const layer of [monitor, chat]) layer?.render(cam);
  if (laptopScreen) {                   // the baked screen gives way to the chat laid over it
    const wanted = chat?.visible ? 0 : 1;
    laptopScreen.emissiveIntensity += (wanted - laptopScreen.emissiveIntensity) * Math.min(1, dt * 5);
  }
  phone.update(dt);
  cameraDisplay.update(view.focused === "desk_camera" && isOpen("camera_turn"));
  tablet?.update(view.focused === "desk_ipad");
  timer?.update();
  card.update();
}

/** the exposure eases to the scene's own, opened up by the close-up's extra stops */
function followExposure(dt) {
  const aimed = SCENE_EXPOSURE * 2 ** (OPEN_UP_STOPS[view.focused] ?? 0);
  renderer.toneMappingExposure += (aimed - renderer.toneMappingExposure) * Math.min(1, dt * EXPOSURE_FOLLOW);
}

/** the phone's own turn (motion.js) is added to the drag. While the turned pose would lie in a
 *  wall its share eases down; once clear, back up. */
function followPhone(dt) {
  if (view.flying || !motion?.active) {
    if (view.turn.yaw || view.turn.pitch) view.turn.yaw = view.turn.pitch = 0;
    return;
  }
  motion.update(dt);
  const a = motion.angles;
  if (!view.cameraClear(view.basePose({ yaw: a.yaw, pitch: a.pitch }).pos)) motionShare = Math.max(0, motionShare - dt * 3);
  else if (motionShare < 1) motionShare = Math.min(1, motionShare + dt * 1.5);
  view.turn.yaw = a.yaw * motionShare;
  view.turn.pitch = a.pitch * motionShare;
}

/** every texture to upload: those on the materials, and the light maps, which only the shaders' uniforms hold */
function collectTextures() {
  const found = new Set();
  desk.scene.traverse((o) => {
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) {
        if (value?.isTexture) found.add(value);
      }
    }
  });
  for (const atlas of Object.values(desk.atlases)) atlas.maps.forEach((t) => found.add(t));
  return found;
}

async function warmGpu() {
  const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });
  try {
    await renderer.compileAsync(desk.scene, cam);
  } catch (e) {
    console.warn("[warm-up] the shaders will compile on the first frame instead", e);
  }
  const textures = collectTextures();
  let done = 0, since = performance.now();
  for (const texture of textures) {
    renderer.initTexture(texture);
    ui.progress(FILES_SHARE + (1 - FILES_SHARE) * (++done / textures.size));
    if (performance.now() - since > WARM_SLICE_MS) { await nextFrame(); since = performance.now(); }
  }
}

/** the window changed size: the drawing buffer, the camera's frame and the live layers follow */
function fit() {
  const width = innerWidth, height = innerHeight;
  renderer.setSize(width, height);
  cam.aspect = width / height;
  cam.updateProjectionMatrix();
  for (const layer of [monitor, chat]) layer?.resize();
}
addEventListener("resize", fit);

boot().catch(fail);

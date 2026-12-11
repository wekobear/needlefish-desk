// Two live layers over the screens, placed with CSS3DRenderer on top of the WebGL scene:
//   the monitor   at rest the glass shows its baked picture; in the head-on shot a real <iframe> lies
//                 exactly over it and shows the portfolio's pages
//   the laptop    a chat window in plain DOM lies over the screen and plays a scripted conversation
// Both exist only in that head-on shot, where nothing in the scene covers the screen. Phones get the
// page or the chat full screen instead, over a "← Back to desk" plate.
import * as THREE from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";
import { el } from "./controls.js";

const OFF_THE_GLASS = 0.0005;   // m: the page sits a hair in front of the glass, not in it
const MONITOR_PX = 1600;        // CSS px across the monitor: the site lays itself out as on a desktop
const CHAT_PX = 640;            // CSS px across the laptop: fewer px make larger text in the shot
const CHAT_CORNER = 0.005;      // m: the radius of the laptop panel's corners
const TYPING_MS = 700;          // "typing…" holds the floor this long before the answer comes
const FADE = 28;                // px at each end of the questions row that the stylesheet fades when more lies beyond
const NUDGE = 0.7;              // of a page: how far the row moves when the chip it aimed at is wider than the row

/** `node` with an attribute per entry of `attrs`; it is returned, so building and marking read as one step */
function withAttrs(node, attrs) {
  for (const name in attrs) node.setAttribute(name, attrs[name]);
  return node;
}

/** adds `name` to the classes of `node`, or removes it when `on` is false */
const setClass = (node, name, on = true) => node.classList.toggle(name, on);

// ------------------------------------------------------------- the screen plane ---

const NO_FRAME = { center: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0] };   // a screen the build left no frame on: the mesh's own

/** the node's world matrix, brought up to date first */
function worldMatrixOf(node) {
  node.updateMatrixWorld(true);
  return node.matrixWorld;
}

/** The plane of a screen, from the overlay frame the Blender build recorded on its mesh
 *  (`mesh.userData.overlay`: a centre, a right and an up, in the mesh's own frame): the centre, an
 *  orthonormal basis whose normal is turned towards `eye`, and the glass's width and height in metres. */
export function screenFrame(THREE, mesh, eye) {
  const frame = mesh.userData.overlay ?? NO_FRAME;
  const world = worldMatrixOf(mesh);
  // the build writes its frames in Blender's axes (z up); the scene's mesh data is in glTF's (y up)
  const axis = (xyz) => new THREE.Vector3(xyz[0], xyz[2], -xyz[1]);
  const right = axis(frame.right).transformDirection(world);             // turned as a direction: unit length, wherever the mesh stands
  const up = axis(frame.up).transformDirection(world);
  const centre = axis(frame.center).applyMatrix4(world);
  const normal = new THREE.Vector3().crossVectors(right, up).normalize();
  if (normal.dot(eye.clone().sub(centre)) < 0) normal.negate();          // towards the camera
  // the glass is as wide as the mesh's box reaches along the frame's right, and as tall as along its up
  const { geometry: shape } = mesh;
  shape.computeBoundingBox();
  const side = shape.boundingBox.getSize(new THREE.Vector3());
  const scale = mesh.getWorldScale(new THREE.Vector3());
  const extent = [side.x * scale.x, side.y * scale.y, side.z * scale.z];          // the box's three sides, in metres
  const reach = (dir) => Math.abs(dir.x) * extent[0] + Math.abs(dir.y) * extent[1] + Math.abs(dir.z) * extent[2];
  return { centre, right, up, normal, width: reach(axis(frame.right)), height: reach(axis(frame.up)) };
}

// ------------------------------------------------------------ placing a layer ---

/**
 * `element` becomes a CSS3D page on a full-screen fixed layer of its own, named `className`, with a
 * scene and a renderer that are this layer's alone: `render` takes the scene camera and moves the page
 * with it, `resize` follows the window. The page is returned as `object`, still to be placed.
 * CSS3DObject makes its element take clicks; that is undone here, so that the stylesheet's rule decides
 * (`.layer.open > * > * > *`): the element's own children take them, its blank areas do not.
 */
function cssLayer(element, className) {
  const object = new CSS3DObject(element);
  element.style.pointerEvents = "";
  const scene = new THREE.Scene().add(object);
  const view = new CSS3DRenderer();
  const fit = () => view.setSize(innerWidth, innerHeight);
  fit();
  view.domElement.className = className;
  document.body.append(view.domElement);
  return { object, dom: view.domElement, resize: fit, render: (camera) => view.render(scene, camera) };
}

/** `object` holds a page laid out `pageWidth` CSS px wide. It is laid on the screen's frame — a hair in
 *  front of the glass, its right and up along the frame's — and scaled so the page covers the glass exactly. */
function layOnScreen(THREE, object, frame, pageWidth) {
  object.position.copy(frame.centre).addScaledVector(frame.normal, OFF_THE_GLASS);
  const basis = new THREE.Matrix4().makeBasis(frame.right, frame.up, frame.normal);
  object.quaternion.setFromRotationMatrix(basis);
  object.scale.setScalar(frame.width / pageWidth);
}

/** On phones, a full-screen sheet holding `content` with a "← Back to desk" plate floating on it. It
 *  answers like a desktop layer, so main.js need not tell them apart. */
function sheetWith(content, className) {
  const sheet = el("div", `sheet ${className}`);
  const back = withAttrs(el("button", "plate sheet-close", "← Back to desk"), { type: "button" });
  sheet.append(content, back);
  document.body.append(sheet);
  let whenBack = null;
  const isOpen = () => sheet.classList.contains("open");
  back.onclick = () => { setClass(sheet, "open", false); whenBack?.(); };
  return {
    show(whenClosed) { whenBack = whenClosed; setClass(sheet, "open"); },
    hide() { setClass(sheet, "open", false); },
    resize() {},
    render() {},
    get visible() { return isOpen(); },
  };
}

// ----------------------------------------------------------------- the monitor ---

/**
 * root      the loaded scene (needs desk_monitor_screen)
 * focusCam  the scene camera that looks at the monitor
 * baseUrl   where the case pages are served from
 */
export function createMonitor({ THREE, root, focusCam, baseUrl, mobile }) {
  const screen = root.getObjectByName("desk_monitor_screen");
  if (!screen || !focusCam) {
    console.warn("[monitor] the screen is missing — the monitor stays a picture");
    return null;
  }
  const page = withAttrs(document.createElement("iframe"), {
    title: "Portfolio",
    referrerpolicy: "strict-origin-when-cross-origin",          // requests to other sites say which site sent them, not which page
  });
  // like a real screen, the monitor shows pages light
  Object.assign(page.style, { border: "0", background: "#fff", colorScheme: "light" });
  let current = null;                        // the address in the iframe now
  const showPage = (path) => {
    const url = new URL(path, baseUrl).href;
    if (url !== current) { page.src = url; current = url; }
  };
  if (mobile) {
    const sheet = sheetWith(page, "monitor-sheet");
    Object.assign(page.style, { width: "100%", height: "100%" });
    return {
      show(path = "", whenClosed) { showPage(path); sheet.show(whenClosed); },
      hide() { sheet.hide(); },
      get visible() { return sheet.visible; },
      resize() { sheet.resize(); },
      render() {},
    };
  }
  const frame = screenFrame(THREE, screen, focusCam.getWorldPosition(new THREE.Vector3()));
  const pageHeight = Math.round(MONITOR_PX * frame.height / frame.width);
  Object.assign(page.style, { width: `${MONITOR_PX}px`, height: `${pageHeight}px` });
  const holder = el("div");                  // layer > view > camera > holder > page: the page is what the stylesheet lets take clicks
  holder.append(page);
  const layer = cssLayer(holder, "layer monitor-layer");
  layOnScreen(THREE, layer.object, frame, MONITOR_PX);
  let up = false, pageIn = false;            // shown at the moment / the page has loaded once
  // no flash: the baked picture stays until the page is in
  page.addEventListener("load", () => { pageIn = true; if (up) setClass(layer.dom, "open"); });
  return {
    /** call once the camera has arrived at the monitor */
    show(path = "") {
      showPage(path);
      up = true;
      if (pageIn) setClass(layer.dom, "open");
    },
    hide() { up = false; setClass(layer.dom, "open", false); },
    preload() { showPage(""); },             // by the first click the page is already in
    render: layer.render,
    resize: layer.resize,
    get visible() { return up; },
  };
}

// -------------------------------------------------------------------- the chat ---

/** one answer out of several when a case gives more than one; the answer itself otherwise */
const oneOf = (answer) => (Array.isArray(answer) ? answer[Math.floor(Math.random() * answer.length)] : answer);

/** The topic of `topics` whose keywords the typed `text` hits most, or null. A keyword counts when it
 *  comes in as whole words ("cat" is not "category") made of letters, numbers and apostrophes; a keyword
 *  of several words has to come as that phrase. */
function bestTopic(text, topics) {
  // padded with spaces, so the first and the last word are matched like all the others
  const said = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ")} `;
  let best = null, bestHits = 0;
  topics.forEach((topic) => {
    const hits = topic.keys.reduce((n, keyword) => n + (said.includes(` ${keyword} `) ? 1 : 0), 0);
    if (hits > bestHits) { best = topic; bestHits = hits; }
  });
  return best;
}

/** who is talking: the avatar, and beside it the script's name and status */
function chatHeader(script) {
  const who = el("div");
  who.append(el("b", "", script.title), el("small", "", `● ${script.status}`));
  const header = el("header");
  header.append(el("div", "avatar"), who);
  return header;
}

/**
 * The suggested questions sit in one row that scrolls sideways between two arrows (`chips` holds their
 * buttons). An arrow brings in the chip cut by the fading end nearest it, or turns a whole page when no
 * chip is cut; the wheel scrolls the row too (a sideways swipe needs no help). While a smooth scroll is
 * under way, the next step starts from where that one is heading. Returns the row.
 */
function questionTrack(chips) {
  const back = withAttrs(el("button", "chip-arrow", "‹"), { type: "button", "aria-label": "Earlier questions" });
  const forth = withAttrs(el("button", "chip-arrow", "›"), { type: "button", "aria-label": "Later questions" });
  const row = el("div", "chips-row");
  row.append(back, chips, forth);
  let heading = null;                      // where a smooth scroll is going, in px
  const step = (dir) => {
    const view = chips.clientWidth, from = heading ?? chips.scrollLeft;
    const kids = [...chips.children];
    // the first chip (going forwards) that reaches into the right fade; going back, the last that reaches into the left one
    const cut = dir > 0 ? kids.find((chip) => chip.offsetLeft + chip.offsetWidth > from + view - FADE)
                        : kids.reverse().find((chip) => chip.offsetLeft < from + FADE);
    let to = from + dir * view;
    if (cut) {                                 // land it just inside the un-faded span, whole
      const { offsetLeft: start, offsetWidth: wide } = cut;
      to = dir > 0 ? start - FADE : start + wide - view + FADE;
    }
    if ((to - from) * dir < 1) to = from + dir * view * NUDGE;       // it would not move on: a chip wider than the row
    heading = Math.min(chips.scrollWidth - view, Math.max(0, to));
    chips.scrollTo({ left: heading });
  };
  /** the arrows and the fades follow the row: each end is live only while more chips lie beyond it */
  const syncEnds = () => {
    if (heading !== null && Math.abs(chips.scrollLeft - heading) < 1) heading = null;      // got there
    const moreBack = chips.scrollLeft > 1, moreForth = chips.scrollLeft + chips.clientWidth < chips.scrollWidth - 1;
    back.disabled = !moreBack;
    forth.disabled = !moreForth;
    setClass(chips, "more-left", moreBack);
    setClass(chips, "more-right", moreForth);
  };
  /** a mouse wheel (or a vertical trackpad swipe) scrolls the row sideways; a sideways swipe already does */
  const onWheel = (e) => {
    const vertical = Math.abs(e.deltaY), sideways = Math.abs(e.deltaX);
    if (vertical <= sideways) return;       // a sideways swipe already moves the row
    e.preventDefault();
    heading = null;
    chips.scrollBy({ behavior: "instant", left: e.deltaY });
  };
  back.onclick = () => step(-1);
  forth.onclick = () => step(1);
  chips.addEventListener("scroll", syncEnds, { passive: true });
  chips.addEventListener("pointerdown", () => { heading = null; }, { passive: true });     // a finger takes the row over
  chips.addEventListener("wheel", onWheel, { passive: false });
  new ResizeObserver(syncEnds).observe(chips);
  return row;
}

/** the field at the bottom: what is typed there is handed to `send`, which returns whether it was taken */
function composer(script, send) {
  const input = withAttrs(el("input"), { placeholder: script.placeholder, "aria-label": script.placeholder });
  const button = withAttrs(el("button", undefined, "↑"), { type: "submit", "aria-label": "Send" });
  const form = el("form");
  form.append(input, button);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const typed = input.value.trim();
    if (typed && send(typed)) input.value = "";
  });
  return form;
}

/**
 * The chat as plain DOM: a header, the log, the row of suggested questions, and a field to type in.
 * `run(action)` performs an answer's action when its button is pressed. Returns the root element.
 */
export function buildChat(script, run) {
  const root = el("div", "chat");
  const log = el("div", "log");
  root.append(chatHeader(script), log);
  let busy = false;                        // an answer is on its way: a new question waits for it
  const keepBottom = () => { log.scrollTop = log.scrollHeight; };
  const post = (side, text) => { log.append(el("div", `msg ${side}`, text)); keepBottom(); };

  /** a row of buttons under an answer, one per action it offers; each hands its action to the page */
  function offer(actions) {
    if (!actions.length) return;
    const row = el("div", "acts");
    for (const action of actions) {
      const button = el("button", undefined, action.label);
      button.onclick = () => run(action);
      row.append(button);
    }
    log.append(row);
    keepBottom();
  }
  /** the bot's answer: "typing…" for a moment, then the text and under it the actions */
  function reply(text, actions = []) {
    busy = true;
    const typing = el("div", "msg bot typing", "typing…");
    log.append(typing);
    keepBottom();
    setTimeout(() => {
      typing.remove();
      post("bot", text);
      busy = false;
      offer(actions);
    }, TYPING_MS);
  }
  /** a question goes into the log as asked, and gets its answer */
  const ask = (item) => { if (!busy) { post("me", item.q); reply(item.a, item.actions); } };

  const chips = el("div", "chips");
  for (const item of script.questions) {
    const chip = withAttrs(el("button", undefined, item.q), { type: "button" });
    chip.onclick = () => ask(item);
    chips.append(chip);
  }
  const track = questionTrack(chips);
  const field = composer(script, (text) => {
    if (busy) return false;
    post("me", text);
    // a question typed word for word gets its own answer; other text goes by the keyword topics; failing
    // both, the script shrugs
    const wordForWord = script.questions.find((item) => item.q.toLowerCase() === text.toLowerCase());
    const topic = wordForWord ? null : bestTopic(text, script.topics);
    if (wordForWord) reply(wordForWord.a, wordForWord.actions);
    else if (topic) reply(oneOf(topic.a), topic.actions ?? []);
    else reply(oneOf(script.fallback), script.fallbackActions);
    return true;
  });
  root.append(track, field);
  post("bot", script.greeting);
  return root;
}

/**
 * root      the loaded scene (needs desk_laptop_screen)
 * focusCam  the scene camera that looks at the laptop
 * script    content.js CHAT;  run (action) => void
 */
export function createChat({ THREE, root, focusCam, script, run, mobile }) {
  const screen = root.getObjectByName("desk_laptop_screen");
  if (!screen || !focusCam) {
    console.warn("[chat] the laptop screen is missing — the laptop keeps its picture");
    return null;
  }
  const panel = buildChat(script, run);
  if (mobile) {
    const sheet = sheetWith(panel, "chat-sheet");
    return {
      show(whenClosed) { sheet.show(whenClosed); },
      hide() { sheet.hide(); },
      resize() {}, render() {},
      get visible() { return sheet.visible; },
    };
  }
  const frame = screenFrame(THREE, screen, focusCam.getWorldPosition(new THREE.Vector3()));
  const pageHeight = Math.round(CHAT_PX * frame.height / frame.width);
  Object.assign(panel.style, {
    width: `${CHAT_PX}px`, height: `${pageHeight}px`,
    borderRadius: `${Math.round(CHAT_CORNER / frame.width * CHAT_PX)}px`,       // the panel's radius, in the page's px
  });
  const layer = cssLayer(panel, "layer chat-layer");
  layOnScreen(THREE, layer.object, frame, CHAT_PX);
  let up = false;
  return {
    show() { up = true; setClass(layer.dom, "open"); },
    hide() { up = false; setClass(layer.dom, "open", false); panel.querySelector("input")?.blur(); },
    render: layer.render,
    resize: layer.resize,
    get visible() { return up; },
  };
}

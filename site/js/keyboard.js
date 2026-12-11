// The retro keyboard on the desk, all of it live.
//   caps      one mesh of separate caps: while its key is held (typed on the visitor's keyboard or
//             clicked) a cap sinks, in the vertex shader, and the board's backlight flares up its sides
//   LCD       a small amber display painted on a canvas: it echoes the typing and answers a few words
//   knob      the master dimmer of every lamp: drag it, or scroll on it
//   buttons   sun up / sun down (a tenth of the light each; held, they repeat), sound, power
//   LEDs      power (green), lamps (amber), key sound (green when on)
// The clicks come from sound.js, panned to where the cap sits; they start switched off.
import * as THREE from "three";
import { islands } from "./islands.js";
import { deskSound } from "./sound.js";

const MAX_DOWN = 6, FLARE_SLOTS = 128;                   // caps sunk at once / caps the shader can flare
const KEY_STROKE = 0.0028, BUTTON_STROKE = 0.0018;       // m: how far a cap, or a round button, travels
const KNOB_SWEEP = Math.PI * 1.5;                        // the whole dimmer range is 270° of knob
const KEPT = 64, SHOWN = 18;                             // typed characters kept, and shown on the LCD
const IDLE = { text: "HI, I'M THE DESK", after: 5000 };  // what the LCD says once typing stops, and when
const NOTE_MS = 2200, LEVEL_MS = 1400, BLINK_MS = 500;   // a reply / a "LIGHT nn%" note on screen; the cursor's beat
const NOTCH = 0.05, SUN_STEP = 0.1;                      // the wheel's step on the knob / a sun button's step
const HOLD = { delay: 0.4, every: 0.15 };                // s: a sun button waits, then repeats
const DRAG_PER_PX = 0.004;                               // light per pixel dragged right or up on the knob
const PANS = { knob: 0.85, button: 0.8 };                // both are heard from the right end of the board
const BACKLIGHT = { tint: 0xff9a3c, lit: 1.2, darkRoom: 3.5, flare: 6.0, fade: 2.2, wall: 0.9, top: 0.3 };
const LCD = { w: 1024, h: 256, off: "#0b0602", glass: "#2e1604", rib: "#361b06", on: "#ffb02e", dim: "#7a4a12" };

// keys that write a character of their own: everything that is not a letter or a digit
const MARKS = { Space: " ", Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'",
  BracketLeft: "[", BracketRight: "]", Backslash: "\\", Backquote: "`" };
const FAMILY = /^Key([A-Z])$|^Digit(\d)$|^Numpad(\d)$/;
const writtenBy = (code) => FAMILY.exec(code)?.slice(1).find(Boolean) ?? MARKS[code] ?? null;

// what the LCD answers, read from the end of what was typed, in this order;
// LIGHTS and NIGHT act instead of answering (they clear the typing all the same)
const WORDS = [
  { word: "HIRE", reply: "SEND AN EMAIL!" }, { word: "HELLO", reply: "HEY THERE :)" }, { word: "SHALOM", reply: "HI TO YOU!" },
  { word: "WHO", reply: "THAT'S MY HUMAN" }, { word: "DESIGN", reply: "FORM AND FUNCTION" }, { word: "COFFEE", reply: "NO COFFEE HERE..." },
  { word: "404", reply: "NOTHING AT THAT ADDRESS" },
  { word: "LIGHTS", act: (desk) => desk.lamps() }, { word: "NIGHT", act: (desk) => desk.power() },
];

// the caps' shader, added after the baked light's (scene.js); `_key_id` is the cap's number on every vertex
const CAP_VERTEX = `
attribute float _key_id; uniform float kbDown[${MAX_DOWN}];
varying float vCap;
varying float vCapBase;`;
const CAP_SINK = (stroke) => `
vCap = _key_id;
vCapBase = position.y;
for ( int i = 0; i < ${MAX_DOWN}; i ++ ) {
  if ( abs( _key_id - kbDown[ i ] ) < 0.5 ) transformed.y -= ${stroke};
}`;
const CAP_FRAGMENT = `
uniform float kbFlare[${FLARE_SLOTS}];
uniform float kbGlow;
uniform vec2 kbWall;
uniform vec3 kbTint;
varying float vCap;
varying float vCapBase;`;
const CAP_LIGHT = `
{
  int cap = int( clamp( vCap + 0.5, 0.0, ${FLARE_SLOTS - 1}.0 ) );
  // light from under the cap catches its walls; the top of the cap stays matte
  vec3 upOnScreen = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  float sideways = 1.0 - abs( dot( normalize( normal ), upOnScreen ) );
  float wall = sideways * sideways * ( 1.0 - smoothstep( kbWall.x, kbWall.x + kbWall.y, vCapBase ) );
  totalEmissiveRadiance += kbTint * ( wall * ( kbGlow + kbFlare[ cap ] ) + ${BACKLIGHT.top.toFixed(2)} * kbFlare[ cap ] );
}`;

/** puts `glsl` in right after three.js's `#include <chunk>` line of a shader stage */
function afterInclude(shader, stage, chunk, glsl) {
  const include = `#include <${chunk}>`;
  shader[stage] = shader[stage].replace(include, `${include}\n${glsl}`);
}

/** the amber LCD: a canvas that becomes the mesh's glow */
function amberLcd(mesh) {
  const canvas = Object.assign(document.createElement("canvas"), { width: LCD.w, height: LCD.h });
  const pen = canvas.getContext("2d");
  const glow = new THREE.CanvasTexture(canvas);
  Object.assign(glow, { flipY: false, colorSpace: THREE.SRGBColorSpace });            // glTF's UV convention: no flip
  Object.assign(mesh.material, { emissiveMap: glow, needsUpdate: true });
  const type = `bold ${Math.round(LCD.h * 0.36)}px Consolas, "Courier New", monospace`;   // SHOWN characters and a cursor fit
  const left = LCD.w * 0.045;                                 // where the line starts
  const right = (meter) => LCD.w * (meter ? 0.62 : 0.955);    // where it ends: shorter while the meter is up

  function wipe(off) {
    pen.fillStyle = off ? LCD.off : LCD.glass;
    pen.fillRect(0, 0, LCD.w, LCD.h);
    if (off) return;
    pen.fillStyle = LCD.rib;
    for (let x = 0; x < LCD.w; x += 8) {                     // a rib every 8 px
      pen.fillRect(x, 0, 2, LCD.h);
    }
  }
  /** the line, centred vertically in its room; wider than the room, it crawls left and comes round again */
  function write(text, room, seconds) {
    pen.font = type; pen.textBaseline = "middle"; pen.fillStyle = LCD.on;
    const span = pen.measureText(text).width, lap = span + room * 0.4;
    const crawl = span > room ? (seconds * 140) % lap : 0;
    pen.save();
    pen.beginPath(); pen.rect(left, 0, room, LCD.h); pen.clip();
    pen.fillText(text, left - crawl, LCD.h / 2);
    if (crawl > 0) pen.fillText(text, left - crawl + lap, LCD.h / 2);       // the copy coming round behind it
    pen.restore();
  }
  /** the level meter at the right: ten segments, a `share` of them lit */
  function meter(share) {
    const w = (LCD.w * 0.31) / 10, lit = Math.round(share * 10);
    for (let i = 0; i < 10; i++) {
      pen.fillStyle = i < lit ? LCD.on : LCD.dim;
      pen.fillRect(LCD.w * 0.65 + i * w, LCD.h * 0.3, w * 0.7, LCD.h * 0.4);
    }
  }
  return ({ text = "", cursor = false, level = null, scroll = 0, off = false } = {}) => {
    wipe(off);
    if (!off) {
      write(text + (cursor ? "_" : ""), right(level !== null) - left, scroll);
      if (level !== null) meter(level);
    }
    glow.needsUpdate = true;
  };
}

/**
 * The caps. They are islands of one mesh; each gets a number here, in the order the layout lists
 * them, which the vertex shader reads to sink the cap and the fragment shader to light its walls.
 */
function keyField(mesh, THREE) {
  const geometry = mesh.geometry, material = mesh.material;
  const parts = islands(geometry);
  const sunk = { value: new Float32Array(MAX_DOWN).fill(-1) };      // the caps that are down; -1 is an empty slot
  const flash = { value: new Float32Array(FLARE_SLOTS) };           // each cap's flare, fading out
  const backlight = { value: BACKLIGHT.lit };
  // number the caps as the layout lists them: the row farthest back first, then left to right
  const centre = (island, axis) => parts.centre[island * 3 + axis];
  const order = Array.from({ length: parts.count }, (_, i) => i).sort((a, b) => centre(a, 2) - centre(b, 2) || centre(a, 0) - centre(b, 0));
  const number = new Int32Array(parts.count);
  order.forEach((island, n) => { number[island] = n; });
  const capOf = Float32Array.from(parts.id, (island) => number[island]);
  geometry.setAttribute("_key_id", new THREE.BufferAttribute(capOf, 1));

  // how wide each cap is, across the board: that places its sound
  const pos = geometry.getAttribute("position");
  const extent = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = extent.get(capOf[i]) ?? { lo: Infinity, hi: -Infinity };
    k.lo = Math.min(k.lo, pos.getX(i));
    k.hi = Math.max(k.hi, pos.getX(i));
    extent.set(capOf[i], k);
  }
  const spans = [...extent.values()];
  const unit = Math.min(...spans.map((k) => k.hi - k.lo));          // a 1u cap
  const boardLeft = Math.min(...spans.map((k) => k.lo)), boardRight = Math.max(...spans.map((k) => k.hi));
  let bottom = Infinity, top = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    bottom = Math.min(bottom, pos.getY(i));
    top = Math.max(top, pos.getY(i));
  }
  // the stroke is measured in the world; the shader moves vertices in the mesh's own units
  const stroke = (KEY_STROKE / mesh.getWorldScale(new THREE.Vector3()).y).toFixed(6);
  const wall = { value: new THREE.Vector2(bottom, (top - bottom) * BACKLIGHT.wall) };   // the lower band of a cap's sides
  const tint = { value: new THREE.Color(BACKLIGHT.tint) };

  // scene.js has already put the baked light on this material: it runs first, this adds to it
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.(shader, renderer);
    Object.assign(shader.uniforms, { kbDown: sunk, kbFlare: flash, kbGlow: backlight, kbWall: wall, kbTint: tint });
    afterInclude(shader, "vertexShader", "common", CAP_VERTEX);
    afterInclude(shader, "vertexShader", "begin_vertex", CAP_SINK(stroke));
    afterInclude(shader, "fragmentShader", "common", CAP_FRAGMENT);
    afterInclude(shader, "fragmentShader", "emissivemap_fragment", CAP_LIGHT);
  };
  material.customProgramCacheKey = () => "keyboard-keys";
  material.needsUpdate = true;                              // another shader: compile it afresh

  // a cap is down from the keyboard, from the pointer, or both
  const fromKeyboard = new Set();
  let fromPointer = -1;
  const sink = () => {
    const ids = [...fromKeyboard, ...(fromPointer >= 0 && !fromKeyboard.has(fromPointer) ? [fromPointer] : [])].slice(0, MAX_DOWN);
    sunk.value.fill(-1);
    ids.forEach((id, slot) => { sunk.value[slot] = id; });
  };
  return {
    count: parts.count,
    /** where a cap sits, for its sound: across the board, -1..1, and its width in key units */
    place(id) {
      const k = extent.get(id);
      if (!k) return { pan: 0, size: 1 };
      return { pan: ((k.lo + k.hi) / 2 - boardLeft) / (boardRight - boardLeft) * 2 - 1, size: (k.hi - k.lo) / unit };
    },
    flare(id) { if (id >= 0 && id < FLARE_SLOTS) flash.value[id] = BACKLIGHT.flare; },
    /** the backlight eases to its level (none asleep, more with the lamps out) while every flare dies out */
    updateGlow(dt, awake, lampsLit) {
      const wanted = !awake ? 0 : lampsLit ? BACKLIGHT.lit : BACKLIGHT.darkRoom;
      backlight.value += (wanted - backlight.value) * Math.min(1, dt * 4);
      for (let i = 0; i < flash.value.length; i++) if (flash.value[i] > 0) flash.value[i] = Math.max(0, flash.value[i] - dt * BACKLIGHT.fade);
    },
    idAt(hit) { const attr = geometry.getAttribute("_key_id"); return attr && hit.face ? attr.getX(hit.face.a) : -1; },
    down(id) { fromKeyboard.add(id); sink(); },
    up(id) { fromKeyboard.delete(id); sink(); },
    pointerDown(id) { fromPointer = id; sink(); },
    pointerUp() { fromPointer = -1; sink(); },
    clear() { fromKeyboard.clear(); fromPointer = -1; sink(); },
  };
}

/** the three status LEDs; each keeps its own material so this file alone switches it */
function statusLeds(root) {
  const own = (name) => { const node = root.getObjectByName(name); if (!node) return null; node.material = node.material.clone(); return node.material; };
  const lookOf = (m) => m && { colour: m.emissive.clone(), strength: Math.max(m.emissiveIntensity, 1) };   // lit, as the model made it
  const [power, lamps, sound] = ["desk_keyboard_led_0", "desk_keyboard_led_1", "desk_keyboard_led_2"].map((name) => ({ m: own(name), look: null }));
  power.look = lookOf(power.m);
  lamps.look = lookOf(lamps.m);
  sound.look = { colour: new THREE.Color(0.25, 1.0, 0.4), strength: 1 };              // its own green: the model has it off
  const show = (led, on) => { if (led.m && led.look) { led.m.emissive.copy(led.look.colour); led.m.emissiveIntensity = on ? led.look.strength : 0; } };
  return ({ power: powerOn, lamps: lampsOn, sound: soundOn }) => {
    show(power, powerOn);
    show(lamps, lampsOn);
    show(sound, soundOn);
  };
}

/** `node`, or the first of its ancestors, whose name `wanted` accepts; null when none does */
function ancestor(node, wanted) {
  for (let n = node; n; n = n.parent) {
    if (wanted(n.name)) return n;
  }
  return null;
}

/**
 * root     the loaded scene
 * actions  what the page lets the board do to the lamps: anyLampOn, setAllLamps, getDimmer, setDimmer, sleep
 * view     the page's view (view.js): the keys take the pointer only in the keyboard's close-up
 * pick     (event) => the ray hit under the pointer
 * Returns null when the scene has no keys.
 */
export function setupKeyboard({ THREE, root, actions, view, pick }) {
  const node = (name) => root.getObjectByName(name);
  const caps = node("desk_keyboard_keys");
  const knob = node("desk_keyboard_knob");
  const buttons = {};                                     // the round buttons, by their pivot's name
  for (const action of ["brighter", "dimmer", "sound", "power"]) {
    const pivot = node(`desk_keyboard_btn_${action}`), body = node(`desk_keyboard_btn_${action}_body`);
    if (pivot && body) buttons[pivot.name] = { body, rest: body.position.clone(), t: 0, action };
  }
  if (!caps || !caps.userData.codes) {
    console.warn("[keyboard] the keys are missing — the keyboard stays still");
    return null;
  }
  const codes = caps.userData.codes;                      // each cap's KeyboardEvent.code, in the layout's order
  const keys = keyField(caps, THREE);
  const screen = node("desk_keyboard_lcd");
  const paint = screen ? amberLcd(screen) : () => {};
  const state = {
    typed: "", lastTyped: 0,                              // what was typed, and when the last character came
    message: null, messageUntil: 0, bar: null,            // the note on the LCD, how long it stays, its level meter
    sound: false, asleep: false,                           // key clicks switched on; the board put to sleep
    knobDrag: null, held: null,                           // a knob being dragged / a sun button held down
    scroll: 0, pointerKey: -1,                            // seconds of drawing so far / the cap under the pointer
  };
  const paintLeds = statusLeds(root);
  const knobRest = knob?.quaternion.clone() ?? null;
  const knobAxis = new THREE.Vector3(0, 1, 0);

  const say = (text, { level = null, ms = NOTE_MS } = {}) =>
    Object.assign(state, { message: text, bar: level, messageUntil: performance.now() + ms, scroll: 0 });
  // what the typed words and the round buttons both do
  const desk = {
    lamps() {
      const lit = actions.anyLampOn() ? 0 : 1;             // the other way round from where they are
      actions.setAllLamps(lit);
      say(lit ? "LIGHTS ON" : "LIGHTS OFF");
    },
    power() {
      const asleep = (state.asleep = !state.asleep);
      actions.sleep(asleep);
      if (!asleep) say("WELCOME BACK");
    },
  };

  /** the last word typed may be one the LCD knows: it answers, or acts; the typing starts over */
  const answer = () => {
    const word = WORDS.find((w) => state.typed.endsWith(w.word));
    if (!word) return;
    word.act?.(desk);
    if (word.reply) say(word.reply);
    state.typed = "";
  };
  const addChar = (ch) => {
    if (state.asleep) return;                               // asleep: the keys are dead
    Object.assign(state, { typed: (state.typed + ch).slice(-KEPT), lastTyped: performance.now(), message: null });
    answer();
  };
  /** the keys that do not write a character */
  const edit = (code) => {
    if (code === "Backspace") { state.typed = state.typed.slice(0, -1); state.lastTyped = Datestamp(); return; }
    if (["Enter", "NumpadEnter", "Escape"].includes(code)) { state.typed = ""; return; }
    const ch = writtenBy(code);
    if (ch !== null) addChar(ch);
  };
  /** a cap goes down (or comes back up): a click when the sound is on, and a flare on the way down */
  const strike = (id, release = false) => {
    if (id < 0) return;
    if (!release) keys.flare(id);
    if (state.sound) deskSound.key({ ...keys.place(id), up: release });
  };

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  /** turns the dimmer to `v`: the LCD notes the level, and the knob clicks when it crossed a notch */
  const setDimmer = (v) => {
    const was = actions.getDimmer();
    actions.setDimmer(clamp01(v));
    const now = actions.getDimmer();
    say(`LIGHT ${Math.round(now * 100)}%`, { level: now, ms: LEVEL_MS });
    if (state.sound && Math.round(was / NOTCH) !== Math.round(now / NOTCH)) deskSound.detent({ pan: PANS.knob });
  };
  /** a sun button: a tenth of light; brightening in a dark room switches the lamps back on first */
  const stepLight = (sign) => {
    const now = actions.getDimmer();
    if (sign > 0 && !actions.anyLampOn()) {                 // brightening a dark room: the lamps come on first
      actions.setAllLamps(1);                               // the room was dark
      setDimmer(Math.max(now, SUN_STEP));
      return;
    }
    setDimmer(Math.round((now + sign * SUN_STEP) / SUN_STEP) * SUN_STEP);
  };
  const press = { brighter: () => stepLight(+1), dimmer: () => stepLight(-1), power: () => desk.power() };
  press.sound = () => { state.sound = !state.sound; say(state.sound ? "SOUND ON" : "SOUND OFF"); };
  const HOLDS = ["brighter", "dimmer"];                    // the two sun buttons repeat while held
  function pushButton(b) {
    b.t = 1;
    if (state.sound || b.action === "sound") deskSound.button({ pan: PANS.button });   // its own click is how it is found
    if (state.asleep && b.action !== "power") return;                                 // asleep, only power answers
    press[b.action]?.();
    if (HOLDS.includes(b.action)) state.held = { entry: b, wait: HOLD.delay };
  }

  // the visitor's own keyboard
  addEventListener("keydown", (event) => {
    const typingElsewhere = event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey;
    if (typingElsewhere) return;
    const id = codes.indexOf(event.code);
    if (id !== -1) keys.down(id);
    if (event.repeat) return;
    strike(id);
    if (event.key.length === 1) addChar(event.key.toUpperCase()); else edit(event.code);
  });
  addEventListener("keyup", (event) => {
    const id = codes.indexOf(event.code);
    if (id < 0) return;
    keys.up(id);
    strike(id, true);
  });
  addEventListener("blur", () => keys.clear());             // a key held while the tab loses focus would never come back

  const atKeyboard = () => view.focused === "desk_keyboard";
  const under = (e) => pick(e);                            // what the pointer is on
  const Datestamp = performance.now.bind(performance);      // the clock every "when" is read from
  const hitButton = (object) => ancestor(object, (name) => buttons[name]);
  const hitKnob = (object) => !!knob && !!ancestor(object, (name) => name === knob.name);
  /** the knob follows the dimmer: at rest it is full light, and it turns left as the light goes down */
  const turnKnob = () => knob?.quaternion.copy(knobRest).multiply(new THREE.Quaternion().setFromAxisAngle(knobAxis, -(actions.getDimmer() - 1) * KNOB_SWEEP));
  function repeatHeld(dt) {
    const held = state.held;
    if (!held) return;
    held.entry.t = 1;                                     // it stays down for as long as it repeats
    held.wait -= dt;
    if (held.wait > 0) return;
    held.wait += HOLD.every;
    if (state.asleep) state.held = null; else press[held.entry.action]?.();
  }
  function springBack(dt) {
    for (const button of Object.values(buttons)) {
      if (!(button.t > 0)) continue;
      button.t = Math.max(0, button.t - dt * 6);
      const depth = Math.sin(Math.min(1, button.t) * Math.PI / 2) * BUTTON_STROKE;  // the press eases out of a cap's stroke
      button.body.position.copy(button.rest).add(new THREE.Vector3(0, -depth, 0).applyQuaternion(button.body.quaternion));
    }
  }
  /** what the LCD shows this frame: nothing asleep, the note, the typing, or the idle line */
  function show(now) {
    if (state.asleep) { paint({ off: true }); return; }
    if (state.message && now < state.messageUntil) { paint({ text: state.message, level: state.bar, scroll: state.scroll }); return; }
    state.message = undefined;
    const typing = state.typed && now - state.lastTyped < IDLE.after;
    state.typed = typing ? state.typed : "";
    const cursor = Math.floor(now / BLINK_MS) % 2 === 0;
    paint(typing ? { text: state.typed.slice(-SHOWN), cursor } : { text: IDLE.text, cursor, scroll: state.scroll });
  }

  return {
    keys,
    state,                                       // for tests: what the display shows, whether it is asleep
    /** does the press land on a cap, a button or the knob? only once the camera is at the keyboard */
    takes(e) {
      if (!atKeyboard()) return false;
      const hit = under(e);
      return !!hit && (hit.object === caps || !!hitButton(hit.object) || hitKnob(hit.object));
    },
    pointerDown(e) {
      const hit = under(e);
      if (!hit) return;
      if (hit.object === caps) {
        const cap = keys.idAt(hit);
        if (cap < 0) return;
        keys.pointerDown(cap);
        strike(cap);
        state.pointerKey = cap;
        edit(codes[id]);
        return;
      }
      const button = hitButton(hit.object);
      if (button) { pushButton(buttons[button.name]); return; }
      if (hitKnob(hit.object)) state.knobDrag = { x: e.clientX, y: e.clientY, start: actions.getDimmer() };
    },
    pointerMove(e) {
      const drag = state.knobDrag;
      if (!drag) return;
      setDimmer(drag.start + ((e.clientX - drag.x) - (e.clientY - drag.y)) * DRAG_PER_PX);
    },
    pointerUp() {
      const held = state.pointerKey;
      if (held >= 0) strike(held, true);
      keys.pointerUp();
      Object.assign(state, { pointerKey: -1, knobDrag: null, held: null });
    },
    /** the wheel over the knob turns it */
    wheel(e) {
      if (!atKeyboard()) return false;
      const hit = under(e);
      if (!hit || !hitKnob(hit.object)) return false;
      setDimmer(actions.getDimmer() - Math.sign(e.deltaY) * NOTCH);
      return true;
    },
    update(dt) {
      const clock = performance.now();
      state.scroll += dt;
      turnKnob();
      repeatHeld(dt);
      springBack(dt);
      const lampsOn = actions.anyLampOn();
      paintLeds({ power: !state.asleep, lamps: !state.asleep && lampsOn, sound: !state.asleep && state.sound });
      keys.updateGlow(dt, !state.asleep, lampsOn);
      show(clock);
    },
  };
}

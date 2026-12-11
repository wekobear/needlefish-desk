// Small machines on the desk that are there to be played with.
//   blinds    the slats tilt over on a click; while they turn, the room's light cross-fades from
//             the map that was baked with them open to the one baked with them shut
//   shadows   a soft dark patch under everything that lifts, flips or slides after baking
//   cat       Tom's ribs rise and fall; a click starts a purr and the breathing quickens
//   mouse     the desk mouse copies the visitor's pointer: position, both buttons, the wheel
//   guitar    a sweep of the mouse rings the open strings; in the close-up a tap rings the nearest
//   pegboard  the game pad rocks and blinks, the key bunch swings, and the photos can be moved
import * as THREE from "three";
import { islands } from "./islands.js";
import { deskSound } from "./sound.js";

const TILT_SPEED = 2.2;                   // how fast the slats settle, per second

/** the blinds, switched by a click anywhere on them */
export function setupBlinds({ THREE, root, lighting }) {
  const slats = root.getObjectByName("room_blinds_slats");
  if (!slats) { console.warn("[blinds] no slats in the scene: the blinds do not move"); return null; }
  // every vertex is told where the middle of its own slat is, so that each can be turned about it
  const pieces = islands(slats.geometry);
  const mid = new Float32Array(pieces.id.length * 3);
  pieces.id.forEach((piece, vertex) => mid.set(pieces.centre.subarray(piece * 3, piece * 3 + 3), vertex * 3));
  slats.geometry.setAttribute("slatMid", new THREE.BufferAttribute(mid, 3));
  const opened = slats.userData.tilt_open ?? 22, shut = slats.userData.tilt_closed ?? 80;   // degrees, as modelled
  const slant = { value: 0 };
  const lightBefore = slats.material.onBeforeCompile;       // scene.js has already laid its patch on this material
  slats.material.onBeforeCompile = (shader, renderer) => {
    lightBefore?.(shader, renderer);
    shader.uniforms.slatSlant = slant;
    // each slat lies along Z, so turning it is a rotation of its X and Y only
    const declarations = "attribute vec3 slatMid;\nuniform float slatSlant;\n"
      + "vec2 slantTurn(vec2 p) { float c = cos(slatSlant), s = sin(slatSlant); return mat2(c, s, -s, c) * p; }";
    const turned = "transformed = slatMid + vec3(slantTurn(transformed.xy - slatMid.xy), transformed.z - slatMid.z);";
    const sew = (cloth, seam, stitch) => cloth.replace(seam, `${seam}\n${stitch}`);
    shader.vertexShader = sew(sew(sew(shader.vertexShader, "#include <common>", declarations),
      "#include <beginnormal_vertex>", "objectNormal.xy = slantTurn(objectNormal.xy);"),
    "#include <begin_vertex>", turned);
  };
  slats.material.customProgramCacheKey = () => "slats-that-tilt";
  slats.material.needsUpdate = true;
  // The slats leave gaps a click could fall through, so a see-through box the size of the whole
  // blind stands in for them when picking. Its name begins like the blinds', which is how main.js
  // recognises it.
  slats.geometry.computeBoundingBox();
  const room = slats.geometry.boundingBox.clone().applyMatrix4(slats.matrixWorld);
  const thick = room.getSize(new THREE.Vector3());
  const catcher = new THREE.Mesh(new THREE.BoxGeometry(thick.x, thick.y, thick.z), new THREE.MeshBasicMaterial({ visible: false }));
  catcher.name = "room_blinds";
  catcher.position.copy(room.getCenter(new THREE.Vector3()));
  root.add(catcher);

  let wish = 0;                            // 0: open, 1: shut
  let mix = 0;                             // 0..1 along the turn
  const layers = lighting.weights.value;
  const day = lighting.layers.indexOf("base"), dusk = lighting.layers.indexOf("closed");
  return {
    toggle() { wish = 1 - wish; },
    get closed() { return wish === 1; },
    update(dt) {
      mix += (wish - mix) * Math.min(1, dt * TILT_SPEED);
      if (Math.abs(wish - mix) < 1e-4) mix = wish;
      const smooth = mix * mix * (3 - 2 * mix);             // slow at both ends, as a wand is
      slant.value = THREE.MathUtils.degToRad((shut - opened) * smooth);
      layers[day] = 1 - smooth;
      layers[dusk] = smooth;
    },
  };
}

const EDGE = 0.16;                         // of the patch's side that is blur
const DARK = 0.42;                         // black at full lamp light
const OFF_THE_SURFACE = 0.0006;            // m: keeps the patch from fighting the surface it lies on

/** a white rounded square on black, blurred at the rim: the shape of every contact shadow */
function blurredSquare() {
  const side = 256, sheet = document.createElement("canvas");
  sheet.width = side; sheet.height = side;
  const brush = sheet.getContext("2d");
  const margin = side * EDGE;
  brush.fillStyle = "#000";
  brush.fillRect(0, 0, side, side);
  brush.filter = `blur(${Math.round(margin * 0.45)}px)`;
  brush.fillStyle = "#fff";
  brush.beginPath();
  brush.roundRect(margin, margin, side - margin * 2, side - margin * 2, side * 0.04);
  brush.fill();
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.NoColorSpace;
  return map;
}

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

/** how big the thing is along the pivot's own x, y and z, and where its middle is, all in that frame */
function sizeInOwnFrame(THREE, pivot) {
  pivot.updateWorldMatrix(true, true);
  const toOwn = pivot.matrixWorld.clone().invert();
  const bounds = new THREE.Box3(), corner = new THREE.Vector3(), place = new THREE.Matrix4();
  pivot.traverse((child) => {
    if (!child.isMesh) return;
    const positions = child.geometry.getAttribute("position");
    place.copy(toOwn).multiply(child.matrixWorld);
    for (let i = 0; i < positions.count; i++) bounds.expandByPoint(corner.fromBufferAttribute(positions, i).applyMatrix4(place));
  });
  return { middle: bounds.getCenter(new THREE.Vector3()), side: bounds.getSize(new THREE.Vector3()) };
}

/**
 * Shadows for the parts that move after baking (their baked shadow was left out on purpose).
 * Each is one soft dark quad as wide and as long as the part, lying on whatever the part rests
 * on. It turns with the part, thins out as the part lifts, and dims with the lamps.
 */
export function createContactShadows({ THREE, scene, root, movers, lightLevel }) {
  const map = blurredSquare();
  const under = movers.map(({ name, fadeAt = 0.03 }) => {
    const mover = root.getObjectByName(name);
    if (!mover) { console.warn(`[shadows] nothing called ${name}`); return null; }
    const { middle, side } = sizeInOwnFrame(THREE, mover);
    const solid = 1 / (1 - 2 * EDGE);                       // the blurred rim is extra: the solid part matches the part
    const upright = AXES.map((axis) => Math.abs(axis.transformDirection(mover.matrixWorld).y));   // which of its axes points up
    const tall = upright.indexOf(Math.max(...upright));
    const lying = [0, 1, 2].filter((i) => i !== tall).sort((i, j) => side.getComponent(j) - side.getComponent(i));   // longest flat axis first
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(side.getComponent(lying[0]) * solid, side.getComponent(lying[1]) * solid),
      new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: map, transparent: true, depthWrite: false, toneMapped: false }));
    quad.renderOrder = 1;                                   // after the scene, before the interface
    scene.add(quad);
    const floor = new THREE.Box3().setFromObject(mover).min.y;
    return { mover, quad, middle, across: lying[0], fadeAt, restHeight: middle.clone().applyMatrix4(mover.matrixWorld).y, floor: floor + OFF_THE_SURFACE };
  }).filter(Boolean);

  const middle = new THREE.Vector3(), wide = new THREE.Vector3(), flat = new THREE.Quaternion().setFromAxisAngle(AXES[0], -Math.PI / 2);
  const yaw = new THREE.Quaternion();
  return {
    update() {
      const strength = 0.35 + 0.65 * lightLevel();
      for (const s of under) {
        const frame = s.mover.matrixWorld;
        middle.copy(s.middle).applyMatrix4(frame);
        wide.copy(AXES[s.across]).transformDirection(frame);   // the shadow follows a part that is turned on the spot
        wide.y = 0;
        if (wide.lengthSq() < 1e-6) wide.set(1, 0, 0);
        s.quad.position.set(middle.x, s.floor, middle.z);
        s.quad.quaternion.copy(yaw.setFromAxisAngle(AXES[1], Math.atan2(-wide.z, wide.x))).multiply(flat);
        const risen = Math.max(0, middle.y - s.restHeight);
        s.quad.material.opacity = DARK * Math.max(0, 1 - risen / s.fadeAt) * strength;
      }
    },
  };
}

const PURR_LASTS = 4.5;                    // s
const BREATH = { calm: 3.6, purring: 2.4, calmRise: 0.011, purringRise: 0.016 };   // s a breath; how far the flank moves

/** Tom, on the chair: his flank rises and falls, quicker while he purrs */
export function setupCat(root) {
  const ribs = root.getObjectByName("cat_body");
  let purring = 0, lung = 0;
  return {
    purr() {
      deskSound.purr({ seconds: PURR_LASTS });
      purring = performance.now() + PURR_LASTS * 1000;
    },
    update(dt) {
      if (!ribs) return;
      const quick = performance.now() < purring;
      lung = (lung + dt / (quick ? BREATH.purring : BREATH.calm)) % 1;     // one breath is one turn
      const rise = Math.sin(lung * Math.PI * 2) * (quick ? BREATH.purringRise : BREATH.calmRise);
      ribs.scale.set(1 + rise * 0.5, 1 + rise, 1 + rise * 0.5);          // the flank (y) moves most, the rest follows
    },
  };
}

// how far the desk mouse may travel from where it was put, in metres, in its own frame
const ROAM = { toTheLeft: 0.026, toTheRight: 0.036, away: 0.035, towards: 0.05 };
const MOUSE = { swing: 0.6, follow: 14, press: 0.0015, roll: 0.0026 };   // rad per metre; 1/s; m a button goes down; rad a wheel pixel turns

/** the desk mouse as a mirror of the visitor's: the pointer's place on the page is its place on
 *  the mat, and its buttons and wheel do what the real ones do */
export function setupMouse({ THREE, model }) {
  const mouse = model.getObjectByName("desk_mouse");
  if (!mouse) return { update() {} };
  const home = { at: mouse.position.clone(), facing: mouse.quaternion.clone() };
  const sideways = new THREE.Vector3(1, 0, 0).applyQuaternion(home.facing);
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(home.facing);   // out of the screen, towards the visitor
  const capUp = new THREE.Vector3(0, 1, 0), capX = new THREE.Vector3(1, 0, 0);
  const clicked = ["left", "right"].flatMap((side) => {
    const piece = model.getObjectByName(`desk_mouse_${side}`);
    return piece ? [{ piece, home: piece.position.clone(), pressed: false, sink: 0 }] : [];
  });
  const wheel = model.getObjectByName("desk_mouse_wheel");
  const wheelHome = wheel?.quaternion.clone();
  const pointer = { x: 0, y: 0 }, where = { x: 0, y: 0 };
  let spun = 0, turning = 0;
  const fromAMouse = (e) => e.pointerType === "mouse";
  // These listeners watch everywhere: the view and the interface stop some of the events for themselves.
  addEventListener("pointermove", (e) => {
    if (!fromAMouse(e)) return;
    const across = (e.clientX / innerWidth) * 2 - 1, down = (e.clientY / innerHeight) * 2 - 1;   // -1 … 1, y downwards
    pointer.x = across < 0 ? across * ROAM.toTheLeft : across * ROAM.toTheRight;
    pointer.y = down < 0 ? down * ROAM.away : down * ROAM.towards;
  });
  const setPressed = (e, isDown) => {
    if (!fromAMouse(e)) return;
    const finger = clicked[e.button === 2 ? 1 : e.button === 0 ? 0 : -1];
    if (finger) finger.pressed = isDown;
  };
  addEventListener("pointerdown", (e) => setPressed(e, true), true);
  addEventListener("pointerup", (e) => setPressed(e, false), true);
  addEventListener("blur", () => clicked.forEach((c) => { c.pressed = false; }));       // a button let go outside the window
  addEventListener("wheel", (e) => { spun += e.deltaY * MOUSE.roll; }, { passive: true, capture: true });
  const shift = new THREE.Vector3(), dip = new THREE.Vector3(), heading = new THREE.Quaternion(), rolling = new THREE.Quaternion();
  return {
    update(dt) {
      const catchUp = 1 - Math.exp(-MOUSE.follow * dt);
      where.x += (pointer.x - where.x) * catchUp;
      where.y += (pointer.y - where.y) * catchUp;
      shift.copy(sideways).multiplyScalar(where.x).addScaledVector(forward, where.y);
      mouse.position.copy(home.at).add(shift);
      mouse.quaternion.copy(home.facing).premultiply(heading.setFromAxisAngle(capUp, -where.x * MOUSE.swing));   // a hand turns as it slides
      for (const c of clicked) {
        c.sink += ((c.pressed ? MOUSE.press : 0) - c.sink) * Math.min(1, dt * 30);
        c.piece.position.copy(c.home).add(dip.set(0, -c.sink, 0));
      }
      if (wheel) {                                        // scrolled down, the top of the wheel rolls back under the palm
        turning += (spun - turning) * Math.min(1, dt * 12);
        wheel.quaternion.copy(wheelHome).multiply(rolling.setFromAxisAngle(capX, turning));
      }
    },
  };
}

const STRING_COUNT = 6;
const AGAIN_AFTER = 45;                    // ms before the same string rings again
const SWIFT = 2.5;                         // screen px a ms: a sweep this fast rings at full strength
const NEAR = 22;                           // screen px: a tap this close to a string rings it
const WOBBLE = { widest: 0.0011, dieOut: 3.2, still: 0.00002 };   // metres the middle of a string swings; how it fades; when it has stopped

/** do the lines a-b and c-d share a point? If so, how far along a-b (0 at a, 1 at b); else null */
function meet(a, b, c, d) {
  const r = { x: b.x - a.x, y: b.y - a.y }, t = { x: d.x - c.x, y: d.y - c.y };
  const rxt = r.x * t.y - r.y * t.x;      // zero when they run side by side
  if (Math.abs(rxt) < 1e-9) return null;
  const gap = { x: c.x - a.x, y: c.y - a.y };
  const alongAB = (gap.x * t.y - gap.y * t.x) / rxt, alongCD = (gap.x * r.y - gap.y * r.x) / rxt;
  return alongAB >= 0 && alongAB <= 1 && alongCD >= 0 && alongCD <= 1 ? alongAB : null;
}
const reach = (point, from, to) => {       // screen px from `point` to the stretch from–to
  const run = { x: to.x - from.x, y: to.y - from.y };
  const squared = run.x * run.x + run.y * run.y;
  const part = squared ? THREE.MathUtils.clamp(((point.x - from.x) * run.x + (point.y - from.y) * run.y) / squared, 0, 1) : 0;
  return Math.hypot(point.x - (from.x + part * run.x), point.y - (from.y + part * run.y));
};

/**
 * The guitar leaning in the corner can be played. Each string is a straight tube, so its ends are
 * known; where they are on screen is worked out afresh for every move, so the view may be anywhere.
 */
export function setupGuitar({ THREE, root, camera, pick, isBlocked }) {
  const guitar = root.getObjectByName("guitar");
  if (!guitar) { console.warn("[guitar] there is no guitar in the scene: nothing to play"); return null; }
  root.updateWorldMatrix(true, true);
  const wires = [];
  for (let n = 0; n < STRING_COUNT; n++) {
    const named = root.getObjectByName(`guitar_string_${n}`);
    const tube = named?.isMesh ? named : named?.getObjectByProperty("isMesh", true);
    if (!tube) { console.warn(`[guitar] string ${n} is not in the scene: the guitar stays quiet`); return null; }
    tube.geometry.computeBoundingBox();
    const { boundingBox: bounds } = tube.geometry;
    const length = bounds.getSize(new THREE.Vector3()), heart = bounds.getCenter(new THREE.Vector3());
    const runs = ["x", "y", "z"].reduce((best, axis) => (length[axis] > length[best] ? axis : best));
    const either = new THREE.Vector3().setComponent("xyz".indexOf(runs), 1);   // a unit vector along the long axis
    const top = heart.clone().addScaledVector(either, length[runs] / 2).applyMatrix4(tube.matrixWorld);
    const foot = heart.clone().addScaledVector(either, -length[runs] / 2).applyMatrix4(tube.matrixWorld);
    const along = foot.clone().sub(top).normalize();
    const over = new THREE.Vector3(1, 0, 0).transformDirection(tube.matrixWorld);     // across the neck, as the guitar is built
    over.addScaledVector(along, -over.dot(along)).normalize();
    const intoTube = new THREE.Matrix3().setFromMatrix4(tube.matrixWorld).invert();
    const positions = tube.geometry.getAttribute("position"), dot = new THREE.Vector3(), seen = new THREE.Vector3();
    const still = new Float32Array(positions.count * 3), arch = new Float32Array(positions.count);
    for (let vertex = 0; vertex < positions.count; vertex++) {
      dot.fromBufferAttribute(positions, vertex);
      dot.toArray(still, vertex * 3);
      seen.copy(dot).applyMatrix4(tube.matrixWorld);
      arch[vertex] = Math.sin(Math.PI * THREE.MathUtils.clamp(seen.sub(top).dot(along) / top.distanceTo(foot), 0, 1));   // 0 at the ends, 1 in the middle
    }
    tube.geometry.setAttribute("position", new THREE.BufferAttribute(still.slice(), 3));
    wires.push({ tube, top, foot, nudge: over.applyMatrix3(intoTube), arch, still, swing: 0, rang: 0 });
  }
  const toScreen = (world) => { const p = world.clone().project(camera); return { x: (p.x + 1) * innerWidth / 2, y: (1 - p.y) * innerHeight / 2, near: p.z < 1 }; };
  const endsOnScreen = () => { camera.updateWorldMatrix(true, false); return wires.map((w) => [toScreen(w.top), toScreen(w.foot)]); };
  const onGuitar = (x, y) => {
    for (let found = pick({ clientX: x, clientY: y })?.object; found; found = found.parent) if (found === guitar) return true;
    return false;
  };
  const ring = (n, force, x) => {
    const w = wires[n], time = performance.now();
    if (time - w.rang < AGAIN_AFTER) return;                // a pointer trembling on a string is not a second pluck
    w.rang = time;
    w.swing = WOBBLE.widest * (0.4 + 0.6 * force);
    deskSound.pluck({ string: n, strength: force, pan: (x / innerWidth) * 2 - 1 });
  };
  let earlier = null;
  return {
    /** the pointer moved with no button held: ring every string the move passed, in that order */
    move(e) {
      const time = performance.now(), now = { x: e.clientX, y: e.clientY, time };
      const was = earlier;
      earlier = now;
      if (!was || time - was.time > 120) return;            // back after a pause: not one sweep
      const force = Math.min(1, Math.hypot(now.x - was.x, now.y - was.y) / Math.max(1, time - was.time) / SWIFT);
      endsOnScreen()
        .map(([from, to], n) => ({ n, at: from.near && to.near ? meet(was, now, from, to) : null }))
        .filter((h) => h.at !== null)
        .sort((h, k) => h.at - k.at)
        .forEach(({ n, at }) => {
          const x = was.x + (now.x - was.x) * at, y = was.y + (now.y - was.y) * at;
          if (!isBlocked() && onGuitar(x, y)) ring(n, force, x);
        });
    },
    /** the pointer is gone or the view is flying: the next move begins a new sweep */
    lift() { earlier = null; },
    /** a tap in the close-up rings the string nearest the finger; true if one was near enough */
    tap(e) {
      const finger = { x: e.clientX, y: e.clientY };
      let chosen = -1, best = NEAR;
      endsOnScreen().forEach(([from, to], n) => { const away = reach(finger, from, to); if (away < best) { best = away; chosen = n; } });
      if (chosen < 0) return false;
      ring(chosen, 0.7, finger.x);
      return true;
    },
    update(dt) {
      for (const w of wires) {
        if (!w.swing) continue;
        w.swing *= Math.exp(-WOBBLE.dieOut * dt);
        if (w.swing < WOBBLE.still) w.swing = 0;
        // it moves far faster than frames arrive, so every frame shows it somewhere else along its swing
        const side = w.swing * (Math.random() * 2 - 1);
        const floats = w.tube.geometry.getAttribute("position").array;
        for (let vertex = 0; vertex < w.arch.length; vertex++) {
          const by = side * w.arch[vertex];
          floats[vertex * 3] = w.still[vertex * 3] + w.nudge.x * by;
          floats[vertex * 3 + 1] = w.still[vertex * 3 + 1] + w.nudge.y * by;
          floats[vertex * 3 + 2] = w.still[vertex * 3 + 2] + w.nudge.z * by;
        }
        w.tube.geometry.getAttribute("position").needsUpdate = true;
      }
    },
  };
}

const SHEETS = ["wall_pegboard_poster", "wall_pegboard_polaroid_1", "wall_pegboard_polaroid_2", "wall_pegboard_polaroid_3"];
const STACK = 0.0025;                      // m a paper is lifted above the one under it
const HELD_ABOVE = 0.006;                  // m off the board while it is carried
const KEEP = "desk_pegboard_v1";           // where each visitor's arrangement is kept
const EDGE_KEEP_IN = 0.004;                // m of board left clear around a paper
const FLUTTER = { bySpeed: 0.9, most: 0.14, settle: 9 };    // rad per m of a sideways drag; the most it hangs; how fast it hangs still
const NOCK = { gamepad: [0.17, 2.6, 1.7], hook: [0.22, 2.0, 1.25], bunch: [0.5, 1.5, 1.05] };   // radians, fading per s, swings a second
const BUNCH_BEHIND = 0.12;                 // s: the bunch on the ring answers that late
const PAD = { dip: 0.0012, rounds: ["a", "b", "x", "y"], between: 0.11, for: 0.08 };   // m each face button goes down; seconds between, and for, a press
const LAMP = { flashes: 8, while: 1.3 };  // the game pad's lamp blinks so many times a second, for so long

/** lets `node` be turned about `axis` (given in the world) through its own origin; returns angle → turn */
function hanger(THREE, node, axis) {
  const asModelled = node?.quaternion.clone();
  if (!asModelled) return null;
  const seenFromParent = node.parent.getWorldQuaternion(new THREE.Quaternion());
  const own = axis.clone().applyQuaternion(seenFromParent.invert()).normalize();
  const one = new THREE.Quaternion();
  return (angle) => node.quaternion.copy(one.setFromAxisAngle(own, angle).multiply(asModelled));
}
const damped = ([size, fade, frequency], since) => (since < 0 ? 0 : size * Math.exp(-fade * since) * Math.sin(2 * Math.PI * frequency * since));
const readLayout = () => { try { return JSON.parse(localStorage.getItem(KEEP)) ?? {}; } catch { return {}; } };
const writeLayout = (layout) => { try { localStorage.setItem(KEEP, JSON.stringify(layout)); } catch { /* no storage to keep it in */ } };

/**
 * The pegboard on the left wall. Its face looks into the room along +X.
 *  gamepad  a click tilts it on its two pegs, its face buttons go down one by one, its lamp
 *           blinks, and a short tune plays
 *  keys     a click sets the carabiner swinging on its hook; the bunch on the ring follows behind
 *  papers   in the close-up the photos are carried about the board: the one held lifts and hangs
 *           back from the hand's motion, then drops on top with a click and stays. Kept per visitor.
 */
export function setupPegboard({ THREE, model, camera }) {
  const steel = model.getObjectByName("wall_pegboard_board");
  if (!steel) return null;
  model.updateWorldMatrix(true, true);
  const face = new THREE.Vector3(1, 0, 0);                  // out of the board, into the room
  const field = new THREE.Box3().setFromObject(model.getObjectByName("wall_pegboard"));
  const prize = model.getObjectByName("wall_award_gold");    // the photos are not to cover the awards' little shelf
  if (prize) field.min.y = Math.max(field.min.y, new THREE.Box3().setFromObject(prize).min.y + 0.038);

  const lamp = (() => {
    const bulb = model.getObjectByName("wall_gamepad_led");
    if (!bulb) return null;
    bulb.material = bulb.material.clone();
    return { skin: bulb.material, full: Math.max(bulb.material.emissiveIntensity, 1) };
  })();
  const pad = {
    hung: hanger(THREE, model.getObjectByName("wall_gamepad_swing"), face), lamp,
    face: PAD.rounds.flatMap((letter) => { const b = model.getObjectByName(`wall_gamepad_btn_${letter}_body`); return b ? [{ b, still: b.position.clone() }] : []; }),
    since: Infinity,
  };
  const ring = {
    hook: hanger(THREE, model.getObjectByName("wall_keys_swing"), face),
    bunch: hanger(THREE, model.getObjectByName("wall_keys_bunch"), face),
    since: Infinity,
  };
  const touch = {                                              // answered on the spot, no close-up
    "wall_gamepad": () => { pad.since = 0; deskSound.chiptune(); },
    "wall_keys": () => { ring.since = 0; deskSound.jingle(); },
  };

  const photos = SHEETS.flatMap((name, order) => {
    const node = model.getObjectByName(name);
    if (!node) return [];
    return [{ name, node, order, still: node.position.clone(), asModelled: node.quaternion.clone(),
              intoParent: new THREE.Matrix3().setFromMatrix4(node.parent.matrixWorld).invert(), size: new THREE.Box3().setFromObject(node),
              shift: new THREE.Vector3(), lean: 0, up: 0 }];
  });
  const kept = readLayout();
  for (const p of photos) {
    const old = kept[p.name];
    if (Array.isArray(old?.at) && old.at.length === 3 && old.at.every(Number.isFinite)) {
      p.shift.fromArray(old.at);
      p.order = Number.isFinite(old.rank) ? old.rank : p.order;
    }
  }
  const orderByName = (top) => { photos.sort((x, y) => (x === top ? 1 : y === top ? -1 : x.order - y.order)); photos.forEach((p, i) => { p.order = i; }); };
  orderByName(null);

  /** a paper keeps its whole rectangle on the board and cannot leave the board's plane */
  const keptOnBoard = (p, shift) => {
    shift.x = 0;                                             // x is straight out of the board
    for (const direction of [1, 2]) {
      const least = Math.min(field.min.getComponent(direction) + EDGE_KEEP_IN - p.size.min.getComponent(direction), 0);
      const most = Math.max(field.max.getComponent(direction) - EDGE_KEEP_IN - p.size.max.getComponent(direction), 0);
      shift.setComponent(direction, THREE.MathUtils.clamp(shift.getComponent(direction), least, most));
    }
    return shift;
  };
  const hang = new THREE.Quaternion();
  for (const p of photos) {
    p.spin = face.clone().applyQuaternion(p.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    keptOnBoard(p, p.shift);
  }
  const put = (p) => {
    const out = p.shift.clone().addScaledVector(face, p.order * STACK + p.up);   // higher in the stack, further out of the board
    p.node.position.copy(p.still).add(out.applyMatrix3(p.intoParent));
    p.node.quaternion.copy(hang.setFromAxisAngle(p.spin, p.lean).multiply(p.asModelled));
  };
  photos.forEach(put);

  const sight = new THREE.Raycaster(), pixel = new THREE.Vector2(), level = new THREE.Plane(), spot = new THREE.Vector3();
  /** the point of the board's plane under the pointer */
  const underPointer = (e) => {
    pixel.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    camera.updateWorldMatrix(true, false);
    sight.setFromCamera(pixel, camera);
    const struck = sight.ray.intersectPlane(level, spot);
    return struck ? struck.clone() : null;
  };
  const photoHit = (hit) => photos.find((p) => { for (let o = hit?.object; o; o = o.parent) if (o === p.node) return true; return false; }) ?? null;
  let carrying = null;
  return {
    touch,
    /** is the pointer over one of the photos? (then the cursor is a grabbing hand) */
    isPaper: (hit) => !!photoHit(hit),
    /** a press on a photo picks it up, if it is one; says whether it did */
    grab(hit, e) {
      const paper = photoHit(hit);
      if (paper === null) return false;
      level.setFromNormalAndCoplanarPoint(face, hit.point);
      const where = underPointer(e);
      if (where === null) return false;
      orderByName(paper);
      carrying = { p: paper, took: where, was: paper.shift.clone(), seen: where, when: performance.now(), pace: 0 };
      deskSound.peelOff();
      return true;
    },
    move(e) {
      if (!carrying) return;
      const where = underPointer(e);
      if (where === null) return;
      const { p } = carrying, when = performance.now();
      keptOnBoard(p, p.shift.copy(carrying.was).add(where.clone().sub(carrying.took)));
      const along = new THREE.Vector3(0, 1, 0).cross(face).normalize();          // sideways on the board
      const pace = where.clone().sub(carrying.seen).dot(along) / Math.max(0.001, (when - carrying.when) / 1000);
      carrying.pace += (pace - carrying.pace) * 0.3;
      carrying.seen = where;
      carrying.when = when;
    },
    drop() {
      if (!carrying) return;
      carrying = null;
      deskSound.stickDown();
      writeLayout(Object.fromEntries(photos.map((p) => [p.name, { at: p.shift.toArray().map((n) => +n.toFixed(5)), rank: p.order }])));
    },
    get holding() { return !!carrying; },
    update(dt) {
      if (pad.since < 4) {                                   // the pad knocks on its pegs and works through its buttons
        pad.since += dt;
        pad.hung?.(damped(NOCK.gamepad, pad.since));
        pad.face.forEach(({ b, still }, k) => {
          const mine = pad.since - k * PAD.between;
          const dip = mine > 0 && mine < PAD.for ? Math.sin(Math.PI * mine / PAD.for) : 0;
          b.position.copy(still).addScaledVector(new THREE.Vector3(1, 0, 0), -dip * PAD.dip);    // pressed into its own face
        });
        if (pad.lamp) {
          const flash = Math.floor(pad.since * LAMP.flashes * 2) % 2 === 0 ? 1.6 : 0.15;
          pad.lamp.skin.emissiveIntensity = pad.lamp.full * (pad.since < LAMP.while ? flash : 1);
        }
      }
      if (ring.since < 6) {                                 // the carabiner swings, the bunch follows
        ring.since += dt;
        ring.hook?.(damped(NOCK.hook, ring.since));
        ring.bunch?.(damped(NOCK.bunch, ring.since - BUNCH_BEHIND));
      }
      for (const p of photos) {                             // the one carried lifts and leans; the others come to rest
        const carried = carrying?.p === p;
        p.up += ((carried ? HELD_ABOVE : 0) - p.up) * Math.min(1, dt * 14);
        const leanTo = carried ? THREE.MathUtils.clamp(-carrying.pace * FLUTTER.bySpeed, -FLUTTER.most, FLUTTER.most) : 0;
        p.lean += (leanTo - p.lean) * Math.min(1, dt * FLUTTER.settle);
        if (carried) carrying.pace *= Math.exp(-dt * 6);   // the hand has stopped: the paper straightens
        put(p);
      }
    },
  };
}

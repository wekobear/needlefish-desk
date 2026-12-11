// The camera: where it looks, and the gestures that move it.
//
// Three states share one camera:
//   the desk view   the main camera's own pose, turned a little about a point 1.6 m in front of
//                   it (a drag). Where that shot is too narrow to turn — a phone, a window taller
//                   than wide — the camera slides across the desk and looks around from where it
//                   stands, like a panorama.
//   a close-up      the pose of one of the scene's own cameras, turned about the thing it framed
//   flying          from one state to the other, eased over a fixed time
// The wheel or a pinch dollies towards the point under the pointer, on top of either resting state.
// No pose is taken unchecked: short rays from the new position tell whether it lies in a wall, and
// in a close-up whether anything has come between the camera and its subject.

export function createView({ THREE, camera: cam, scene, canvas, home, pick, onTap, hooks, mobile }) {
  const { clamp, degToRad, lerp } = THREE.MathUtils;
  const Vec = THREE.Vector3, Quat = THREE.Quaternion;
  const WORLD_UP = new Vec(0, 1, 0);

  // ------------------------------------------------------------- tuning ---
  const ORBIT_RADIUS = 1.6;             // m ahead of the main camera: what the desk view turns about
  // the most the desk view turns, in radians. A mouse drag orbits the camera about that point and
  // may go further to one side than the other; where the camera slides instead it only looks around.
  const ORBIT_YAW = [degToRad(-45), degToRad(35)], ORBIT_PITCH = degToRad(15);
  const LOOK_YAW = [degToRad(-42), degToRad(45)], LOOK_PITCH = degToRad(15);
  const LOOK_RATE = 0.0014;             // rad per px of a finger that turns the view: a touch quicker than the scene sliding under it
  const DRAG_RATE = { yaw: 0.003, pitch: 0.002 };      // rad per px of a mouse drag round the point
  const CLOSE_RATE = { yaw: 0.005, pitch: 0.004 };     // rad per px in a close-up
  const CLOSE_TURN = { yaw: degToRad(30), pitch: degToRad(20) };   // the most a close-up turns
  const SOFT_KNEE = 0.7;                // a turn is plain up to this share of its limit, then eases into it
  const FLIGHT_MS = matchMedia("(prefers-reduced-motion: reduce)").matches ? 200 : 900;   // less motion: a short move, not a flight
  const WIDEST_FOV = 75;                // the scene cameras are framed for 16:9; a narrower window gets a wider angle to keep
                                         // the width of its shot, and stops here
  const CLEARANCE = 0.06;               // m: nothing solid may be this close to the camera
  const DRIFT_PX = 4;                   // px: past this a press is a drag, not a tap
  const DOLLY = { STEP: 0.35, OUT: 1.0, GAP: 0.12, MAX: 1.4, AHEAD: 1.0, EASE: 12 };
  //   STEP  the share of the way to the point that one wheel notch covers
  //   OUT   how fast backing out shrinks the offset from the resting pose
  //   GAP   m: the closest the camera comes to the point
  //   MAX   m: the farthest the camera gets from the resting pose
  //   AHEAD m: where the zoom heads when nothing is under the pointer
  //   EASE  1/s: how fast the offset follows

  // --------------------------------------------------------- the home frame ---
  const centre = home.pos.clone().add(new Vec(0, 0, -ORBIT_RADIUS).applyQuaternion(home.quat));
  const side = new Vec(1, 0, 0).applyQuaternion(home.quat);      // the slide moves along the home camera's own axes
  const rise = new Vec(0, 1, 0).applyQuaternion(home.quat);
  cam.position.copy(home.pos);
  cam.quaternion.copy(home.quat);

  // --------------------------------------------------------------- state ---
  const desk = { yaw: 0, pitch: 0, x: 0, y: 0 };   // the desk view as dragged: its turn, and where the shot is narrow its slide
  let close = null;                                  // the close-up { name, base, pivot, yaw, pitch }, or null at the desk
  let flight = null;                                 // { from, to, t0, ms } while the camera flies
  let arrive = null;                                 // runs once the flight has landed
  let drag = null;                                   // the press being followed, with what it started from
  const fixed = new Set();                           // close-ups that keep their pose (a live layer lies over them)
  const turn = { yaw: 0, pitch: 0 };                 // the phone's own turn (motion.js), already scaled by its share
  /** true where the shot is too narrow to orbit: the camera slides across the desk and looks around instead */
  const narrow = () => mobile || innerWidth < innerHeight;
  const yawRange = () => (narrow() ? LOOK_YAW : ORBIT_YAW);
  const pitchLimit = () => (narrow() ? LOOK_PITCH : ORBIT_PITCH);

  // ---------------------------------------------------------------- poses ---
  /** `value` unchanged up to the knee of `limit`, beyond it easing towards the limit: never a dead
   *  stop at the edge */
  function soft(value, limit) {
    const knee = SOFT_KNEE * limit, beyond = Math.abs(value) - knee;
    if (beyond <= 0) return value;
    const room = limit - knee;           // what is left of the range: approached, never reached
    return Math.sign(value) * (knee + room * Math.tanh(beyond / room));
  }
  const softRange = (value, min, max) => (value < 0 ? -soft(-value, -min) : soft(value, max));

  /** a pose looking from `pos` at `point`, the world's up kept */
  const lookingFrom = (pos, point) => {
    const m = new THREE.Matrix4().lookAt(pos, point, WORLD_UP);
    return { pos, quat: new Quat().setFromRotationMatrix(m), fov: home.fov };
  };

  /** the desk view turned by (turnYaw, turnPitch). Orbiting: the home pose swung round the centre.
   *  Sliding: the home pose moved along its own axes, looking about the home direction. */
  function deskPose(turnYaw = desk.yaw, turnPitch = desk.pitch) {
    if (narrow()) {
      const pos = home.pos.clone().addScaledVector(side, desk.x).addScaledVector(rise, desk.y);
      const forward = centre.clone().sub(home.pos).applyAxisAngle(WORLD_UP, turnYaw);
      const across = new Vec().crossVectors(forward, WORLD_UP).normalize();   // horizontal, across the view
      forward.applyAxisAngle(across, turnPitch);
      return lookingFrom(pos, pos.clone().add(forward));
    }
    const swing = new Quat().setFromEuler(new THREE.Euler(turnPitch, turnYaw, 0, "YXZ"));
    const pos = centre.clone().add(home.pos.clone().sub(centre).applyQuaternion(swing));
    return lookingFrom(pos, centre);
  }

  /** `base` swung round `pivot`: turnYaw about the vertical, turnPitch about the base's own horizontal
   *  axis. With nothing to turn, `base` itself. */
  function swung(base, pivot, turnYaw, turnPitch) {
    if (!pivot || (!turnYaw && !turnPitch)) return base;       // nothing to swing
    const horizontal = new Vec(1, 0, 0).applyQuaternion(base.quat);
    const swing = new Quat().setFromAxisAngle(WORLD_UP, turnYaw).multiply(new Quat().setFromAxisAngle(horizontal, turnPitch));
    const pos = pivot.clone().add(base.pos.clone().sub(pivot).applyQuaternion(swing));
    return { pos, quat: swing.multiply(base.quat), fov: base.fov };
  }

  /** the pose the camera would have with no zoom: in a close-up, its camera pose turned about the
   *  thing; otherwise the desk view. `extra` is added to whatever the pointer turned — the phone's
   *  tilt by default. */
  function basePose(extra = turn) {
    if (close) {
      if (fixed.has(close.name)) return close.base;
      const yaw = soft(close.yaw + extra.yaw, CLOSE_TURN.yaw), pitch = soft(close.pitch + extra.pitch, CLOSE_TURN.pitch);
      return swung(close.base, close.pivot, yaw, pitch);
    }
    const [min, max] = yawRange();
    return deskPose(softRange(desk.yaw + extra.yaw, min, max), soft(desk.pitch + extra.pitch, pitchLimit()));
  }

  // --------------------------------------------------------------- safety ---
  const WAYS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((d) => new Vec(...d));
  const feeler = new THREE.Raycaster();
  /** six short rays from `pos` meet nothing: a spot the camera may occupy */
  function isClear(pos) {
    feeler.near = 0;
    feeler.far = CLEARANCE;
    return WAYS.every((dir) => { feeler.set(pos, dir); return feeler.intersectObject(scene, true).length === 0; });
  }
  const liesWithin = (node, of) => { for (let n = node; n; n = n.parent) if (n === of) return true; return false; };
  /** `pos` is clear, and from it nothing but the thing called `name` lies between the camera and `point` */
  function canSee(pos, point, name) {
    if (!isClear(pos)) return false;
    const way = point.clone().sub(pos), reach = way.length();
    feeler.set(pos, way.normalize());
    feeler.far = reach * 0.9;            // short of the thing itself
    const subject = scene.getObjectByName(name);
    return feeler.intersectObject(scene, true).every((hit) => liesWithin(hit.object, subject));
  }

  // ----------------------------------------------------------------- zoom ---
  // the zoom is an offset from the resting pose, in that pose's own frame: `goal` is where it is
  // headed, `offset` where it is (it eases there). Every flight wipes both.
  const goal = new Vec(), offset = new Vec();
  const inWorld = (local, base) => local.clone().applyQuaternion(base.quat);
  const inFrame = (world, base) => world.clone().applyQuaternion(base.quat.clone().invert());

  /** the zoom's one entry point: `scale` under 1 takes the camera part of the way to what lies under
   *  (x, y); over 1 brings it part of the way back */
  function dollyBy(x, y, scale, base) {
    if (scale === 1) return;             // no move
    if (!(scale > 0)) return;            // nothing sensible
    if (scale > 1) {
      goal.multiplyScalar(Math.max(0, 1 - (scale - 1) * DOLLY.OUT));
      if (goal.length() < 0.002) goal.set(0, 0, 0);
      return;
    }
    const from = base.pos.clone().add(inWorld(goal, base));       // where the zoom is headed: the move starts there
    const under = pick({ clientX: x, clientY: y });
    const point = under ? under.point.clone() : from.clone().add(new Vec(0, 0, -DOLLY.AHEAD).applyQuaternion(cam.quaternion));
    const way = point.clone().sub(from), reach = way.length();
    const step = (1 - scale) * (reach - DOLLY.GAP);
    if (step <= 0) return;              // already as close as it gets
    const next = inFrame(from.addScaledVector(way.normalize(), step).sub(base.pos), base);
    goal.copy(next.length() > DOLLY.MAX ? next.setLength(DOLLY.MAX) : next);
  }

  const finite = (v) => [v.x, v.y, v.z].every(Number.isFinite);

  /** the camera takes its resting pose plus the eased zoom; once a frame, while it is not flying */
  function place(base, dt) {
    readPinch(base);
    if (!finite(goal)) goal.set(0, 0, 0);
    offset.lerp(goal, 1 - Math.exp(-dt * DOLLY.EASE));
    if (!finite(offset)) offset.set(0, 0, 0);
    cam.position.copy(base.pos).add(inWorld(offset, base));
    cam.quaternion.copy(base.quat);
    cam.fov = base.fov;
    cam.updateProjectionMatrix();
  }

  // --------------------------------------------------------------- input ---
  const fingers = new Map();            // touch pointers by id
  let pinch = null, pinching = false, pinchMoved = false;

  /** a drag over the desk view, from the turn (fromYaw, fromPitch); the new turn is taken only when
   *  the camera would stay clear of the walls */
  function turnFrom(fromYaw, fromPitch, dx, dy) {
    const look = narrow();
    const yaw = clamp(look ? fromYaw + dx * LOOK_RATE : fromYaw - dx * DRAG_RATE.yaw, ...yawRange());
    const pitch = clamp(look ? fromPitch + dy * LOOK_RATE : fromPitch - dy * DRAG_RATE.pitch, -pitchLimit(), pitchLimit());
    if (!isClear(deskPose(yaw, pitch).pos)) return;
    desk.yaw = yaw;
    desk.pitch = pitch;
  }

  /** the slide, in metres per pixel at the centre's depth, so that the desk keeps pace with the pointer */
  function slideFrom(x0, y0, dx, dy) {
    const depth = centre.distanceTo(home.pos);
    const perPixel = 2 * depth * Math.tan(degToRad(home.fov) / 2) / innerHeight;
    const lim = view.panLimits();
    desk.x = clamp(x0 - dx * perPixel, lim.x0, lim.x1);
    desk.y = clamp(y0 + dy * perPixel, lim.y0, lim.y1);
  }

  /** a drag in a close-up; the turn is kept only while the thing stays in sight from where it would
   *  put the camera */
  function turnClose(yaw, pitch) {
    if (!close || fixed.has(close.name)) return;
    if (!canSee(swung(close.base, close.pivot, yaw, pitch).pos, close.pivot, close.name)) return;
    close.yaw = yaw;
    close.pitch = pitch;
  }

  /** a second finger has landed. The pair is looked at once per frame only: event by event, two
   *  fingers dragged side by side read as a pinch. */
  function beginPinch() {
    const [a, b] = [...fingers.values()];
    pinch = { spread: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, moved: null };
    pinching = true;
    drag = { pair: true };
    pinch.moved = (dx, dy) => {         // the pair moving together: the desk view slides, a close-up turns
      if (close) turnClose(close.yaw - dx * CLOSE_RATE.yaw, close.pitch - dy * CLOSE_RATE.pitch);
      else if (narrow()) slideFrom(desk.x, desk.y, dx, dy);
    };
  }

  /** the frame's read of a pinch that moved: zoom by the change in spread, then move by the pair's drift */
  function readPinch(base) {
    if (!(pinching && pinchMoved && fingers.size === 2)) return;
    pinchMoved = false;
    const [a, b] = [...fingers.values()];
    const spread = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    if (pinch.spread > 0 && spread > 0) dollyBy(x, y, pinch.spread / spread, base);   // spread k times wider: the view is k times closer
    pinch.moved?.(x - pinch.x, y - pinch.y);
    Object.assign(pinch, { spread, x, y });
  }

  function onPress(e) {
    if (e.button !== 0 || hooks?.takes?.(e)) return;             // the right button is "back"; a toy may claim the press
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) { beginPinch(); return; }
    }
    drag = {
      x0: e.clientX, y0: e.clientY,                                   // where the press began
      yaw: desk.yaw, pitch: desk.pitch, slideX: desk.x, slideY: desk.y,   // the desk view it began from
      closeYaw: close?.yaw ?? 0, closePitch: close?.pitch ?? 0,       // the close-up's turn it began from
      moved: false, t0: performance.now(), finger: e.pointerType === "touch",
    };
  }

  function onMove(e) {
    if (e.pointerType === "touch" && fingers.has(e.pointerId)) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinching) { pinchMoved = true; return; }
    }
    if (!drag || drag.pair) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (Math.hypot(dx, dy) > DRIFT_PX) drag.moved = true;
    if (flight) return;                 // nothing turns while the camera flies, but the press is still followed
    if (close) {
      const yaw = clamp(drag.closeYaw - dx * CLOSE_RATE.yaw, -CLOSE_TURN.yaw, CLOSE_TURN.yaw);
      const pitch = clamp(drag.closePitch - dy * CLOSE_RATE.pitch, -CLOSE_TURN.pitch, CLOSE_TURN.pitch);
      turnClose(yaw, pitch);
      return;
    }
    // a finger only looks around; a mouse in a tall window slides the view; on a desktop it orbits
    if (narrow() && !drag.finger) { slideFrom(drag.slideX, drag.slideY, dx, dy); return; }
    turnFrom(drag.yaw, drag.pitch, dx, dy);
  }

  const liftFinger = (e) => {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) { pinch = null; pinching = false; }
    if (drag?.pair && fingers.size === 0) drag = null;           // what is left of two fingers is never a tap
  };

  function onRelease(e) {
    if (e.pointerType === "touch") liftFinger(e);
    if (!drag || drag.pair) return;
    const press = drag;
    drag = null;
    if (!press.moved) onTap(e, performance.now() - press.t0);
  }

  function onWheel(e) {
    e.preventDefault();
    if (hooks?.wheel?.(e)) return;      // a toy may claim the wheel
    if (flight) return;
    const notch = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100;   // Firefox counts lines, the others pixels
    const amount = clamp(-notch, -1, 1);
    const scale = amount > 0 ? 1 - amount * DOLLY.STEP : 1 / (1 + amount * DOLLY.STEP);
    dollyBy(e.clientX, e.clientY, scale, view.basePose());
  }

  // The right button means "back": it leaves the close-up, and must not bring up the browser's menu.
  // A long press on Android fires this too, as a touch, and is a hold instead. Leaving is the page's
  // business as much as the camera's (captions and screens go out first): `hooks.back`, else the camera alone.
  function onContextMenu(e) {
    e.preventDefault();
    if (close && e.pointerType !== "touch") (hooks.back ?? back)();
  }

  canvas.addEventListener("pointerdown", onPress);
  addEventListener("pointercancel", liftFinger);
  addEventListener("pointerup", onRelease);
  addEventListener("pointermove", onMove);
  canvas.addEventListener("wheel", onWheel, { passive: false });    // preventDefault needs a listener that may block
  canvas.addEventListener("contextmenu", onContextMenu);

  // ------------------------------------------------------------- moving -----
  /** fly the camera to `pose`; the zoom starts over */
  function flyTo(pose, ms = FLIGHT_MS) {
    resetZoom();
    flight = { from: { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov }, to: pose, t0: performance.now(), ms };
  }
  /** go to a close-up on `name`: from `pose` (one of the scene's cameras) the thing framed is taken to
   *  lie `depth` m ahead, and the view turns about it. Already there: false, and nothing moves. */
  function focusOn(name, pose, depth = 0.5, whenArrived = null) {
    if (close?.name === name) return false;
    const pivot = pose.pos.clone().add(new Vec(0, 0, -depth).applyQuaternion(pose.quat));
    close = { name, base: pose, pivot, yaw: 0, pitch: 0 };
    arrive = whenArrived;
    flyTo(pose);
    return true;
  }
  function back() {
    close = null;
    arrive = null;
    flyTo(deskPose());
  }
  /** the flight's step for this frame; false once it has landed (and called its arrival) */
  function advance(now) {
    if (!flight) return false;
    const t = Math.min(1, (now - flight.t0) / flight.ms), k = t * t * (3 - 2 * t);
    cam.position.lerpVectors(flight.from.pos, flight.to.pos, k);
    cam.quaternion.slerpQuaternions(flight.from.quat, flight.to.quat, k);
    cam.fov = lerp(flight.from.fov, flight.to.fov, k);
    cam.updateProjectionMatrix();
    if (t >= 1) { flight = null; const done = arrive; arrive = null; done?.(); }
    return true;
  }
  /** back to the resting pose, at once */
  function resetZoom() { goal.set(0, 0, 0); offset.set(0, 0, 0); }

  const view = {
    basePose, turn,
    get focused() { return close?.name ?? null; },
    get focusBase() { return close?.base ?? null; },
    get flying() { return !!flight; },
    get dragging() { return !!drag; },
    fixed,
    flyTo, focusOn, back, cameraClear: isClear, canSee,
    orbitAround: swung, softLimit: soft,
    /** one of the scene's cameras as a pose for the page camera. Those cameras are framed for 16:9;
     *  where the window is narrower the angle opens, so that the width of the shot survives. */
    shotOf(sceneCam) {
      sceneCam.updateMatrixWorld(true);
      const shot = { pos: sceneCam.getWorldPosition(new Vec()), quat: sceneCam.getWorldQuaternion(new Quat()), fov: sceneCam.fov };
      const aspect = innerWidth / innerHeight;
      if (!sceneCam.aspect || aspect >= sceneCam.aspect) return shot;
      const halfWidth = Math.tan(degToRad(sceneCam.fov) / 2) * sceneCam.aspect;
      const wider = THREE.MathUtils.radToDeg(2 * Math.atan(halfWidth / aspect));
      return { ...shot, fov: Math.min(WIDEST_FOV, wider) };
    },
    /** the room the slide has: each clickable thing must end up no further from the centre of the
     *  frame than half way to its edge */
    panLimits() {
      const tanV = Math.tan(degToRad(home.fov) / 2), aspect = innerWidth / innerHeight;
      // the half-height of the frame at a thing's depth; half of that is "half way in"
      const halfIn = (t) => t.depth * tanV * 0.5;
      return view.panTargets.reduce((lim, t) => ({
        x0: Math.min(lim.x0, t.x + halfIn(t) * aspect),
        x1: Math.max(lim.x1, t.x - halfIn(t) * aspect),
        y0: Math.min(lim.y0, t.y + halfIn(t)),
        y1: Math.max(lim.y1, t.y - halfIn(t)),
      }), { x0: 0, y0: 0, x1: 0, y1: 0 });
    },
    panTargets: [],
    resetZoom,
    /** once a frame: step the flight, or else rest the camera on its pose for this frame */
    update(now, dt) {
      if (advance(now)) return;
      place(basePose(), dt);
    },
  };
  return view;
}

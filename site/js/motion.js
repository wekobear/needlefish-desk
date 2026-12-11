// Turning the phone turns the view a little, as if through a window. The view only uses how far the
// phone has turned since the last recentre, so the shot the camera flew to stays the straight-ahead one
// however the visitor happens to hold the phone.
// Android delivers the orientation events as soon as the page listens (on HTTPS only); iOS asks the
// visitor first, and only from a tap (DeviceOrientationEvent.requestPermission), over HTTPS as well.

const FOLLOW = 1.0;            // a degree of phone turn is this many degrees of view
const MAX_TURN_DEG = 30;       // the turn is capped here; the view then eases it into its own limits
const SMOOTHING = 6;           // 1/s: the view follows the sensor through this smoothing, so its noise does not shake it
const SIGNAL_WAIT_MS = 1500;   // no event within this time after the listener is on = there is no usable sensor
const NEAR_VERTICAL = 0.95;    // |up| above this the phone points nearly straight up or down, where the heading swings

/** an angle brought back into -π..π (a turn past north must not look like a whole turn back) */
function wrapPi(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createMotion(THREE) {
  const { degToRad: rad, clamp } = THREE.MathUtils;
  const cap = rad(MAX_TURN_DEG);
  const angles = { yaw: 0, pitch: 0 };               // what the view reads: the eased turn, in radians
  const goal = { yaw: 0, pitch: 0 };                 // where the eased turn is heading
  // scratch for turning one sensor event into a direction
  const deviceQ = new THREE.Quaternion(), order = new THREE.Euler(), out = new THREE.Vector3();
  // The sensor's frame has y along the phone's length and z out of its screen. A quarter turn about X
  // (-90°) makes it a frame that looks out along -z when the phone stands upright facing its user.
  const toUpright = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  const pageTurn = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  let origin = null;                   // the pose that counts as "not turned": the first reading, or the last recentre
  let pose = null;                     // the last reading
  let listening = false, heard = false;
  const Orientation = typeof DeviceOrientationEvent === "undefined" ? null : DeviceOrientationEvent;
  const asksFirst = !!Orientation && typeof Orientation.requestPermission === "function";

  /** how far the page is turned round on the phone's screen (0, 90, 180 or -90); `window.orientation` is the older name for it */
  function screenAngle() {
    const angle = screen.orientation && screen.orientation.angle;
    return angle || window.orientation || 0;
  }

  /** where the phone points, from one orientation event: heading (round the vertical) and elevation
   *  (above level) in radians, and whether that heading can be trusted */
  function directionOf(event) {
    const gamma = event.gamma ?? 0;
    order.set(rad(event.beta), rad(event.alpha), -rad(gamma), "YXZ");
    deviceQ.setFromEuler(order).multiply(toUpright).multiply(pageTurn.setFromAxisAngle(Z, -rad(screenAngle())));
    out.set(0, 0, -1).applyQuaternion(deviceQ);
    const up = clamp(out.y, -1, 1);
    return { heading: Math.atan2(-out.x, -out.z), elevation: Math.asin(up), steep: Math.abs(out.y) > NEAR_VERTICAL };
  }

  /** one orientation event: note it, bring the pose up to date, and aim the view at the turn since the origin */
  function onReading(event) {
    if (event.alpha === null || event.beta === null) return;        // a browser that sends nothing usable
    heard = true;
    const seen = directionOf(event);
    pose = seen.steep && pose ? { ...seen, heading: pose.heading } : seen;     // nearly straight up or down: the last good heading stays
    origin ??= { ...pose };
    goal.yaw = clamp(wrapPi(pose.heading - origin.heading) * FOLLOW, -cap, cap);
    goal.pitch = clamp((pose.elevation - origin.elevation) * FOLLOW, -cap, cap);
  }

  /** the handler goes on the window once: a later call finds nothing left to do */
  function listen() {
    if (!listening) addEventListener("deviceorientation", onReading);
    listening = true;
  }

  return {
    needsPermission: asksFirst,
    /** starts listening (on iOS, from a tap); resolves true once the sensor has answered */
    async enable() {
      if (!Orientation) return false;
      if (asksFirst) {
        // iOS: refused, or asked for outside a tap — either way there is nothing to listen to
        const granted = (await Orientation.requestPermission().catch(() => "denied")) === "granted";
        if (!granted) return false;
      }
      listen();
      await wait(SIGNAL_WAIT_MS);
      return heard;
    },
    /** the phone's current pose becomes neutral (after each camera flight) */
    recenter() {
      origin = pose ? { ...pose } : null;
      // both the aim and the eased turn: the flight just landed on the neutral pose, so there is nothing to catch up on
      for (const turn of [goal, angles]) turn.yaw = turn.pitch = 0;
    },
    update(dt) {
      const blend = 1 - Math.exp(-dt * SMOOTHING);
      for (const axis of ["yaw", "pitch"]) angles[axis] += (goal[axis] - angles[axis]) * blend;
    },
    angles,
    get active() { return heard; },
  };
}

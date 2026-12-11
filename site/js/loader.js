// The loading screen: a dark sheet, a bar across the middle that sharpens as it grows (its blur thins
// with the progress) and a large percent count in the bottom right corner.
//
// The count runs at one steady pace and never faster, so a load from the cache still plays it; it only
// slows down as it comes near what has really loaded, because real progress arrives in bursts. At 100 %
// the sheet lifts away, its lower edge rounded, and uncovers the desk.

export const LIFT_MS = 800;
const PACE_MS = matchMedia("(prefers-reduced-motion: reduce)").matches ? 500 : 2400;   // 0 to 100 takes at least this long
const RATE = 100 / PACE_MS;         // points per ms at full pace
const EASE_ZONE = 10;               // the count starts to slow this many points below the real progress
const MAX_STEP = 50;                // ms: after a stalled frame the count moves by at most this much time
const HOLD = 250;                   // a beat at 100 % before the lift
const START_BLUR = 10;              // px of blur on the bar while nothing has loaded

const clamp01 = (v) => Math.min(1, Math.max(0, v));
/** adds `name` to the classes of `node`, or removes it when `on` is false */
const setClass = (node, name, on = true) => node.classList.toggle(name, on);

/** a div of the given class around the given children */
function box(className, ...children) {
  const node = document.createElement("div");
  node.className = className;
  node.append(...children);
  return node;
}

export function createLoader() {
  const bar = box("bar");
  const number = document.createElement("span");
  number.textContent = "0";
  const percent = document.createElement("small");
  percent.textContent = "%";
  const root = box("ldr", box("wrap", box("sheet", box("content", bar, box("count", number, percent)))));
  const role = { role: "progressbar", "aria-label": "Loading", "aria-valuemin": "0", "aria-valuemax": "100" };
  for (const [name, value] of Object.entries(role)) root.setAttribute(name, value);
  document.body.append(root);
  document.getElementById("boot")?.remove();          // the plain sheet that covered the first paint has done its work

  let real = 0;                      // what has really loaded, 0..1
  let shown = 0;                     // what the count shows, 0..100
  let last = performance.now();
  let liftHook = null;               // set by finish(): everything is in, so the lift may come
  let raf = requestAnimationFrame(tick);

  function paint() {
    const share = shown / 100, whole = Math.floor(shown);
    number.textContent = String(whole);
    bar.style.width = `calc((100% - 32px) * ${share})`;        // the content's width less its side padding
    bar.style.filter = `blur(${(START_BLUR * (1 - share)).toFixed(2)}px)`;
    root.setAttribute("aria-valuenow", String(whole));
  }

  /** after a beat the sheet lifts (the stylesheet's transition takes LIFT_MS); a moment later it is out
   *  of the layout, so nothing of it is left over the desk */
  function lift() {
    const go = liftHook;
    setTimeout(() => {
      setClass(root, "lift");
      go();
      setTimeout(() => setClass(root, "gone"), LIFT_MS + 50);
    }, HOLD);
  }

  function tick(now) {
    const dt = Math.min(MAX_STEP, now - last);
    last = now;
    const allIn = liftHook !== null || real >= 1;
    const ceiling = allIn ? 100 : real * 100;         // the count never runs ahead of what has loaded
    // full pace while far below the ceiling, slowing smoothly to a stop as it comes level with it
    const room = allIn ? 1 : clamp01((ceiling - shown) / EASE_ZONE);
    shown = Math.min(ceiling, shown + RATE * dt * room * (2 - room));
    paint();
    if (shown >= 100 && liftHook) { lift(); return; }
    raf = requestAnimationFrame(tick);
  }

  return {
    /** how much has really loaded, 0..1; it only ever goes up */
    progress(f) { real = Math.max(real, clamp01(f)); },
    /** everything is in: once the count shows 100 the sheet lifts; `whenLifting` runs as the lift starts */
    finish(whenLifting) { real = 1; liftHook = whenLifting ?? (() => {}); },
    /** the scene cannot run: the sheet drops out at once and the List is the page */
    remove() { cancelAnimationFrame(raf); setClass(root, "gone"); },
  };
}

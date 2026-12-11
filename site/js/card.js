// The caption beside a thing in its close-up: a project's title, role and what is inside — or a message
// an object "sends" — with a button that opens the case. Plain text on the scene behind a hairline, no
// panel. Every frame it is set beside its object again, on whichever side of it has more room. On phones
// the stylesheet pins it to the bottom of the screen on a dark glass instead, and it is left alone.
const GAP = 28;               // px between the thing and the caption
const EDGE = 20;              // px kept from the window's edges
const PHONE_WIDTH = 640;      // px: up to this window width the caption is the stylesheet's, at the bottom

const within = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** an element of `tag` and class, with the attributes in `attrs` and (when given) `text` as its only text */
function make(tag, className, attrs = {}, text) {
  const node = document.createElement(tag);
  node.className = className;
  for (const name in attrs) node.setAttribute(name, attrs[name]);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createCard({ THREE, lens }) {
  const from = make("div", "from"), title = make("div", "title"), text = make("p", "text");
  const button = make("button", "link", { type: "button" }), extra = make("div", "extra");
  const close = make("button", "close", { type: "button", "aria-label": "Close" }, "×");
  const node = make("div", "card");
  node.append(close, from, title, text, button, extra);
  document.body.append(node);
  const bounds = new THREE.Box3(), corner = new THREE.Vector3();
  let subject = null;                  // the thing the caption belongs to; null when there is no caption
  let onAction = null;                // what the button runs; forgotten as soon as the caption hides

  close.onclick = () => api.hide();

  /** the subject's bounding box as it lands on screen, in px: its eight corners projected and enclosed */
  function screenBox() {
    bounds.setFromObject(subject);
    const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          corner.set(x, y, z).project(lens);
          const px = (corner.x + 1) / 2 * innerWidth, py = (1 - corner.y) / 2 * innerHeight;
          r.x0 = Math.min(r.x0, px); r.y0 = Math.min(r.y0, py);
          r.x1 = Math.max(r.x1, px); r.y1 = Math.max(r.y1, py);
        }
      }
    }
    return r;
  }

  const api = {
    /** show `message` ({ from, title?, text, linkLabel, extra? }) beside `object`; `action` runs when the button is pressed */
    show(object, message, action) {
      subject = object;
      onAction = action ?? null;
      // each slot takes its part of the message, or nothing
      const slots = [[from, "from"], [title, "title"], [text, "text"], [button, "linkLabel"]];
      for (const [slot, part] of slots) slot.textContent = message[part] ?? "";
      button.hidden = !message.linkLabel;
      button.onclick = () => { const run = onAction; api.hide(); run?.(); };      // hide() forgets the action: take it first
      if (message.extra) extra.replaceChildren(message.extra); else extra.replaceChildren();
      node.classList.add("open");
      api.update();
    },
    hide() { node.classList.remove("open"); subject = null; onAction = null; },
    get open() { return subject !== null; },
    /** keeps the caption beside its object (called every frame) */
    update() {
      if (!subject || innerWidth <= PHONE_WIDTH) return;
      const r = screenBox(), w = node.offsetWidth, h = node.offsetHeight;
      const toTheRight = innerWidth - r.x1 >= r.x0;        // more window right of the thing than left of it
      const x = toTheRight ? r.x1 + GAP : r.x0 - GAP - w;
      const y = (r.y0 + r.y1) / 2 - h / 2;                 // level with the middle of the thing
      node.style.left = `${within(x, EDGE, innerWidth - w - EDGE)}px`;
      node.style.top = `${within(y, EDGE, innerHeight - h - EDGE)}px`;
    },
  };
  return api;
}

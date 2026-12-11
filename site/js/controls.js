// Two controls in the "paper plate" style, both at the top of the page: the Desk / List switch on the
// left and, on the right, a burger that opens a small card (Email, LinkedIn, CV). The element builders
// at the top are the ones the rest of the interface shares.
import { LINKS } from "./content.js";

/** one element: its class when `className` is given (a non-empty string), its only text when `text` is */
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** `node` with an attribute per entry of `attrs`; it is returned, so building and marking read as one step */
function withAttrs(node, attrs) {
  for (const name in attrs) node.setAttribute(name, attrs[name]);
  return node;
}

/** a button that never submits (it sits in no form, and says so), with more attributes when `attrs` is given */
const plainButton = (className, text, attrs = {}) => withAttrs(el("button", className, text), { type: "button", ...attrs });

/** gives or takes a single class of `node` */
const flag = (node, name, on) => node.classList.toggle(name, on);

/** `node` holding `children`; append itself gives nothing back, this does */
const holding = (node, ...children) => { node.append(...children); return node; };

/** an anchor showing `label`. Mail is left to this window; any other address opens in a new tab that is
 *  not told which page opened it */
export function link({ label, href }, className = "") {
  const a = el("a", className, label);
  a.href = href;
  if (!href.startsWith("mailto:")) Object.assign(a, { target: "_blank", rel: "noopener" });
  return a;
}

/**
 * Two modes side by side (`modes`: [{ key, label }]). The current one sits on a paper pill that slides
 * over to it; `onChoose(key)` runs when another mode is picked (picking the current one does nothing).
 */
export function createSwitch({ modes, onChoose }) {
  const switcher = withAttrs(el("div", "switch"), { role: "group", "aria-label": "View" });
  let current = null;                    // the key of the mode shown
  const options = modes.map((item) => {
    const option = plainButton(undefined, item.label);
    option.addEventListener("click", () => { if (current !== item.key) onChoose(item.key); });
    return [item.key, option];
  });
  switcher.append(el("span", "pill"), ...options.map(([, option]) => option));
  document.body.append(switcher);
  const api = {
    set(key) {
      current = key;
      for (const [k, option] of options) option.setAttribute("aria-pressed", k === key ? "true" : "false");
      flag(switcher, "second", key === options[1][0]);     // the pill slides over the second mode's half
    },
    set visible(on) { switcher.hidden = !on; },
  };
  api.set(modes[0].key);                 // the Desk is the page until the visitor picks the List
  return api;
}

/**
 * The burger and the card it opens (`entries`: [{ label, href }] for links, [{ label, run }] for buttons).
 * The card holds a heading, a close cross and the entries large. Escape, a press outside the card or
 * picking an entry closes it. The focus follows the card: in, to its first entry, when it opens; back to
 * the burger when it closes while the focus is still inside.
 */
export function createMenu({ entries }) {
  const burger = plainButton("burger", undefined, { "aria-label": "Open menu", "aria-expanded": "false" });
  burger.append(el("i"), el("i"));
  const cross = plainButton("close", undefined, { "aria-label": "Close menu" });
  const card = withAttrs(el("nav", "menu"), { "aria-label": "Menu" });
  const head = holding(el("div", "head"), el("span", "", "MENU"), cross);
  /** one entry of the card: a link, or a button that runs something. Picking it closes the card, except
   *  for a button marked `current` (the entry for the page already shown), which does nothing */
  const entry = (item) => {
    const node = item.href ? link(item) : plainButton(undefined, item.label);
    node.addEventListener("click", () => {
      if (item.href || !node.classList.contains("current")) { item.run?.(); showCard(false); }
    });
    return holding(el("li"), node);
  };
  const rows = holding(el("ul"), ...entries.map(entry));
  card.append(head, rows);
  document.body.append(burger, card);
  let shown = false;
  /** where the focus goes when the card opens: its first entry that does something, else the cross */
  const firstEntry = () => card.querySelector("li a, li button:not(.current)") ?? cross;
  function showCard(on) {
    shown = on;
    flag(card, "open", on);
    flag(burger, "hide", on);            // the burger steps back while its card is over it
    burger.setAttribute("aria-expanded", on ? "true" : "false");
    if (on) firstEntry().focus({ preventScroll: true });
    else if (card.contains(document.activeElement)) burger.focus({ preventScroll: true });
  }
  burger.addEventListener("click", () => showCard(true));
  cross.addEventListener("click", () => showCard(false));
  // Both listen in the capture phase, ahead of the rest of the page: an Escape that closes the card must
  // not also leave a close-up, and a press outside the card is still a press on the desk behind it.
  const onEscape = (e) => {
    if (shown && e.key === "Escape") { e.stopImmediatePropagation(); showCard(false); }
  };
  const onOutsidePress = (e) => { if (shown && !card.contains(e.target) && e.target !== burger) showCard(false); };
  addEventListener("keydown", onEscape, true);
  addEventListener("pointerdown", onOutsidePress, true);
  return {
    close: () => showCard(false),
    get open() { return shown; },
    set visible(on) { burger.hidden = !on; if (!on) showCard(false); },
  };
}

/** the menu's entries: the contact links of content.js, keyed by their labels */
export const menuItems = () => LINKS.map(({ label, href }) => ({ key: label, label, href }));

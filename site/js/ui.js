// The interface over the scene, kept to the minimum: the scene is the page, and the interface only
// names things. In order: a loading screen (loader.js); the name and the role large in the middle,
// which steps aside as soon as the visitor starts; the Desk / List switch and the menu (controls.js);
// a label that follows the cursor over whatever answers a click; and the List — the same projects as
// plain text, which is also what the page falls back to when WebGL or the scene is missing.
import { PERSON, INTRO, LINKS, PROJECTS, LIST, CREDITS, PERSONAL } from "./content.js";
import { createLoader } from "./loader.js";
import { createMenu, createSwitch, el, link, menuItems } from "./controls.js";

// left alone, the intro steps aside after this long (sooner for visitors who ask for less motion)
const INTRO_MS = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1500 : 6000;
const CURSOR_GAP = { label: 16, cover: 24 };   // px: the label sits down and right of the cursor, the cover to its right
const EDGE = 12;                               // px the cover keeps from the window's edges

const flag = (node, name, on) => node.classList.toggle(name, on);
const pad2 = (n) => String(n).padStart(2, "0");
/** `node` holding `children`; append itself gives nothing back, this does */
const holding = (node, ...children) => { node.append(...children); return node; };

/** where a box `w` wide goes beside the pointer at `x`: `gap` px to its right, or to its left when the
 *  window would end inside it (`margin` px kept clear of the edge) */
const beside = (x, gap, w, margin) => (x + gap + w > innerWidth - margin ? x - gap - w : x + gap);

/** a CSS translate() to whole pixels: how the cover and the label are moved */
const placed = (left, top) => `translate(${Math.round(left)}px, ${Math.round(top)}px)`;

// ------------------------------------------------------------------- the List ---

/** a row of the List: its two-digit number on the left, `body` on the right */
const row = (n, body) => holding(el("li"), el("span", "n", pad2(n)), body);

/** the cover inside a row on a touch device: it loads when it scrolls into view and says nothing (the title under it does) */
const thumbnail = (src) => Object.assign(el("img", "thumb"), { src, alt: "", loading: "lazy" });

/** a project as a row: its title, its role and year, a line about it and the way into its case; the row
 *  also carries the cover for the cursor to show on a desktop */
function projectRow(p, n, mobile) {
  const body = el("div");
  if (mobile) body.append(thumbnail(p.cover));
  const cta = link({ label: `${LIST.open} →`, href: p.page }, "btn");
  body.append(el("b", "", p.title), el("div", "meta", p.meta), el("p", "", p.summary), cta);
  const li = row(n, body);
  li.setAttribute("data-cover", p.cover);      // read back through dataset.cover, here and by the tests
  return li;
}

/** one of the after-hours studies: its title and what it was made in (they are films, so there is no cover) */
const studyRow = (v, n) => row(n, holding(el("div"), el("b", "", v.title), el("div", "meta", v.tools)));

/** The List: the same work as plain text, from the top — who, how to reach him, the projects, the studies,
 *  the credits. `note` is the line that explains a missing scene. */
function listView(mobile) {
  const section = el("section", "ui list");
  section.setAttribute("aria-label", LIST.heading);
  const contact = el("div", "links");
  contact.append(...LINKS.map((l) => link(l)));
  const rows = el("ol");
  rows.append(...PROJECTS.map((p, i) => projectRow(p, i + 1, mobile)));
  const studies = el("ol");
  studies.append(...PERSONAL.videos.map((v, i) => studyRow(v, i + 1)));
  const more = el("div", "links personal");
  more.append(link({ label: PERSONAL.link, href: PERSONAL.instagram }, "btn"));
  const note = el("p", "note");
  const credits = el("div", "credits");
  credits.append(...CREDITS.map((line) => el("p", "", line)));
  const wrap = el("div", "wrap");
  wrap.append(el("h1", "", PERSON.name), el("p", "about", PERSON.about), el("p", "about", PERSON.based), contact,
              el("h2", "", LIST.heading), rows, el("h2", "", PERSONAL.heading), el("p", "about", PERSONAL.about),
              studies, more, note, credits);
  section.append(wrap);
  return { section, note, rows };
}

/** On a desktop the hovered project's cover follows the cursor: beside it, level with it, fading in over
 *  the rows and out on leaving them. The pictures are fetched the first time the List opens. */
function cursorCover(rows) {
  const cover = el("img", "ui cover");
  cover.alt = "";
  let fetched = false;
  const hide = () => cover.classList.remove("on");
  const follow = (e) => {
    const w = cover.offsetWidth || 300, h = cover.offsetHeight || 225;      // before the picture is in: its stylesheet box
    const x = beside(e.clientX, CURSOR_GAP.cover, w, EDGE);
    const y = Math.min(Math.max(e.clientY - h / 2, EDGE), innerHeight - h - EDGE);
    cover.style.transform = placed(x, y);
  };
  rows.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;                                 // only a mouse hovers
    const row = e.target.closest("li");
    if (!row) { hide(); return; }
    const { cover: src } = row.dataset;
    if (!cover.src.endsWith(src)) cover.src = src;
    follow(e);
    cover.classList.add("on");
  });
  rows.addEventListener("pointerleave", hide);
  return {
    cover,
    preload() {
      if (fetched) return;
      fetched = true;
      for (const li of rows.querySelectorAll("li")) new Image().src = li.dataset.cover;
    },
    hide,
  };
}

/** the page's plain twin inside <main id="seo">, for search engines and screen readers: the List's words, unstyled */
function fillSeo() {
  const main = document.getElementById("seo");
  if (!main) return;
  main.append(el("h1", "", `${PERSON.name} — ${PERSON.role}`), el("p", "", PERSON.about), el("p", "", PERSON.based),
              el("p", "", `${INTRO.text} This site is the same work as a plain list.`));
  const work = el("ol");
  for (const p of PROJECTS) {
    const li = el("li");
    li.append(el("h3", "", p.title), el("p", "", p.meta), el("p", "", p.summary));
    work.append(li);
  }
  main.append(holding(el("section"), el("h2", "", LIST.heading), work));
}

// ------------------------------------------------------------------ the intro ---

/** The name and the role, large in the middle. Out of sight (`gone`) until the loader lifts; then it
 *  steps aside at the first press or wheel anywhere, or by itself after INTRO_MS, and `whenGone` runs
 *  once. `dismiss` is on its own because the switch may be that first press. */
function createIntro(mobile) {
  const node = el("div", "ui intro gone");
  node.append(el("h1", "", PERSON.name), el("div", "role", PERSON.role), el("p", "", INTRO.text),
              el("div", "hint", mobile ? INTRO.hint.mobile : INTRO.hint.desktop));
  let timer = 0, whenGone = null;
  const dismiss = () => {
    if (node.classList.contains("gone")) return;
    clearTimeout(timer);
    removeEventListener("pointerdown", dismiss);
    removeEventListener("wheel", dismiss);
    node.classList.add("gone");
    const done = whenGone;
    whenGone = null;
    done?.();
  };
  return {
    node,
    dismiss,
    show(whenItIsGone) {
      whenGone = whenItIsGone;
      node.classList.remove("gone");
      timer = setTimeout(dismiss, INTRO_MS);
      addEventListener("pointerdown", dismiss);
      addEventListener("wheel", dismiss, { passive: true });
    },
  };
}

// ---------------------------------------------------------------------- the UI ---

/**
 * handheld      touch device: shorter hints, covers inside the rows
 * onListToggle  (open) => void — the scene pauses while the List covers it
 */
export function createUI({ handheld, onListToggle }) {
  // into the page, in this order: the loader's sheet, the burger and its card, the switch, then the rest
  const loader = createLoader(), menu = createMenu({ entries: menuItems() });
  const intro = createIntro(handheld);
  const labelBox = el("div", "ui label");
  const list = listView(handheld);
  const covers = cursorCover(list.rows);
  fillSeo();
  const switcher = createSwitch({
    modes: [
      { key: "desk", label: LIST.toggle3d },       // the scene
      { key: "list", label: LIST.toggleList },     // the plain text
    ],
    onChoose: (key) => { intro.dismiss(); showList(key === "list"); },
  });
  menu.visible = false;                  // nothing to reach until the scene (or the List) is up
  switcher.visible = false;
  document.body.append(intro.node, labelBox, list.section, covers.cover);
  let listIsOpen = false, hasScene = true;

  function showList(open) {
    listIsOpen = open;
    flag(list.section, "open", open);
    switcher.set(open ? "list" : "desk");
    flag(labelBox, "on", false);
    if (open) covers.preload();
    else covers.hide();
    onListToggle?.(open);
  }

  return {
    /** how much has really loaded, 0..1 */
    progress: (f) => loader.progress(f),
    /** the scene is up: at 100 % the loader lifts and the intro shows; `whenGone` runs once the intro has stepped aside */
    ready(whenGone) {
      loader.finish(() => {
        menu.visible = true;             // as the loader lifts, the menu and the switcher come in with the name
        switcher.visible = true;
        intro.show(whenGone);
      });
    },
    /** no scene (no WebGL, or it failed to load): the List is the page */
    fail(message) {
      hasScene = false;
      loader.remove();
      menu.visible = true;               // no switcher: with no scene there is nothing to go back to
      list.note.textContent = message;
      showList(true);
    },
    /** the label that follows the cursor over things that answer a click; null hides it */
    label(text, x, y) {
      if (!text || listIsOpen) { flag(labelBox, "on", false); return; }
      labelBox.textContent = text;
      const gap = CURSOR_GAP.label;
      const left = beside(x, gap, labelBox.offsetWidth, 8);
      labelBox.style.transform = placed(left, y + gap);
      flag(labelBox, "on", true);
    },
    closeList() { if (listIsOpen && hasScene) showList(false); },
    get listOpen() { return listIsOpen; },
    menu,
  };
}

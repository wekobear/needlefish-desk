// A project's case page, built from the page's one content file plus a short body per project.
// Shown on the desk's monitor (the page lays it over the screen at 1600 CSS px), so everything
// is large and light, like a site on a real display.
import { PROJECTS } from "../js/content.js";

import { BODIES } from "./data.js";

const id = new URLSearchParams(location.search).get("id");
const project = PROJECTS.find((p) => p.id === id) ?? PROJECTS[0];
const body = BODIES[project.id] ?? BODIES.p1;
document.title = `${project.title} — Raphael Alpert`;

const block = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text) n.textContent = text; return n; };

// a stand-in for a screen shot: the project's colour with the wireframe of a page or an app
function mock(kind, tone) {
  const fig = block("figure", `mock ${kind}`);
  fig.style.setProperty("--tone", tone);
  const chrome = block("div", "chrome");
  chrome.append(block("i"), block("i"), block("i"));
  const screen = block("div", "screen");
  screen.append(block("div", "bar"), block("div", "hero"), block("div", "line wide"), block("div", "line"), block("div", "pill"));
  const cards = block("div", "cards");
  cards.append(block("div", "card"), block("div", "card"), block("div", "card"));
  fig.append(chrome, screen, kind === "site" ? cards : block("div", "list"));
  return fig;
}

const nav = document.getElementById("nav");
nav.append(...PROJECTS.filter((p) => p !== project).slice(0, 4).map((p) => { const a = block("a", "", p.title); a.href = `./case.html?id=${p.id}`; return a; }));

const main = document.getElementById("case");
main.style.setProperty("--tone", body.tone);
const head = block("section", "head");
head.append(block("p", "kicker", project.meta), block("h1", "", project.title), block("p", "lead", project.summary));
const parts = block("section", "parts");
body.parts.forEach(([title, text], i) => {
  const part = block("article", "part");
  part.append(block("span", "n", String(i + 1).padStart(2, "0")), block("h2", "", title), block("p", "", text));
  if (i < 2) part.append(mock(["site", "app", "system"][i % 3], body.tone));
  parts.append(part);
});
const foot = block("section", "foot");
const next = PROJECTS[(PROJECTS.indexOf(project) + 1) % PROJECTS.length];
foot.append(block("h2", "", "Next case"));
const card = block("a", "next");
card.href = `./case.html?id=${next.id}`;
card.append(block("span", "meta", next.meta), block("strong", "", next.title), block("span", "more", "View case →"));
foot.append(card);
main.append(head, parts, foot);

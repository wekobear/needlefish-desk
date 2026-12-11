// The portfolio's front page: the projects as rows, each with its colour.
import { PROJECTS, PERSON, EMAIL } from "../js/content.js";
import { BODIES } from "./data.js";

const rows = document.getElementById("rows");
for (const [i, p] of PROJECTS.entries()) {
  const a = document.createElement("a");
  a.className = "row";
  a.href = `./case.html?id=${p.id}`;
  a.style.setProperty("--tone", (BODIES[p.id] ?? BODIES.p1).tone);
  const text = document.createElement("div");
  const meta = document.createElement("p");
  meta.className = "meta";
  meta.textContent = p.meta;
  const title = document.createElement("strong");
  title.textContent = p.title;
  const summary = document.createElement("p");
  summary.textContent = p.summary;
  const swatch = document.createElement("div");
  swatch.className = "swatch";
  // the desk's own picture of the project (a Blender render from the site's build); the colour stays if it is missing
  const picture = document.createElement("img");
  picture.src = `../models/covers/${p.id}.webp`; picture.alt = ""; picture.loading = "lazy";
  picture.addEventListener("error", () => picture.remove(), { once: true });
  swatch.append(picture);
  text.append(meta, title, summary);
  a.append(Object.assign(document.createElement("span"), { className: "n", textContent: String(i + 1).padStart(2, "0") }), text, swatch);
  rows.append(a);
}
document.querySelector("a.mail").href = `mailto:${EMAIL}`;          // the address lives in content.js
document.title = `${PERSON.name} — Selected work`;

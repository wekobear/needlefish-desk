// The CV page: the one-page version of the portfolio.
import { PROJECTS, EMAIL } from "../js/content.js";

document.querySelector("a.mail").href = `mailto:${EMAIL}`;          // the address lives in content.js

document.getElementById("work").append(...PROJECTS.map((p) => {
  const li = document.createElement("li");
  const a = document.createElement("a");
  a.href = `./case.html?id=${p.id}`;
  const strong = document.createElement("strong");
  strong.textContent = p.title;
  a.append(strong);
  const span = document.createElement("span");
  span.textContent = p.meta;
  li.append(a, span);
  return li;
}));

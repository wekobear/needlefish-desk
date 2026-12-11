// Turns what Blender produced (build/) into what the page loads (site/models/), then writes a
// build stamp that the page appends to every scene file, so a browser never mixes a new page
// with a cached old scene.
//   build/lightmaps/LM_*.png + bake.json → lightmaps/desktop/LM_*.webp, lightmaps/mobile/LM_*.webp (1024), manifest.json
//   tex/sketch_spread_*.png             → sketch/desktop/spread_*.webp, sketch/mobile/spread_*.webp (half size)
//   tex/phone_screen.png                → phone/screen.webp
//   build/covers/*.png                  → covers/*.webp (when blender/stills.py has rendered them)
//   build/ipad/*.png                    → ipad/*.webp
//   build/pano.hdr → env/room.hdr;  build/og.png → og.png;  blender/stills.py writes the monitor's wallpaper straight into tex/
//   node tools/build.mjs
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdir, readFile, readdir, writeFile, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(ROOT, "build"), MODELS = join(ROOT, "site", "models"), TEX = join(MODELS, "tex");
const WEBP = 88;                                      // lossy WebP quality for the light maps (they are smooth)
const stamp = () => new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);

async function toWebP(from, to, { width, quality = WEBP } = {}) {
  const img = await loadImage(from);
  const c = createCanvas(width ?? img.width, width ? Math.round(width * img.height / img.width) : img.height);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  await mkdir(dirname(to), { recursive: true });
  const buffer = c.toBuffer("image/webp", quality);
  await writeFile(to, buffer);
  return buffer.length;
}

async function lightmaps() {
  const file = join(BUILD, "lightmaps", "bake.json");
  if (!existsSync(file)) { console.warn("build/lightmaps/bake.json is missing: run the bake first (npm run bake)"); return null; }
  const bake = JSON.parse(await readFile(file, "utf8"));
  const names = (await readdir(join(BUILD, "lightmaps"))).filter((f) => f.endsWith(".png") && f.startsWith("LM_")).map((f) => f.slice(0, -4));
  const manifest = { gamma: bake.gamma, layers: bake.layers, sizes: bake.sizes, maps: {} };
  let bytes = 0;
  for (const name of names) {
    const from = join(BUILD, "lightmaps", name + ".png");
    bytes += await toWebP(from, join(MODELS, "lightmaps", "desktop", name + ".webp"));
    bytes += await toWebP(from, join(MODELS, "lightmaps", "mobile", name + ".webp"), { width: 1024 });
    manifest.maps[name] = bake.maps[name]?.scale ?? 1;
  }
  await writeFile(join(MODELS, "lightmaps", "manifest.json"), JSON.stringify(manifest, null, 1));
  console.log(`light maps: ${names.length} × (desktop + mobile), ${(bytes / 1e6).toFixed(2)} MB`);
}

async function pages() {
  let bytes = 0;
  for (const n of [1, 2, 3]) {
    const from = join(TEX, `sketch_spread_${n}.png`);
    if (!existsSync(from)) continue;
    bytes += await toWebP(from, join(MODELS, "sketch", "desktop", `spread_${n}.webp`), { width: 4096, quality: 84 });
    bytes += await toWebP(from, join(MODELS, "sketch", "mobile", `spread_${n}.webp`), { width: 2048, quality: 84 });
  }
  bytes += await toWebP(join(TEX, "phone_screen.png"), join(MODELS, "phone", "screen.webp"), { quality: 86 });
  console.log(`sketchbook spreads + phone screen: ${(bytes / 1e6).toFixed(2)} MB`);
}

/** what blender/stills.py rendered, if it has: the List's covers, the tablet's stills, the reflections' panorama */
async function stills() {
  let bytes = 0;
  for (const [dir, out] of [["covers", "covers"], ["ipad", "ipad"]]) {
    const from = join(BUILD, dir);
    if (!existsSync(from)) continue;
    for (const f of await readdir(from)) {
      if (f.endsWith(".png")) bytes += await toWebP(join(from, f), join(MODELS, out, f.replace(".png", ".webp")), { quality: 86 });
      if (f.endsWith(".mp4")) await copyFile(join(from, f), join(MODELS, out, f));
    }
  }
  for (const [from, to] of [["pano.hdr", "env/room.hdr"], ["og.png", "../og.png"]]) {   // the reflections' panorama; the link preview
    if (existsSync(join(BUILD, from))) await copyFile(join(BUILD, from), join(MODELS, to));
  }
  console.log(`stills: ${(bytes / 1e6).toFixed(2)} MB`);
}

// phones load models/desk_mobile.glb: until there is a lighter cut of the scene, it is the same file
if (existsSync(join(MODELS, "desk.glb"))) await copyFile(join(MODELS, "desk.glb"), join(MODELS, "desk_mobile.glb"));

const version = stamp();
await lightmaps();
await pages();
await stills();
await writeFile(join(MODELS, "build.json"), JSON.stringify({ version }) + "\n");
console.log("build stamp", version);

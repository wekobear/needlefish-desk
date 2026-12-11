// Runs one of the Blender steps with the right arguments, so the whole pipeline is a few npm scripts:
//   node tools/blender.mjs build  [--preview]        blender/build.py   → build/desk.blend
//   node tools/blender.mjs bake   [--samples 1024]   blender/bake.py    → light maps + site/models/desk.glb
//   node tools/blender.mjs stills [--fast]            blender/stills.py  → covers, panorama, wallpaper, the tablet's loops
//   node tools/blender.mjs preview [-- --samples 64 CAM_Main]  blender/preview.py → build/preview/ (to compare with the page)
// The Blender binary: $BLENDER, or /Applications/Blender.app on a Mac, or `blender` on the PATH.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAC = "/Applications/Blender.app/Contents/MacOS/Blender";
const bin = process.env.BLENDER || (existsSync(MAC) ? MAC : "blender");
const [step, ...rest] = process.argv.slice(2);
if (!["build", "bake", "stills", "preview"].includes(step)) { console.error("usage: node tools/blender.mjs build|bake|stills|preview [-- …]"); process.exit(2); }

const child = spawn(bin, ["-b", "--factory-startup", "--python", join(ROOT, "blender", `${step}.py`), "--", ...rest], { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));

// A small static server for site/ — the page loads modules, a model and light maps, so it needs
// http:// (opening the file directly would be blocked by the browser).
//   node tools/serve.mjs [port]      (default 4317)
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "site");
const PORT = Number(process.argv[2]) || 4317;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".hdr": "application/octet-stream",
  ".woff2": "font/woff2", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".ico": "image/x-icon", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json" };

createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let file = normalize(join(ROOT, decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    if (statSync(file).isDirectory()) file = join(file, "index.html");
    const { size, mtime } = statSync(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Content-Length": size, "Cache-Control": "no-cache", "Last-Modified": mtime.toUTCString(),
      // the case pages are shown in an iframe by the page itself
      "Content-Security-Policy": "frame-ancestors 'self'" });
    createReadStream(file).pipe(res);
  } catch (error) {
    if (res.headersSent) { res.destroy(); return; }
    console.error(error.message, req.url);
    res.writeHead(error.code === "ENOENT" ? 404 : 500, { "Content-Type": "text/plain" }).end(error.code === "ENOENT" ? "Not found" : "Server error");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`desk: http://127.0.0.1:${PORT}/`));

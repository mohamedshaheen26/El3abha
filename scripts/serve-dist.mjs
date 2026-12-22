// Serves dist/ the way the deployment does, so the landing page can be seen at
// the root locally.
//
// `npm start` cannot show it: the dev server only knows the app in app/, it
// never runs scripts/build-landing.mjs, and app/index.tsx redirects to /play.
// The landing page exists only in the exported build, so preview the export:
//
//   npm run preview:web
//
// An existing file wins, "/" is the landing home page, "/games", "/download" and
// "/faq" are the other three landing pages, and every other path is the app
// shell, which is what vercel.json does.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const dist = process.argv[2] || "dist";
const port = Number(process.env.PORT || 4173);

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

// The clean URLs the deployment serves, mapped to the files that hold them.
const PAGES = { "/games": "/games.html", "/download": "/download.html", "/faq": "/faq.html" };

async function fileAt(pathname) {
  const clean = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  const full = join(dist, clean);

  try {
    const info = await stat(full);
    if (info.isFile()) return full;
  } catch {}

  return null;
}

createServer(async (req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);
  const target = pathname === "/" ? "/index.html" : PAGES[pathname] || pathname;
  const file = (await fileAt(target)) || join(dist, "app.html");

  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": types[extname(file)] || "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found: build the site first with npm run preview:web");
  }
}).listen(port, () => {
  console.log(`landing page at http://localhost:${port}/`);
  console.log(`the app at   http://localhost:${port}/play`);
});

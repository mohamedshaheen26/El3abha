// The landing page owns the site root, and the Expo web app keeps every one of
// its own routes. Expo exports a single-page shell to dist/index.html, so after
// the export the shell moves to dist/app.html and the landing page takes its
// place at dist/index.html. vercel.json sends every other path to /app.html.
import { copyFileSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");
const shell = join(dist, "index.html");
const landing = join(root, "landing", "index.html");

if (!existsSync(shell)) {
  console.error("build-landing: dist/index.html is missing. Run `npx expo export --platform web` first.");
  process.exit(1);
}

if (!existsSync(landing)) {
  console.error("build-landing: landing/index.html is missing.");
  process.exit(1);
}

if (existsSync(join(dist, "app.html"))) {
  console.error("build-landing: dist/app.html already exists, so the export was not clean.");
  process.exit(1);
}

renameSync(shell, join(dist, "app.html"));
copyFileSync(landing, shell);

console.log("build-landing: landing page at /, app shell at /app.html");

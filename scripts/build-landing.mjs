// The landing page owns the site root, and the Expo web app keeps every one of
// its own routes. Expo exports a single-page shell to dist/index.html, so after
// the export the shell moves to dist/app.html and the landing page takes its
// place at dist/index.html. vercel.json sends every other path to /app.html.
import { copyFileSync, cpSync, existsSync, renameSync } from "node:fs";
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

// The landing page's own images, at the paths it asks for.
const images = join(root, "landing", "img");
if (existsSync(images)) cpSync(images, join(dist, "img"), { recursive: true });

console.log("build-landing: landing page at /, app shell at /app.html");

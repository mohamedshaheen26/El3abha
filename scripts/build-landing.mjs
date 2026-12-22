// The landing pages own the public routes, and the Expo web app keeps every one
// of its own routes.
//
// Expo exports a single-page shell to dist/index.html, so after the export the
// shell moves to dist/app.html and the four landing pages take the routes the
// visitor sees: "/", "/games", "/download" and "/faq". vercel.json maps those
// clean URLs to the files and sends every other path to /app.html, which is why
// a room link like /room/<id> still opens the app directly.
import { copyFileSync, cpSync, existsSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");
const shell = join(dist, "index.html");
const landingDir = join(root, "landing");

const PAGES = ["index.html", "games.html", "download.html", "faq.html"];
const ASSETS = ["styles.css", "site.js", "icons.svg"];

if (!existsSync(shell)) {
  console.error("build-landing: dist/index.html is missing. Run `npx expo export --platform web` first.");
  process.exit(1);
}

for (const page of PAGES) {
  if (!existsSync(join(landingDir, page))) {
    console.error(`build-landing: landing/${page} is missing.`);
    process.exit(1);
  }
}

if (existsSync(join(dist, "app.html"))) {
  console.error("build-landing: dist/app.html already exists, so the export was not clean.");
  process.exit(1);
}

renameSync(shell, join(dist, "app.html"));

for (const page of PAGES) {
  copyFileSync(join(landingDir, page), join(dist, page));
}

for (const asset of ASSETS) {
  copyFileSync(join(landingDir, asset), join(dist, asset));
}

// The pages' own images, at the paths they ask for. The hero options kept for
// later stay in the repository and are not shipped.
const images = join(landingDir, "img");
if (existsSync(images)) cpSync(images, join(dist, "img"), { recursive: true });

console.log(
  `build-landing: ${PAGES.join(", ")} at /, /games, /download, /faq; app shell at /app.html`,
);

// The landing pages own the public routes, and the Expo web app keeps every one
// of its own routes.
//
// Expo exports a single-page shell to dist/index.html, so after the export the
// shell moves to dist/app.html and the four landing pages take the routes the
// visitor sees: "/", "/games", "/download" and "/faq". vercel.json maps those
// clean URLs to the files and sends every other path to /app.html, which is why
// a room link like /room/<id> still opens the app directly.
import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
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

// The APK the pages link to is named after the app version, so a download lands
// on the phone as El3abha-1.0.0.apk instead of an anonymous file. The name comes
// from app.json, the same field the Android workflow names the release asset
// with, so bumping the version moves both in one step. The pages carry the
// placeholder __APK_FILE__ where the name belongs.
const appJson = JSON.parse(readFileSync(join(root, "app.json"), "utf8"));
const appVersion = String(appJson?.expo?.version ?? "").trim();

if (!appVersion) {
  console.error("build-landing: app.json has no expo.version, so the APK file name cannot be built.");
  process.exit(1);
}

const apkFile = `El3abha-${appVersion}.apk`;

for (const page of PAGES) {
  const target = join(dist, page);
  copyFileSync(join(landingDir, page), target);

  const filled = readFileSync(target, "utf8").replaceAll("__APK_FILE__", apkFile);
  writeFileSync(target, filled);

  if (filled.includes("__APK_FILE__")) {
    console.error(`build-landing: ${page} still holds an unfilled APK file name.`);
    process.exit(1);
  }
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
console.log(`build-landing: the APK the pages link to is ${apkFile}`);

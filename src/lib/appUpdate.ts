import * as Application from "expo-application";
import * as Device from "expo-device";
import { Linking, Platform } from "react-native";

import { readString, writeString } from "@/lib/storage";

// The release the Android workflow republishes on every push to main: it
// replaces the assets in place, so these two addresses never change.
const RELEASE_URL =
  "https://github.com/mohamedshaheen26/El3abha/releases/download/apk-latest";
const UNIVERSAL_APK = `${RELEASE_URL}/el3abha.apk`;
// version.json is written by the same job that uploads the APKs, so it always
// describes the files sitting at those addresses. It is a plain release
// download rather than the GitHub API, which answers a limited number of times
// an hour per address and would start refusing the check.
const VERSION_URL = `${RELEASE_URL}/version.json`;

// "بعدين" holds the dialog off for a day, so a player who is mid-game is asked
// once and not on every launch.
const SKIP_KEY = "el3abha:update-skipped";
const SKIP_FOR_MS = 24 * 60 * 60 * 1000;
// A download smaller than this is a fragment or an error page, not an APK: the
// smallest build is tens of megabytes.
const SMALLEST_APK = 5_000_000;

export type InstalledBuild = { versionCode: number; version: string | null };

export type ApkAsset = { url: string; size: number | null };

export type PublishedBuild = {
  versionCode: number;
  version: string | null;
  // The universal APK runs on every phone. The arm64 one carries a single set of
  // native libraries and is less than half the size, so a 64-bit phone takes it.
  universal: ApkAsset;
  arm64: ApkAsset | null;
};

// What the phone actually has installed. Read from the APK's own package
// information rather than from the JS config, so an app that was updated in
// place knows the new number without a rebuild.
export function installedBuild(): InstalledBuild | null {
  if (Platform.OS !== "android") return null;

  const versionCode = Number(Application.nativeBuildVersion);

  if (!Number.isInteger(versionCode) || versionCode <= 0) return null;

  return { versionCode, version: Application.nativeApplicationVersion ?? null };
}

export function assetFor(build: PublishedBuild): ApkAsset {
  if (!build.arm64) return build.universal;

  const architectures = Device.supportedCpuArchitectures ?? [];

  return architectures.includes("arm64-v8a") ? build.arm64 : build.universal;
}

function readAsset(record: Record<string, unknown>, url: string, size: unknown): ApkAsset {
  // The update button only ever hands the phone a file this repository
  // published, so a version.json that points somewhere else is ignored.
  const published =
    typeof url === "string" && url.startsWith(`${RELEASE_URL}/`) ? url : null;
  const bytes = Number(size);

  return {
    url: published ?? UNIVERSAL_APK,
    size: published && Number.isFinite(bytes) && bytes > 0 ? bytes : null,
  };
}

export async function fetchPublishedBuild(): Promise<PublishedBuild | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(VERSION_URL, {
      signal: controller.signal,
      headers: { "Cache-Control": "no-cache" },
    });

    if (!response.ok) return null;

    const body: unknown = await response.json();

    if (!body || typeof body !== "object") return null;

    const record = body as Record<string, unknown>;
    const versionCode = Number(record.versionCode);

    if (!Number.isInteger(versionCode) || versionCode <= 0) return null;

    const universal = readAsset(record, record.apkUrl as string, record.apkSize);
    const arm64Url = record.apkArm64Url;

    return {
      versionCode,
      version: typeof record.version === "string" ? record.version : null,
      universal,
      arm64:
        typeof arm64Url === "string" && arm64Url.startsWith(`${RELEASE_URL}/`)
          ? readAsset(record, arm64Url, record.apkArm64Size)
          : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function skippedUpdate(versionCode: number) {
  const stored = readString(SKIP_KEY);

  if (!stored) return false;

  const [code, at] = stored.split(":");
  const when = Number(at);

  return Number(code) === versionCode && Number.isFinite(when) && Date.now() - when < SKIP_FOR_MS;
}

export function skipUpdate(versionCode: number) {
  writeString(SKIP_KEY, `${versionCode}:${Date.now()}`);
}

// The APK is pulled into the app's own cache, so the player never opens a
// browser or looks for a file in Downloads: the only thing left is the Android
// install screen.
//
// The file is checked against the size the release published for it, because a
// download that stopped early, or a page served instead of the file, is exactly
// what the installer answers with "there was a problem parsing the package".
export async function downloadUpdate(
  build: PublishedBuild,
  onProgress: (fraction: number) => void,
): Promise<string | null> {
  const FileSystem = await import("expo-file-system/legacy");
  const asset = assetFor(build);
  const folder = `${FileSystem.cacheDirectory ?? ""}updates/`;
  const name = asset === build.arm64 ? "arm64" : "universal";
  const target = `${folder}el3abha-${build.versionCode}-${name}.apk`;
  const complete = (bytes: number) =>
    asset.size ? bytes === asset.size : bytes > SMALLEST_APK;

  await FileSystem.makeDirectoryAsync(folder, { intermediates: true }).catch(() => undefined);

  // A download that finished on an earlier launch is used instead of pulling
  // the same tens of megabytes again over the player's data.
  const existing = await FileSystem.getInfoAsync(target).catch(() => null);

  if (existing?.exists && complete(existing.size ?? 0)) {
    onProgress(1);
    return target;
  }

  if (existing?.exists) await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);

  const task = FileSystem.createDownloadResumable(asset.url, target, {}, (progress) => {
    if (progress.totalBytesExpectedToWrite > 0) {
      onProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
    }
  });

  const result = await task.downloadAsync();

  if (!result || (result.status !== 200 && result.status !== 206)) return null;

  const written = await FileSystem.getInfoAsync(target).catch(() => null);

  if (!written?.exists || !complete(written.size ?? 0)) {
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
    return null;
  }

  onProgress(1);

  return target;
}

// expo-intent-launcher keeps one launch pending at a time and refuses a second
// one until the first returns, so a second tap while the installer is open has
// to be answered here instead of by throwing.
let installerInFlight = false;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Handing the file to the system installer. Android will not let an app install
// a package by itself: the most an app can do is open the install screen with
// the file, which is what this does.
export async function openInstaller(fileUri: string): Promise<"opened" | "failed"> {
  if (Platform.OS !== "android") return "failed";
  if (installerInFlight) return "opened";

  try {
    const FileSystem = await import("expo-file-system/legacy");
    const { startActivityAsync } = await import("expo-intent-launcher");
    // The installer is another process: it can only read our cache through the
    // provider's content:// address, not through the file:// path.
    const contentUri = await FileSystem.getContentUriAsync(fileUri);

    installerInFlight = true;

    const launched = startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      type: "application/vnd.android.package-archive",
      // FLAG_GRANT_READ_URI_PERMISSION: the read permission for that one file
      // travels with the intent, and without it the installer gets nothing.
      flags: 1,
    }).finally(() => {
      installerInFlight = false;
    });

    // A refusal comes back at once; a launch that worked does not answer until
    // the installer is closed, which can be a minute later.
    const outcome = await Promise.race([
      launched.then(
        () => "opened" as const,
        () => "failed" as const,
      ),
      sleep(1500).then(() => "opened" as const),
    ]);

    return outcome;
  } catch {
    installerInFlight = false;
    return "failed";
  }
}

// Android 8 and later make the player allow installs from this app once. Without
// it the installer stops on its own "not allowed" screen, so the dialog sends
// them straight to the switch instead of leaving them there.
export async function openInstallSettings(): Promise<boolean> {
  if (Platform.OS !== "android") return false;

  try {
    const { startActivityAsync } = await import("expo-intent-launcher");

    await startActivityAsync("android.settings.MANAGE_UNKNOWN_APP_SOURCES", {
      data: `package:${Application.applicationId ?? "com.example.el3abha"}`,
    });

    return true;
  } catch {
    return false;
  }
}

// The last resort: the same file in the browser, which the player taps and
// installs himself.
export async function openDownloadPage() {
  try {
    await Linking.openURL(UNIVERSAL_APK);
    return true;
  } catch {
    return false;
  }
}

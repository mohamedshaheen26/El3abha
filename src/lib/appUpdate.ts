import * as Application from "expo-application";
import { Linking, Platform } from "react-native";

import { readString, writeString } from "@/lib/storage";

// The release the Android workflow republishes on every push to main: it
// replaces the assets in place, so these two addresses never change.
const RELEASE_URL =
  "https://github.com/mohamedshaheen26/El3abha/releases/download/apk-latest";
const APK_URL = `${RELEASE_URL}/el3abha.apk`;
// version.json is written by the same job that uploads the APK, so it always
// describes the file sitting at APK_URL. It is a plain release download rather
// than the GitHub API, which answers a limited number of times an hour per
// address and would start refusing the check.
const VERSION_URL = `${RELEASE_URL}/version.json`;

// "بعدين" holds the dialog off for a day, so a player who is mid-game is asked
// once and not on every launch.
const SKIP_KEY = "el3abha:update-skipped";
const SKIP_FOR_MS = 24 * 60 * 60 * 1000;
// A download under this is a leftover fragment from an interrupted run, not an
// APK: the smallest build is tens of megabytes.
const SMALLEST_APK = 5_000_000;

export type InstalledBuild = { versionCode: number; version: string | null };

export type PublishedBuild = {
  versionCode: number;
  version: string | null;
  apkUrl: string;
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

    // The update button only ever hands the phone a file this repository
    // published, so a version.json that points somewhere else is ignored
    // instead of followed.
    const apkUrl =
      typeof record.apkUrl === "string" && record.apkUrl.startsWith(`${RELEASE_URL}/`)
        ? record.apkUrl
        : APK_URL;

    return {
      versionCode,
      version: typeof record.version === "string" ? record.version : null,
      apkUrl,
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
export async function downloadUpdate(
  build: PublishedBuild,
  onProgress: (fraction: number) => void,
): Promise<string | null> {
  const FileSystem = await import("expo-file-system/legacy");
  const folder = `${FileSystem.cacheDirectory ?? ""}updates/`;
  const target = `${folder}el3abha-${build.versionCode}.apk`;

  await FileSystem.makeDirectoryAsync(folder, { intermediates: true }).catch(() => undefined);

  // A download that finished on an earlier launch is used instead of pulling
  // the same tens of megabytes again over the player's data.
  const existing = await FileSystem.getInfoAsync(target).catch(() => null);

  if (existing?.exists && (existing.size ?? 0) > SMALLEST_APK) {
    onProgress(1);
    return target;
  }

  const task = FileSystem.createDownloadResumable(build.apkUrl, target, {}, (progress) => {
    if (progress.totalBytesExpectedToWrite > 0) {
      onProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
    }
  });

  const result = await task.downloadAsync();

  return result?.uri ?? null;
}

// Handing the file to the system installer. Android will not let an app install
// a package by itself: the most an app can do is open the install screen with
// the file, which is what this does.
export async function openInstaller(fileUri: string): Promise<boolean> {
  if (Platform.OS !== "android") return false;

  try {
    const FileSystem = await import("expo-file-system/legacy");
    const { startActivityAsync } = await import("expo-intent-launcher");
    // The installer is another process: it can only read our cache through the
    // provider's content:// address, not through the file:// path.
    const contentUri = await FileSystem.getContentUriAsync(fileUri);

    await startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      type: "application/vnd.android.package-archive",
      // FLAG_GRANT_READ_URI_PERMISSION: the read permission for that one file
      // travels with the intent, and without it the installer gets nothing.
      flags: 1,
    });

    return true;
  } catch {
    return false;
  }
}

// The last resort when the phone refuses to open the installer: the same file
// in the browser, which the player taps and installs himself.
export async function openDownloadPage() {
  try {
    await Linking.openURL(APK_URL);
    return true;
  } catch {
    return false;
  }
}

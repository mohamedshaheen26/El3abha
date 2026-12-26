import * as Application from "expo-application";
import { Linking, Platform } from "react-native";

import { SITE_URL } from "@/lib/site";
import { readString, writeString } from "@/lib/storage";

// The release the Android workflow republishes on every push to main: it
// replaces the assets in place, so this address never changes.
const RELEASE_URL =
  "https://github.com/mohamedshaheen26/El3abha/releases/download/apk-latest";
// version.json is written by the same job that uploads the APK, so it always
// describes the file the download page hands out. It is a plain release
// download rather than the GitHub API, which answers a limited number of times
// an hour per address and would start refusing the check.
const VERSION_URL = `${RELEASE_URL}/version.json`;

// Where the update button sends the player: the site's own download page, which
// holds the APK link and the steps. The download happens in the browser and the
// install in Android's installer, the path the player already knows; the app
// itself never handles the file.
export const DOWNLOAD_PAGE_URL = `${SITE_URL}/download`;

// "بعدين" holds the dialog off for a day, so a player who is mid-game is asked
// once and not on every launch.
const SKIP_KEY = "el3abha:update-skipped";
const SKIP_FOR_MS = 24 * 60 * 60 * 1000;

export type InstalledBuild = { versionCode: number; version: string | null };

export type PublishedBuild = { versionCode: number; version: string | null };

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

    return {
      versionCode,
      version: typeof record.version === "string" ? record.version : null,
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

// The one thing the dialog's button does: hand the player to the download page
// in the browser. Nothing is downloaded or installed from inside the app.
export async function openDownloadPage(): Promise<boolean> {
  try {
    await Linking.openURL(DOWNLOAD_PAGE_URL);
    return true;
  } catch {
    return false;
  }
}

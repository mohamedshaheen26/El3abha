import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  downloadUpdate,
  fetchPublishedBuild,
  installedBuild,
  openDownloadPage,
  openInstallSettings,
  openInstaller,
  skipUpdate,
  skippedUpdate,
  type PublishedBuild,
} from "@/lib/appUpdate";

export type UpdateState =
  | { phase: "hidden" }
  | { phase: "downloading"; build: PublishedBuild; progress: number }
  | { phase: "ready"; build: PublishedBuild; fileUri: string }
  | { phase: "done"; build: PublishedBuild }
  // The install screen was opened and the app came back without a new version.
  | { phase: "blocked"; build: PublishedBuild }
  | { phase: "failed"; build: PublishedBuild };

// The check runs once per launch, a moment after the first screen is up so it
// never competes with the page for the network or the frame.
const CHECK_DELAY_MS = 1500;

export function useAppUpdate() {
  const [state, setState] = useState<UpdateState>({ phase: "hidden" });
  const current = useRef<UpdateState>({ phase: "hidden" });
  const fileUri = useRef<string | null>(null);
  const started = useRef(false);
  // True between opening the install screen and coming back to the app, which
  // is how a return without a new version is told apart from a return from the
  // "allow installs" settings screen.
  const installPending = useRef(false);

  const move = useCallback((next: UpdateState) => {
    current.current = next;
    setState(next);
  }, []);

  const download = useCallback(
    async (build: PublishedBuild) => {
      move({ phase: "downloading", build, progress: 0 });

      const downloaded = await downloadUpdate(build, (fraction) => {
        const now = current.current;

        if (now.phase === "downloading" && fraction - now.progress > 0.01) {
          move({ ...now, progress: fraction });
        }
      }).catch(() => null);

      // The dialog may have been dismissed while the file was arriving: a hidden
      // state stays hidden.
      if (current.current.phase !== "downloading") return;

      if (downloaded) {
        fileUri.current = downloaded;
        move({ phase: "ready", build, fileUri: downloaded });
      } else {
        move({ phase: "failed", build });
      }
    },
    [move],
  );

  useEffect(() => {
    if (started.current) return;

    started.current = true;

    // A development build carries no real version number, and only Android can
    // install an APK.
    if (__DEV__) return;

    let cancelled = false;

    const timer = setTimeout(async () => {
      const installed = installedBuild();

      if (!installed) return;

      const published = await fetchPublishedBuild();

      if (cancelled || !published) return;
      if (published.versionCode <= installed.versionCode) return;
      if (skippedUpdate(published.versionCode)) return;

      void download(published);
    }, CHECK_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [download]);

  // Coming back from the install screen, or from the settings screen that
  // allows installs, is the only way to know how an install went: it happens
  // outside the app and reports nothing.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;

      const now = current.current;

      if (now.phase !== "ready" && now.phase !== "blocked") return;

      const installed = installedBuild();

      if (installed && installed.versionCode >= now.build.versionCode) {
        installPending.current = false;
        move({ phase: "done", build: now.build });
        return;
      }

      if (installPending.current) {
        installPending.current = false;
        move({ phase: "blocked", build: now.build });
        return;
      }

      // Back from the settings screen with nothing installed: the button is
      // live again on the file already on the phone.
      if (now.phase === "blocked" && fileUri.current) {
        move({ phase: "ready", build: now.build, fileUri: fileUri.current });
      }
    });

    return () => subscription.remove();
  }, [move]);

  // One tap: the system install screen opens on the file already on the phone.
  const update = useCallback(async () => {
    const now = current.current;

    if (now.phase !== "ready") return;

    installPending.current = true;

    const outcome = await openInstaller(now.fileUri);

    if (outcome === "failed") {
      installPending.current = false;
      move({ phase: "blocked", build: now.build });
    }
  }, [move]);

  // Android's own switch for allowing installs from this app.
  const allow = useCallback(async () => {
    const opened = await openInstallSettings();

    if (!opened) await openDownloadPage();
  }, []);

  const retry = useCallback(() => {
    const now = current.current;

    if (now.phase === "failed") void download(now.build);
  }, [download]);

  const dismiss = useCallback(() => {
    installPending.current = false;
    move({ phase: "hidden" });
  }, [move]);

  const later = useCallback(() => {
    const now = current.current;

    if (now.phase !== "hidden") skipUpdate(now.build.versionCode);

    dismiss();
  }, [dismiss]);

  return { state, update, allow, retry, dismiss, later };
}

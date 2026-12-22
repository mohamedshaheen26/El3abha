import { useCallback, useEffect, useRef, useState } from "react";

import {
  downloadUpdate,
  fetchPublishedBuild,
  installedBuild,
  openDownloadPage,
  openInstaller,
  skipUpdate,
  skippedUpdate,
  type PublishedBuild,
} from "@/lib/appUpdate";

export type UpdateState =
  | { phase: "hidden" }
  | { phase: "downloading"; build: PublishedBuild; progress: number }
  | { phase: "ready"; build: PublishedBuild; fileUri: string }
  | { phase: "failed"; build: PublishedBuild };

// The check runs once per launch, a moment after the first screen is up so it
// never competes with the page for the network or the frame.
const CHECK_DELAY_MS = 1500;

export function useAppUpdate() {
  const [state, setState] = useState<UpdateState>({ phase: "hidden" });
  const started = useRef(false);

  const download = useCallback(async (build: PublishedBuild) => {
    setState({ phase: "downloading", build, progress: 0 });

    const fileUri = await downloadUpdate(build, (fraction) => {
      setState((current) =>
        current.phase === "downloading" && fraction - current.progress > 0.01
          ? { ...current, progress: fraction }
          : current,
      );
    }).catch(() => null);

    // The dialog may have been dismissed while the file was arriving: a hidden
    // state stays hidden.
    setState((current) =>
      current.phase !== "downloading"
        ? current
        : fileUri
          ? { phase: "ready", build, fileUri }
          : { phase: "failed", build },
    );
  }, []);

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

  // One tap: the system install screen opens on the file already on the phone.
  const update = useCallback(async () => {
    if (state.phase !== "ready") return;

    const opened = await openInstaller(state.fileUri);

    // A phone that refuses the intent still gets the update, one browser tap
    // further away.
    if (!opened) await openDownloadPage();
  }, [state]);

  const retry = useCallback(() => {
    if (state.phase === "failed") void download(state.build);
  }, [download, state]);

  const later = useCallback(() => {
    if (state.phase !== "hidden") skipUpdate(state.build.versionCode);
    setState({ phase: "hidden" });
  }, [state]);

  return { state, update, retry, later };
}

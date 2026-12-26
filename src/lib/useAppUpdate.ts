import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchPublishedBuild,
  installedBuild,
  openDownloadPage,
  skipUpdate,
  skippedUpdate,
  type PublishedBuild,
} from "@/lib/appUpdate";

export type UpdateState =
  | { phase: "hidden" }
  | { phase: "available"; build: PublishedBuild }
  // The phone would not open the browser: the player is still on the old build,
  // and the dialog stays up and says so instead of vanishing with nothing done.
  | { phase: "blocked"; build: PublishedBuild };

// The check runs once per launch, a moment after the first screen is up so it
// never competes with the page for the network or the frame.
const CHECK_DELAY_MS = 1500;

export function useAppUpdate() {
  const [state, setState] = useState<UpdateState>({ phase: "hidden" });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;

    started.current = true;

    // A development build carries no real version number, and only Android has
    // an APK to install.
    if (__DEV__) return;

    let cancelled = false;

    const timer = setTimeout(async () => {
      const installed = installedBuild();

      if (!installed) return;

      const published = await fetchPublishedBuild();

      if (cancelled || !published) return;
      if (published.versionCode <= installed.versionCode) return;
      if (skippedUpdate(published.versionCode)) return;

      setState({ phase: "available", build: published });
    }, CHECK_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  // One tap: the download page opens in the browser and the dialog gets out of
  // the way. A phone with no browser to open it stays on the dialog.
  const download = useCallback(async () => {
    if (state.phase === "hidden") return;

    const opened = await openDownloadPage();

    setState(opened ? { phase: "hidden" } : { phase: "blocked", build: state.build });
  }, [state]);

  const later = useCallback(() => {
    if (state.phase !== "hidden") skipUpdate(state.build.versionCode);
    setState({ phase: "hidden" });
  }, [state]);

  return { state, download, later };
}

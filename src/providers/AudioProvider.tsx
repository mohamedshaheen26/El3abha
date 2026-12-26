import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import {
  isEffectsOn,
  isMusicOn,
  setEffectsOn as setEffectsStored,
  setMusicOn as setMusicStored,
  setMusicWanted,
  startAudio,
  subscribeAudio,
} from "@/lib/audio";
import { useAuth } from "@/providers/AuthProvider";

type AudioContextValue = {
  effectsOn: boolean;
  musicOn: boolean;
  setEffectsOn: (on: boolean) => void;
  setMusicOn: (on: boolean) => void;
};

const AudioContext = createContext<AudioContextValue | null>(null);

// Holds the two switches and the music's place in the app: it starts when there
// is a session and stops when there is none, and it is the same player for every
// screen, so moving around never restarts the loop.
export function AudioProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [effectsOn, setEffects] = useState(true);
  const [musicOn, setMusic] = useState(true);

  useEffect(() => {
    startAudio();
    setEffects(isEffectsOn());
    setMusic(isMusicOn());

    return subscribeAudio(() => {
      setEffects(isEffectsOn());
      setMusic(isMusicOn());
    });
  }, []);

  useEffect(() => {
    setMusicWanted(Boolean(session));
  }, [session]);

  const setEffectsOn = useCallback((on: boolean) => setEffectsStored(on), []);
  const setMusicOn = useCallback((on: boolean) => setMusicStored(on), []);

  return (
    <AudioContext.Provider value={{ effectsOn, musicOn, setEffectsOn, setMusicOn }}>
      {children}
    </AudioContext.Provider>
  );
}

export function useAudioSettings(): AudioContextValue {
  const value = useContext(AudioContext);

  if (!value) throw new Error("useAudioSettings is used outside AudioProvider.");

  return value;
}

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { AppState, Platform } from "react-native";

import { readString, writeString } from "./storage";

// Every sound the game makes, by event rather than by file: the screens ask for
// "a correct guess", never for a clip, so the set can change in one place.
export type SoundEvent =
  | "tap"
  | "join"
  | "leave"
  | "correct"
  | "wrong"
  | "tick"
  | "timeUp"
  | "reveal"
  | "roundWin";

const EFFECT_SOURCES: Record<SoundEvent, number> = {
  tap: require("../../assets/sounds/01_button_tap.mp3"),
  join: require("../../assets/sounds/02_player_joins.mp3"),
  leave: require("../../assets/sounds/03_player_leaves.mp3"),
  correct: require("../../assets/sounds/04_correct_guess.mp3"),
  wrong: require("../../assets/sounds/05_wrong_guess.mp3"),
  tick: require("../../assets/sounds/06_timer_tick_1s.mp3"),
  timeUp: require("../../assets/sounds/07_time_up.mp3"),
  reveal: require("../../assets/sounds/08_word_revealed.mp3"),
  roundWin: require("../../assets/sounds/09_round_won.mp3"),
};

const MUSIC_SOURCE = require("../../assets/sounds/10_music_loop_calm.mp3");

// How close together the same event may fire. A room where four people guess at
// once should sound like four guesses, not like one clip stacked on itself.
const DEBOUNCE_MS: Record<SoundEvent, number> = {
  tap: 90,
  join: 250,
  leave: 250,
  correct: 250,
  wrong: 200,
  // The tick is the one event that repeats on purpose, once a second.
  tick: 850,
  timeUp: 1500,
  reveal: 1200,
  roundWin: 1500,
};

// The music sits under the game rather than beside it.
const MUSIC_VOLUME = 0.35;
const EFFECTS_VOLUME = 0.9;

// The effects flag is the one the settings row has always written, so a player
// who turned sound off before this build stays off. The music flag is new.
const EFFECTS_KEY = "soundEffects";
const MUSIC_KEY = "soundMusic";

function readFlag(key: string): boolean {
  try {
    return readString(key) !== "off";
  } catch {
    // A storage that cannot be read is not a reason to be silent.
    return true;
  }
}

const players = new Map<SoundEvent, AudioPlayer>();
const lastPlayed = new Map<SoundEvent, number>();

let music: AudioPlayer | null = null;
// What the player chose, and whether the app is in front of him: the music plays
// only when both are true, and neither restarts it when the other changes.
let effectsOn = true;
let musicOn = true;
let inForeground = true;
let started = false;
let musicWanted = false;

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeAudio(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isEffectsOn(): boolean {
  return effectsOn;
}

export function isMusicOn(): boolean {
  return musicOn;
}

// Loads every clip once, before anything asks for one, so the first tap of a
// round is as quick as the tenth. A clip that fails to load is dropped: the
// game plays on without that one sound.
export function startAudio(): void {
  if (started) return;
  started = true;

  effectsOn = readFlag(EFFECTS_KEY);
  musicOn = readFlag(MUSIC_KEY);

  // The phone's silent switch wins on iOS: nothing plays in silent mode.
  void setAudioModeAsync({
    playsInSilentMode: false,
    shouldPlayInBackground: false,
    interruptionMode: "mixWithOthers",
  }).catch(() => undefined);

  for (const [event, source] of Object.entries(EFFECT_SOURCES) as [SoundEvent, number][]) {
    try {
      const player = createAudioPlayer(source);

      player.volume = EFFECTS_VOLUME;
      players.set(event, player);
    } catch {
      // No clip for this event; playSound falls back to the haptic alone.
    }
  }

  try {
    const player = createAudioPlayer(MUSIC_SOURCE);

    player.loop = true;
    player.volume = MUSIC_VOLUME;
    music = player;
  } catch {
    music = null;
  }

  AppState.addEventListener("change", (state) => {
    inForeground = state === "active";

    if (!music) return;

    // Out of sight, out of earshot: the music waits rather than restarting when
    // he comes back, so a screen change or a trip to another app never drops it
    // to the top of the loop.
    if (!inForeground) music.pause();
    else if (musicWanted) music.play();
  });
}

export function setEffectsOn(on: boolean): void {
  effectsOn = on;
  writeString(EFFECTS_KEY, on ? "on" : "off");
  emit();
}

export function setMusicOn(on: boolean): void {
  musicOn = on;
  writeString(MUSIC_KEY, on ? "on" : "off");
  syncMusic();
  emit();
}

// The music belongs to a signed-in session and follows the app, not the screen:
// it is started once and left running, so moving between pages changes nothing.
export function setMusicWanted(wanted: boolean): void {
  if (musicWanted === wanted) return;

  musicWanted = wanted;
  syncMusic();
}

function syncMusic(): void {
  if (!music) return;

  if (musicWanted && musicOn && inForeground) {
    if (!music.playing) music.play();
    return;
  }

  if (music.playing) music.pause();
}

// One effect, by event. It never throws and never waits: the caller is a press
// handler or a socket callback, and neither can afford a sound.
export function playSound(event: SoundEvent): void {
  if (!effectsOn) return;

  const now = Date.now();
  const last = lastPlayed.get(event) ?? 0;

  if (now - last < DEBOUNCE_MS[event]) return;

  lastPlayed.set(event, now);

  // The light tap that goes with the sound, on the phone only: the web has no
  // haptics to fire.
  if (Platform.OS !== "web") {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  }

  const player = players.get(event);

  if (!player) return;

  try {
    // One clip at a time: a second press restarts it instead of stacking a copy.
    if (player.playing) {
      void player.seekTo(0).catch(() => undefined);
      return;
    }

    player.play();
  } catch {
    // A player that cannot play is one sound lost, not a broken screen.
  }
}

> Copyright (c) 2026 Mohamed Shaheen. All rights reserved. This code is proprietary and is not licensed for reuse, copying or redistribution. See LICENSE.

# العبها! — El3abha

Party games to play online with your friends. One Expo app runs on Android, iOS and
the web, and the room, the rounds and the scores live in Supabase, so everyone in
the room plays the same round in real time. Arabic-first, with an English toggle.

- Site (landing pages, web app and the Android download):
  https://yalla-nel3ab-starter.vercel.app
- Android APK: the fixed `apk-latest` release,
  https://github.com/mohamedshaheen26/El3abha/releases/tag/apk-latest

## The games

| Game | Players | Round | How it plays |
| --- | --- | --- | --- |
| أتوبيس كومبليت (Bus Complete) | 2–8 | 60 s by default | One letter and up to eight categories: اسم ولد، اسم بنت، حيوان، نبات، جماد، بلاد، أكلة، مهنة. The host picks which are in play or types his own. The first player to fill every cell stops the round for everyone. |
| ارسم وخمن (Draw & Guess) | 2–8 | 90 s by default | One player draws a secret word on the canvas, the rest guess in the chat. A round advances itself when its time is up; the match runs to a target score the host sets. |

Two more cards sit in the library as «قريباً»: تحدي الحروف and بنك المعلومات.

### Bus scoring

- 10 points for an answer nobody else wrote, 5 when another player wrote the same
  word. Answers are compared as normalized words, not by their first letter.
- A word the dictionary knows is accepted straight away. A word it does not know
  goes to the players' vote after the round; the words they accept join the
  dictionary and the round is scored again.
- A tied vote settles at 5 points and does not add the word to the dictionary.
- A round whose clock ran out is closed on the server even with nobody watching,
  and a drawing turn whose player left is skipped while two or more remain.

## Rooms and accounts

- Create a room: pick the game, name the room, pick its code, 2 to 8 players.
- Host settings: game language (Arabic or English), how a round ends (on the
  timer, when a player calls أتوبيس, or both), round length, rounds per match and
  the categories. Drawing rooms also set the target score.
- Join by code, or by the invite link the host copies (`/join/<code>`), which on
  Android opens the app directly.
- Guest play (anonymous sign-in), email and password sign-up and sign-in, forgot
  password, change password.
- Profile: avatar, level, matches played, points and recent matches.
- Everything in a room is live: players and readiness, how many boxes the others
  have filled, the vote and the results. A room nobody is in closes itself, and
  the host can close it for everyone at the end of a match.

## Stack

| Piece | What it does |
| --- | --- |
| Expo SDK 58, React Native 0.88, React 19, TypeScript | the app, one codebase for Android, iOS and web |
| Expo Router | the routes in `app/`, typed |
| Supabase (Postgres, Auth, Realtime, Cron) | rooms, rounds, answers, scores, sign-in, live updates, server-side timeouts |
| react-native-svg | the drawing canvas |
| Vercel | the web app and the landing pages |
| GitHub Actions | builds and publishes the Android APK |

## Requirements

- Node.js 20 (LTS) and npm
- A Supabase project
- Optional: Expo Go on a phone, or Android Studio / Xcode for a simulator

## Setup

1. Install:

   ```bash
   npm install
   npx expo install --fix
   ```

2. Create `.env` in the repo root (it is git-ignored):

   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   # optional: the site the invite links and the update card point at
   EXPO_PUBLIC_SITE_URL=https://yalla-nel3ab-starter.vercel.app
   ```

   Both Supabase values are public client values. Never put a `service_role` or
   secret key in `EXPO_PUBLIC_*` or in the app.

3. Supabase:
   1. Create a project at https://supabase.com/dashboard.
   2. Authentication → enable **Anonymous Sign-ins** (guest play needs it), and
      configure email confirmation if email sign-up is wanted.
   3. SQL Editor → run `supabase/schema.sql`.
   4. Run the rest of `supabase/` in the order below. Each file is additive and
      safe to run once on a database that already has data; several of them
      redefine functions an earlier file created, so the order matters. Every
      file's own header says what it has to run after.
   5. Copy the Project URL and the publishable (or legacy anon) key into `.env`.

   ```text
   schema.sql                    base tables, RLS, create_room and join_room
   rooms-realtime.sql            rooms and players in the Realtime publication
   calculate_bus_round_scores.sql
   kick_room_player.sql
   leave_room.sql
   on_bus_round_finished.sql     scores after a round, and the room back to waiting
   start_next_bus_round.sql
   room_round_end_mode.sql       timer, أتوبيس, or both
   room_round_categories.sql     which categories a round uses
   room_custom_categories.sql    categories the host types himself
   room_round_duration.sql
   room_rounds_per_match.sql
   close_room.sql                the host closing the room for everyone
   match_scores.sql              each player's total for a finished match
   room_name_and_code.sql        the room's name and the code the host picks
   profile_avatar.sql            the avatar on the account, and a profile row per account
   game_functions.sql            the round functions the app calls
   close_overdue_bus_rounds.sql
   round_finish_time.sql         server-stamped finish time, the speed tiebreak
   guest_names.sql
   room_language.sql
   word_normalization.sql
   dictionary.sql
   dictionary_seed.sql           the starting word list
   answer_votes.sql              the vote on words the dictionary does not know
   dictionary_growth.sql
   answer_votes_realtime.sql
   room_lifecycle.sql            when a room stops being a room
   draw_guess.sql                ارسم وخمن: tables, word deal, round functions
   draw_auto_advance.sql
   draw_words.sql                the 296 drawing words
   draw_word_wiring.sql
   draw_round_clock.sql          needs pg_cron with seconds schedules
   draw_departed_drawer.sql
   bus_vote_ties.sql
   ```

   Two files are not part of a fresh setup: `dump_live_functions.sql` is a
   snapshot of the functions as they were live, kept for reference, and
   `cleanup_qa_dictionary_20261212.sql` is the one-off cleanup of the words a QA
   round added.

4. Run:

   ```bash
   npx expo start
   ```

   `a` for Android, `i` for iOS (macOS and Xcode), `w` for the web.

## Web build and landing pages

```bash
npm run export:web    # expo export --platform web, then scripts/build-landing.mjs
npm run preview:web   # the same, then serves dist/ the way the deployment does
```

Vercel runs `npx expo export --platform web && node scripts/build-landing.mjs`
and publishes `dist/` (`vercel.json`). After the export, the Expo single-page
shell moves to `dist/app.html`, and the four static pages in `landing/` take the
public routes:

| Route | File |
| --- | --- |
| `/` | `landing/index.html` |
| `/games` | `landing/games.html` |
| `/download` | `landing/download.html` |
| `/faq` | `landing/faq.html` |
| every other path | the app shell, so `/room/<id>` and `/join/<code>` open the app |

The pages carry both Arabic and English with a toggle and a light and dark theme,
and they read a saved Supabase session to swap the hero's download button for a
play button. `scripts/build-landing.mjs` fills the APK file name into all four
pages from `expo.version` in `app.json`, the same field the Android workflow names
the release assets with, so a version bump renames the file and every link to it
in one step.

## Android APK and in-app updates

`.github/workflows/android-apk.yml` builds an installable APK on GitHub's own
runners, so no Expo account or local Android SDK is needed. It runs on every push
to `main`, on pull requests, and by hand.

- Before the build it stamps a fresh `versionCode` into `app.json`:
  `GITHUB_RUN_NUMBER + 1000`. Android installs an update only over a higher
  `versionCode`, so nothing is bumped by hand.
- `expo prebuild` and gradle build two APKs: `app-universal-release.apk` for any
  phone and a much smaller arm64 one.
- Every build is signed with `android/app/debug.keystore`, the keystore `expo
  prebuild` writes from its own template, so updates install over the app already
  on a phone. Set the `ANDROID_KEYSTORE_BASE64` secret to sign with a private key
  instead. Before publishing, the workflow compares the certificate with the APK
  already on the release and fails if the key changed; a run with
  `allow_signing_change` ticked overrides that.
- It publishes to one fixed release, `apk-latest`, which keeps the same addresses
  forever: `El3abha-<version>.apk`, `El3abha-<version>-arm64.apk` and
  `version.json`. The assets of the previous version are removed in the same run.
- An installed app reads `version.json` shortly after launch, compares its own
  `versionCode` and, when a newer build is published, shows one card, «فيه تحديث
  جديد». «تحميل» opens `/download` in the browser and Android's own installer does
  the rest; «بعدين» holds the card off for a day. The app never downloads or
  installs a file itself, so it needs no install permission.
- The workflow reads `EXPO_PUBLIC_SUPABASE_URL` and
  `EXPO_PUBLIC_SUPABASE_ANON_KEY` from repository secrets, falling back to the
  committed public values.

`android/` and `ios/` are generated by `expo prebuild` and are git-ignored.
The version that names the APK is `expo.version` in `app.json`; `package.json`'s
own `version` field is not used for it.

The whole flow, the signing rules and what it deliberately does not do (no silent
install, no OTA JavaScript updates) are in `docs/app-updates.md`.

## Project layout

```text
app/            Expo Router routes: auth, play, create-room, room, game, draw,
                results, final-results, join, dev
src/features/   one folder per screen, with its view and its hooks
src/services/   the Supabase calls: rooms, busComplete, drawGuess, profile, sessionResults
src/lib/        helpers: app update, realtime, storage, site address, results,
                letters, room code, avatars
src/ui/         shared components: buttons, cards, dialog, headers, icon, avatar
src/theme/      colours, spacing, breakpoints, the light and dark provider
src/providers/  auth and language
src/constants/  letters, Bus and drawing categories, art, guest names
supabase/       SQL: the schema and every feature migration
landing/        the four static pages, styles, site.js and images
scripts/        build-landing, serve-dist, build_dictionary
public/         .well-known/assetlinks.json, the Android app-link verification
docs/           app updates, dictionary, drawing words, round timeouts, design diff, screens
```

## Database

- Tables: `profiles`, `rooms`, `room_players`, `game_sessions`, `game_rounds`,
  `player_answers`, the drawing tables, and the dictionary and vote tables.
- Row level security is on everywhere. Room creation and joining are RPC-only
  (`create_room`, `join_room`). A player writes only their own answers, under
  RLS; scores and everything else a round decides are written by the round
  functions on the server. Do not add client write policies for scores or for
  authoritative game state.
- Realtime carries rooms, players, answers and votes, which is what keeps every
  phone on the same round.
- Supabase Cron closes rounds whose clock ran out and advances drawing turns
  without a client (`close_overdue_bus_rounds`, `draw_round_clock`).
- The dictionary and the vote on new words are described in `docs/dictionary.md`;
  the drawing word list in `docs/draw-words.md`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` / `npm run android` / `npm run ios` / `npm run web` | the Expo dev server, on a device, an Android emulator, an iOS simulator or the browser |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run export:web` | the web export, then the landing pages |
| `npm run preview:web` | the same, then serves `dist/` locally |
| `python3 scripts/build_dictionary.py` | regenerates `supabase/dictionary_seed.sql` from Wikidata (standard library only; `WIKIDATA_CACHE` reuses saved answers) |

## Docs

- `docs/app-updates.md` — the Android APK build, the in-app update card, signing.
- `docs/dictionary.md` — where the words come from, how the vote grows them.
- `docs/draw-words.md` — the drawing words, by category.
- `docs/round-timeout-proposal.md` — closing a round whose clock ran out.
- `docs/design-diff.md` and `docs/screens/` — the screen-by-screen design notes
  and screenshots.

## References

- Expo: https://docs.expo.dev/get-started/create-a-project/
- Expo Router: https://docs.expo.dev/router/introduction/
- Expo + Supabase: https://docs.expo.dev/guides/using-supabase/
- Supabase React Native Auth: https://supabase.com/docs/guides/auth/quickstarts/react-native
- Supabase Cron: https://supabase.com/docs/guides/cron

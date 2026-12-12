# يلا نلعب — Starter

Mobile-first multiplayer party-games starter built with Expo, React Native, TypeScript and Supabase. One Expo Router app targets Android, iOS and Web.

## 1) Requirements

- Node.js LTS
- npm
- Expo Go for an initial device preview (or Android Studio / Xcode simulators)
- A Supabase project

## 2) Install

```bash
npm install
npx expo install --fix
```

Create `.env` from `.env.example` and fill in:

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

The publishable/anon key is intended for client apps. Never put a `service_role` or secret key in `EXPO_PUBLIC_*` or in the app.

## 3) Configure Supabase

1. Create a project at https://supabase.com/dashboard.
2. In Authentication settings, enable **Anonymous Sign-ins**.
3. If using email registration, configure the email confirmation settings.
4. Open SQL Editor and run `supabase/schema.sql`.
5. Run the feature migrations, in this order. Each one is additive and safe to
   run once on a database that already has data:
   - `supabase/game_functions.sql` - the round functions the app calls, the
     scoring columns and the answer update policy (without it no round can start)
   - `supabase/room_round_end_mode.sql` - how a round ends (timer / bus / both)
   - `supabase/room_round_categories.sql` - which categories a room plays
   - `supabase/room_round_duration.sql` - round length, per room
   - `supabase/room_custom_categories.sql` - categories the host types himself
   - `supabase/room_rounds_per_match.sql` - how many rounds a match lasts
   - `supabase/close_room.sql` - the host closing the room for everyone
   - `supabase/match_scores.sql` - each player's points for a finished match, so the profile can show them
   - `supabase/room_name_and_code.sql` - the room's name and a code the host picks when creating it
   - `supabase/profile_avatar.sql` - the avatar each account picked, kept on its profile, and a profile row for every account
   - `supabase/room_language.sql` and `supabase/word_normalization.sql` - room language and answer normalization
   - `supabase/draw_guess.sql` - ارسم وخمن: the drawing game's tables, scoring, word deal and round functions
   - `supabase/draw_auto_advance.sql` - ارسم وخمن: the next drawing starts itself, no lobby between rounds
   - `supabase/draw_words.sql` - the 296 Arabic/English drawing words and category counts
   - `supabase/draw_word_wiring.sql` - switch drawing rooms to those words and their own category settings
   - `supabase/draw_round_clock.sql` - schedule drawing timeouts and round changes on the server (requires pg_cron with seconds schedules)
   - `supabase/bus_vote_ties.sql` - settle tied Bus votes at 5 points without adding the word to the dictionary (after the scoring and answer-vote scripts)
   - `supabase/draw_departed_drawer.sql` - skip abandoned drawing turns if two or more players remain
6. Copy the Project URL and publishable (or legacy anon) key into `.env`.

## 4) Run

```bash
npx expo start
```

- Press `a` for Android (Android Studio/emulator required for emulator).
- Press `i` for iOS (macOS + Xcode required).
- Press `w` for Web.

## 5) Current starter scope

- Expo Router navigation for auth, home, games and profile.
- Arabic-first UI with English toggle.
- Guest sign-in and email/password sign-up/sign-in wired to Supabase Auth.
- Initial relational schema, RLS, and secure RPCs for room creation/joining.
- UI placeholders for room creation and joining; multiplayer room flow is the next implementation step.

## 6) Database model

- `profiles`: public player profile linked to `auth.users`.
- `rooms`: room code, host, game type, capacity and lifecycle.
- `room_players`: members, host flag and ready state.
- `game_sessions`: one played game inside a room.
- `game_rounds`: rounds and game-specific payload.
- `player_answers`: submitted answers. Scores are not client-writable.

Room creation and joining are RPC-only (`create_room`, `join_room`) to validate capacity and room state on the database. Do not add client-side write policies for scores or authoritative game state. Add server-side validation (RPC/Edge Functions) before implementing score calculation.

## 7) Important next steps

1. Connect Supabase and test guest/email auth.
2. Wire Create Room / Join Room screens to the SQL RPCs.
3. Add Realtime subscriptions for room/player changes and Presence for online status.
4. Implement Bus Complete as the first complete game.
5. Add authoritative answer validation and scoring.
6. Add EAS development/production builds and store metadata.

## References

- Expo create project: https://docs.expo.dev/get-started/create-a-project/
- Expo Router: https://docs.expo.dev/router/introduction/
- Expo + Supabase: https://docs.expo.dev/guides/using-supabase/
- Supabase React Native Auth: https://supabase.com/docs/guides/auth/quickstarts/react-native

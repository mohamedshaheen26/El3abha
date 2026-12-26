# In-app updates

An installed app finds its own update, offers one card, «فيه تحديث جديد», and its
one button opens the site's download page in the browser. From there the APK is a
normal browser download and Android's own install screen does the rest. No file is
sent by hand. The download page keeps its address; the APK's own file name follows
the app version, so the file lands on the phone as `El3abha-1.0.0.apk`.

## What happens after a merge to `main`

1. `.github/workflows/android-apk.yml` runs.
2. It stamps a new `versionCode` into `app.json` before the build:
   `GITHUB_RUN_NUMBER + 1000`. Nothing has to be bumped by hand, and the number
   only ever goes up, which is what Android needs to install over an older app.
3. `expo prebuild` and gradle build the APK, signed with the same key as every
   previous build (see below).
4. The fixed release `apk-latest` gets three assets. The APK file names carry
   the version from `app.json`, so the browser saves `El3abha-1.0.0.apk`, and the
   assets of an older version are removed in the same run:
   - `El3abha-<version>.apk` - the universal APK, the one the download page hands out
   - `El3abha-<version>-arm64.apk` - the smaller 64-bit build for manual downloads
   - `version.json` - what the installed app compares itself against
5. On the next launch the app waits 1.5 s, reads `version.json`, compares its own
   `versionCode` with the published one, and when the published one is higher it
   shows the card. «تحميل» opens
   `https://yalla-nel3ab-starter.vercel.app/download` in the browser; «بعدين» holds
   the card off for a day.

The card never downloads or installs anything itself. The download is the browser's
and the install is Android's, which is why the app needs no install permission and
handles no file.

`version.json` is written by the same job that uploads the APK, so it cannot
describe a build that is not the one at the download link. It is read as a plain
release file, not through the GitHub API, which would rate-limit the check.

## What a build needs (already wired)

| Piece | Why |
| --- | --- |
| `expo-application` | The app reads its own installed `versionCode` and version name |
| `expo-linking` | Opens the download page in the browser |
| `src/lib/site.ts` | The site address the download page hangs off; `EXPO_PUBLIC_SITE_URL` moves it |

Nothing else: no file system, no intent launcher, no
`REQUEST_INSTALL_PACKAGES` permission.

The code is in `src/lib/appUpdate.ts` (version, download page address),
`src/lib/useAppUpdate.ts` (when to check) and `src/ui/UpdateDialog.tsx` (the card).
`/dev/update-dialog?state=available|blocked&theme=light` renders the card in both
states for a look at phone width.

## Signing: the same key on every build

Android refuses to install an APK over an app that was signed with a different
key, so a build that changes key can never reach an installed app. Two things
keep that from happening:

- **One keystore.** The workflow signs every build with `android/app/debug.keystore`.
  `expo prebuild` writes that file from its own template, so it is the same key
  on every run. The old fallback that generated a random key with `keytool` is
  gone: that is exactly how a build would silently become uninstallable over the
  previous one.
- **A check against the published APK.** Before publishing, the workflow compares
  the certificate fingerprint of the new APK with the one already on the release
  and fails if they differ. A re-run with `allow_signing_change` ticked overrides
  it, for the day the key is meant to change.

The template keystore is the standard Expo debug key. It is stable, but it is
also public: anyone who has it can sign an APK that Android would accept as an
update to this app. To use a private key instead, create one once and put it in a
repository secret:

```bash
keytool -genkeypair -v -keystore el3abha-release.keystore \
  -alias androiddebugkey -storepass android -keypass android \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=El3abha, O=El3abha, C=EG"
base64 -w0 el3abha-release.keystore   # paste into the ANDROID_KEYSTORE_BASE64 secret
```

The alias and passwords are what the gradle file prebuild writes already expects,
which is why the workflow only has to drop the file in place. The keystore itself
stays in the secret and never enters the repository. The first build with it
changes the signature: run the workflow once with `allow_signing_change` ticked,
and everyone who already has the app uninstalls it once.

## What this does not do

- **No silent install.** Android always shows the install screen for an APK that
  did not come from Play. Silent background updates need Google Play (internal
  testing is enough), which is a separate decision.
- **No OTA JavaScript updates.** `expo-updates` would let a JS-only change arrive
  without a new APK, but it needs an Expo account and project (`eas init`,
  `EXPO_TOKEN`) or a self-hosted update server, and it adds a second update path
  that can ship a broken bundle to every phone with no way back except a new
  APK. The APK rebuilds on every merge anyway, so the card covers it. If it is
  wanted later: `npx expo install expo-updates`, `eas init`, add
  `updates.url` + `runtimeVersion` to `app.json`, set `EXPO_TOKEN`, publish with
  `eas update --branch production` from the workflow, and rebuild the APK once.

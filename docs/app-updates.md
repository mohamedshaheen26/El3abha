# In-app updates

An installed app finds its own update, pulls the APK down in the background and
offers one button, «تحديث», that opens the Android install screen. No file is
sent by hand and the download link never changes.

## What happens after a merge to `main`

1. `.github/workflows/android-apk.yml` runs.
2. It stamps a new `versionCode` into `app.json` before the build:
   `GITHUB_RUN_NUMBER + 1000`. Nothing has to be bumped by hand, and the number
   only ever goes up, which is what Android needs to install over an older app.
3. `expo prebuild` and gradle build the APK, signed with the same key as every
   previous build (see below).
4. The fixed release `apk-latest` gets four assets, replaced in place:
   - `el3abha.apk` - the universal APK, works on any phone
   - `el3abha-arm64.apk` - the same build for 64-bit ARM phones, less than half the size
   - `version.json` - what the installed app compares itself against
5. On the next launch the app waits 1.5 s, reads `version.json`, compares its own
   `versionCode` with the published one, and when the published one is higher it
   downloads an APK into its cache and shows the dialog.

`version.json` is written by the same job that uploads the APKs, so it cannot
describe a build that is not the one at the download link. It is read as a plain
release file, not through the GitHub API, which would rate-limit the check.

```json
{
  "versionCode": 1130,
  "version": "1.0.0",
  "commit": "8261cd1...",
  "builtAt": "2026-12-22T18:10:04.627Z",
  "apkUrl": ".../apk-latest/el3abha.apk",
  "apkSize": 98251929,
  "apkArm64Url": ".../apk-latest/el3abha-arm64.apk",
  "apkArm64Size": 37214001
}
```

## The download

- A 64-bit ARM phone takes `el3abha-arm64.apk` (37 MB); anything else takes the
  universal one (98 MB). `expo-device` reports the phone's ABIs.
- The file is checked against the published size before it is offered. A download
  that stopped early, or a page served instead of the file, is exactly what the
  installer answers with "there was a problem parsing the package", so a wrong
  size is deleted and the dialog says the download failed instead.
- A download that finished on an earlier launch is reused, keyed by versionCode
  and ABI, so a retry does not pull the file again.

## The install

Android never lets an app install a package by itself. The most it can do is open
the install screen with the file, which is what «تحديث» does: the cached APK goes
through the FileProvider's `content://` address with a read grant, and the system
installer takes over.

Two things can stop the install there, and the card handles both:

- **"Not allowed to install unknown apps."** Android 8 and later need the player
  to allow installs from this app once. When the app comes back without a new
  version, the card switches to «اسمح بالتثبيت», which opens that exact switch
  (`android.settings.MANAGE_UNKNOWN_APP_SOURCES` for `com.example.el3abha`).
  Coming back from it puts the button back to «تحديث».
- **The install was cancelled or refused.** Same card, same way back.

When the version does change, the card says «تم التحديث» and asks for the app to
be reopened. Android usually restarts the app by itself at that point.

## What a build needs (already wired)

| Piece | Why |
| --- | --- |
| `expo-application` | The app reads its own installed `versionCode` and version name |
| `expo-device` | Which ABIs the phone has, to choose the small APK |
| `expo-file-system` | Downloads the APK into the app cache, and turns the path into a `content://` address |
| `expo-intent-launcher` | Opens the system installer, and the "allow installs" settings page |
| `android.permissions: ["REQUEST_INSTALL_PACKAGES"]` in `app.json` | Without it Android refuses the install intent |
| FileProvider | `expo-file-system` declares its own (`${applicationId}.FileSystemFileProvider`), and its paths cover `cache-path` |

The code is in `src/lib/appUpdate.ts` (version, download, install),
`src/lib/useAppUpdate.ts` (when to check, and what coming back from the installer
means) and `src/ui/UpdateDialog.tsx` (the card).
`/dev/update-dialog?state=downloading|ready|blocked|failed|done&theme=light`
renders the card in each state at phone width.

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
update to this app. To use a private key instead, create one once and put it in
a repository secret:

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
  did not come from Play. Silent background updates need Google Play, which is
  out of scope for now.
- **No OTA JavaScript updates.** `expo-updates` would let a JS-only change arrive
  without a new APK, but it needs an Expo account and project (`eas init`,
  `EXPO_TOKEN`) or a self-hosted update server, and it adds a second update path
  that can ship a broken bundle to every phone with no way back except a new
  APK. The APK rebuilds on every merge anyway, so the card covers it. If it is
  wanted later: `npx expo install expo-updates`, `eas init`, add
  `updates.url` + `runtimeVersion` to `app.json`, set `EXPO_TOKEN`, publish with
  `eas update --branch production` from the workflow, and rebuild the APK once.

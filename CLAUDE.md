# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
yarn start          # Expo dev server
yarn ios            # Run on iOS simulator
yarn android        # Run on Android emulator
yarn test           # Jest unit + integration tests (watch mode off by default)
yarn lint           # ESLint check — fails on any warning (--max-warnings 0)
yarn lint:fix       # ESLint auto-fix
scripts/verify.sh   # Every check CI runs (the pre-push hook runs it)
yarn format         # Prettier format

# E2E (Maestro)
yarn test:e2e           # Full suite with seeded data
yarn test:e2e:empty     # Suite with empty DB
yarn test:e2e:seed      # Seed DB only
yarn test:e2e:clear     # Clear DB only
```

Run a single Jest test file:

```bash
yarn test src/__tests__/setlistApi.test.ts
```

## Quality gates

Three layers, all required — never bypass any:

- **Pre-commit** (husky + lint-staged): runs `eslint --fix` on staged `.ts`/`.tsx`.
  Formatting is repaired in place and restaged; anything unfixable blocks the commit.
- **Pre-push** (husky): `scripts/verify.sh`, the same checks as CI (below).
- **CI** (`.github/workflows/ci.yml`): `yarn install --immutable`, then lint, Prettier on
  the Markdown files, tests, `tsc --noEmit`, React Doctor on the changed files and an iOS and
  Android bundle export (`expo export`) on every PR and push to `main`. A PR that only touches
  `.github/` or `.eas/` runs only the tests that read those folders and no bundle; one that
  only touches Markdown runs only the Markdown check
  (`.github/scripts/ci-scope.sh`; `verify.sh` asks the same script). The job still runs and
  ends green: it is a required check. Jest and Metro reuse the transform cache the last push to
  `main` saved (keyed on `yarn.lock`; PRs never save it), and so does every Yarn install:
  a Yarn cache is ~400 MB, against the repo's 10 GB. The same workflow ("Checks") also runs
  Expo Doctor when `package.json`, `yarn.lock` or `app.config.js` changed, and on PRs compares
  the iOS and Android native fingerprints and runs E2E for a native change (below); a PR that
  only touches `.github/`, `.eas/` or Markdown skips the fingerprints.
- **Ship main** (`.github/workflows/main.yml`): everything a push to `main` starts, as one run:
  Checks (Expo Doctor included), closing the agent's issue, then the release and its OTA
  update, and the E2E cache warm-ups (below). The stages are their own workflows, called with
  `workflow_call`; none starts on a push by itself (`mainPipeline.test.ts`). CodeQL runs apart
  (GitHub's default setup), and `warm-caches.yml` on a schedule.

`prettier/prettier` is an `error` and `yarn lint` runs with `--max-warnings 0`, so a
warning fails the build. ESLint only sees `.ts`/`.tsx`, so CI checks Markdown with
`npx prettier --check '**/*.md'`; fix it with `npx prettier --write <file>`. That is deliberate: as a warning it let ~2500 violations
accumulate, because ESLint exits 0 on warnings.

The pre-commit hook only lints staged files. The pre-push hook runs `scripts/verify.sh`:
every check of CI's job, plus Expo Doctor when `package.json`, `yarn.lock` or
`app.config.js` changed. It runs them all, lists the failures and blocks the push, so a red
build shows up in under a minute here, not after CI. It checks the working tree, so commit
first. A policy test fails when CI gains a check that `verify.sh` lacks.
The test output also goes to `$TMPDIR/chronicles-verify/<worktree>/test.log`, as a push shows only
its end. Node 24 sometimes crashes a Jest worker on macOS (a V8 bug, nodejs/node#64841); when
that is the only failure, `verify.sh` runs those files once more
(`scripts/crashed-test-files.mjs`). A failed test still blocks the push.

React Doctor (`yarn react-doctor`, pinned in `devDependencies`) runs with `--scope changed
--blocking warning`: a new issue fails the build, old ones in touched files don't. Run the
same command locally before pushing; a false positive gets an inline
`react-doctor-disable-next-line <rule> -- <reason>`.

## Architecture

This is an Expo Router (React Native) app that tracks a user's concert history by syncing with the Setlist.fm API and storing everything locally in SQLite.

### Navigation

Expo Router file-based routing with a native bottom tab bar (5 tabs):

```
app/
  _layout.tsx          ← root: DB init, auth gate (onboarding vs tabs)
  onboarding.tsx       ← first-run: enter Setlist.fm username + initial sync
  (tabs)/
    (home)/            ← dashboard + settings (username, sync, clear data)
    (concerts)/        ← concert list → setlist detail
    (artists)/         ← artist list → artist's concerts + their cities map
    (venues)/          ← venues → geographic hierarchy (continent/country/city) + cities and countries maps
    (stats)/           ← charts and insights
```

### Data Flow

```
Setlist.fm API
    ↓  SetlistApiService  (rate-limited: 1 req/sec, retry with backoff)
    ↓  DataProcessor      (normalizes nested API response)
    ↓  dbOperations       (transactional upsert into SQLite)
    ↓  SyncContext        (broadcasts sync completion timestamp to all screens)
    ↓  Screens            (re-query DB on context change; only the dashboard pulls to refresh)
```

After a sync, two searches run in the background, each throttled to stay under its service's
limit: artist photos from Deezer (and a color from each photo), and venue points from Apple Maps.

### Key Modules

| Path                                 | Role                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------- |
| `src/services/setlistApi.ts`         | API client — rate limiting, pagination, exponential backoff            |
| `src/services/syncService.ts`        | Orchestrates full sync: fetch pages until caught up, store username    |
| `src/services/dataProcessor.ts`      | Maps API shape → DB rows (idempotent upserts)                          |
| `src/services/artistImageService.ts` | Artist photos from Deezer, after a sync (throttled)                    |
| `src/services/venuePointService.ts`  | Venue points from Apple Maps, after a sync (throttled)                 |
| `src/services/observe.ts`            | EAS Observe: performance metrics and JS errors                         |
| `src/database/schema.ts`             | SQLite schema: 10 tables + indexes                                     |
| `src/database/operations.ts`         | All CRUD + complex join queries (stats, rankings, geo queries)         |
| `src/contexts/SyncContext.tsx`       | Context that propagates sync completion; screens subscribe to re-fetch |
| `src/i18n/en.ts`                     | All UI strings — add keys here for new copy                            |
| `src/utils/colors.ts`                | `useChronicleColors()` hook — always use this for theme colors         |
| `src/utils/typography.ts`            | `Type` scale (Space Grotesk) — spread it into text styles              |

### Sync Behaviour

Sync is incremental: it stops when a fetched page contains no new setlists. This means re-syncs are cheap for users who sync frequently. The sync state (last sync timestamp, username) is stored in the `metadata` table.

### Database

`DatabaseManager` is a singleton. `DataProcessor` writes in dependency order inside a transaction:

`countries → cities → venues → artists → setlists → sets → songs`

All writes are idempotent — safe to run the same data twice.

### i18n

All user-facing strings go through `t()` from `react-i18next`. Keys live in `src/i18n/en.ts`. English is the only supported locale today; device locale detection is wired up for future expansion.

ESLint (`i18next/no-literal-string`) fails on copy written straight into JSX, as text or as a copy prop (`title`, `placeholder`, `accessibilityLabel`…). It can't see strings outside JSX, so `Alert.alert` messages and helpers that build display text (e.g. `src/utils/date.ts`) need the same care by hand. A real exception (a brand name) gets an inline disable with the reason. Only the props listed in `eslint.config.js` are checked, so a component with a new copy prop (say `subtitle`) needs it added there.

### Styling

Use `useChronicleColors()` for every color value — never hardcode hex. The hook reads the active color scheme (light/dark) and returns the Chronicle palette. Text styles start from `Type` in `src/utils/typography.ts`. Layout uses React Native `StyleSheet`.

### Home screen widgets

"On this day" and "Concert count" (`src/widgets/`, expo-widgets). The app builds their props
(strings translated, colors picked) and hands them over; the widget runtime can't read the
database or i18n, and only the `'widget'` function's own body runs there. iOS gets a timeline
(SwiftUI layouts, `*.tsx`); Android gets one snapshot of every entry and its Glance layout
(`*.android.tsx`) picks today's by the clock. Android doesn't tell the widget its size (one layout
for every size) and redraws it hourly (`plugins/withWidgetRefresh.js`, listed before
expo-widgets). Layout changes ship by OTA: the app hands the widget its layout on launch.

### App icon

iOS uses an Icon Composer document, `assets/AppIcon.icon` (`ios.icon`), so it has light, dark,
tinted and clear looks. `node scripts/app-icon.mjs` makes it: edit the script, not the files
(`iconDocument.test.ts` fails when they differ). Check the looks with Xcode's `ictool` (the
script's header has the command; it crashes inside Claude Code's sandbox). Android keeps the
PNGs (`icon`, `android.adaptiveIcon`). A new icon is a native change: it needs a new build.

## Testing

- **Unit tests** live in `src/__tests__/`: the API client (rate limiting, retries, pagination), sync, `DataProcessor` (normalization), database queries and pure utils.
- **Integration tests** live in `src/__tests__/integration/` and render the real `app/` routes headlessly with `renderRouter` from `expo-router/testing-library`. SQLite is Node's built-in `node:sqlite` in memory (`test/expoSqliteNode.ts`), seeded from the same fixture as Maestro (`.maestro/fixtures/seed.sql`). Under Jest the native tab bar isn't rendered (switch tabs with `openTab`), and lists need `layOutLists()` before their rows are tappable; helpers live in `test/screen.ts`. Rendering, events and the helpers are async (RNTL 14), so always `await` them. They run through React Compiler, like the app (`jest.config.js` turns it on), so a bug the compiler brings in shows up there too.
- **E2E tests** live in `.maestro/` and use Maestro YAML. Screens expose `testID` props for selectors (e.g. `dashboard-screen`).

### When to run Maestro

Maestro runs on CI only on PRs that change a native fingerprint (iOS or Android) or the E2E setup
(below); on the others, the headless integration tests cover screens and navigation. What only Maestro catches is a Release
build that won't launch or crashes natively, so **any native change must pass Maestro both
locally and on CI before merging**: Expo SDK or `expo-*` bumps, React Native, dependencies
with native code, `app.config.js` and its plugins, including Dependabot PRs for any of
these. On such a PR the Checks workflow runs E2E by itself, as the
`E2E iOS (native or E2E changes)` and `E2E Android (native or E2E changes)` checks; the
`Native changes` job summary lists what changed. Each E2E also runs when its own setup
changes: `.maestro/` for both, `e2e.yml` for iOS, `e2e-android.yml` and the bundle swap for
Android. The E2E checks aren't required: a
flaky run doesn't block merging, so read them before you merge. E2E builds and tests on two runners, because Maestro's
driver failed far more often on the runner that had just built the app. iOS E2E uses Xcode 27.2 on the `xcode-27` runner,
as the Mac does: built with an Xcode 26 SDK, the app runs in an iPhone-sized box on the open
iPhone Duo (#408).

- Locally: `yarn test:e2e` needs a booted simulator with the app installed and launched
  once (it seeds the app's database, so use a dedicated simulator, not one with real data).
  With more than one booted simulator that has the app, the scripts stop and list them; pick
  one with `SIMULATOR_UDID=<udid> yarn test:e2e` (the seed and the flows use the same one).
- On CI: runs by itself on a PR with a native or E2E-setup change; on any other branch,
  `gh workflow run e2e.yml --ref <branch>` (iOS) or `e2e-android.yml` (Android). A run started
  by hand shows in the Actions tab, not in the PR's checks. The native build is cached by
  fingerprint, and caches from a PR branch aren't shared, so `main` keeps both warm: it checks
  the Android cache after each push that can change the app, and the iOS one after each iOS
  native change; `warm-caches.yml` checks both every 5 days (GitHub deletes a cache unused
  for 7 days, and a new Xcode changes the iOS key). Each builds only what is missing. So a PR
  whose native code matches `main` (one that only changes the E2E setup, say) finds the build
  (~5 min Android, ~9 min iOS); a native change still builds from scratch (~20 and ~27 min).

A run where no flow executed ("iOS driver not ready in time") is the runner, not the
app — re-run it. A flow that ran and failed is a real failure. Either way the run page names it:
`.maestro/scripts/annotate-failures.sh` adds one annotation per failed flow, with Maestro's reason.

### Driving the app (agent-device)

[agent-device](https://github.com/callstack/agent-device) lets an agent use the app on a
simulator: check a change in the real app, take before/after screenshots, run an
accessibility audit and profile React renders. It is a host tool, like Maestro, and stays
out of `package.json`. CLI and skills are pinned to the same version; bump them together.

- Setup (once per Mac): `npm install -g agent-device@0.21.41`, then the skills (local,
  `.claude/` is gitignored):
  `npx skills@1.9.0 add https://github.com/callstack/agent-device/tree/v0.21.41/skills -s agent-device -s dogfood -s ios-simulator -a claude-code -y`.
  Check with `agent-device doctor` (Metro must run).
- Run `agent-device` outside Claude Code's Bash sandbox: inside it the daemon fails
  ("Daemon startup did not establish a reachable owner").
- Start directly, without probing first:
  `agent-device open com.leopicado.chronicles --platform ios --foreground`.
  Add `--device "<simulator name>"` when more than one simulator is booted.
  Finish with `agent-device close` (`close --shutdown` if the session booted the simulator).
- Use a simulator without real data, as for Maestro: an exploratory run can tap "Clear All
  Data" in settings.
- `agent-device audit` lists accessibility findings for the current screen.
- `.maestro/scripts/run-agent-device.sh [flow ...]` runs the seeded Maestro flows through
  `agent-device test --maestro` (42 s against Maestro's 61 s), and a failure names the YAML line
  and the screen. Use it to check a change locally; CI and the native-change rule above still
  use Maestro. Metro must run, and like any agent-device command it runs outside the sandbox.
  - Its Xcode runner sometimes times out on a tap ("Runner command deadline exceeded"), so the
    script retries a failed flow once. A flaky app bug can pass that retry: read a retried pass
    in the summary.
  - Artifacts go to `$TMPDIR/chronicles-agent-device`, outside the repo: `.gitignore` is in the
    native fingerprint.
  - One flow on its own: `agent-device replay <flow> --maestro --platform ios --udid <udid>`.
    A replay keeps its session, which holds the simulator: close it with the `--state-dir` and
    `--session` it prints.
- Help topics, read only when needed: `agent-device help dogfood` (exploratory QA, runs
  `audit`), `help accessibility`, `help react-devtools` (render profiling), `help debugging`.
- Snapshots come from the accessibility tree, so clear `accessibilityLabel`s and `testID`s
  make agent runs reliable.

### Profiling and screenshot diffs (Argent)

[Argent](https://github.com/software-mansion/argent) does two things agent-device can't: a
React and native profiler with a report (slow commits, what caused them, CPU hotspots), and
screenshot diffs for before/after. Use agent-device for everything else, including the Maestro
flows (Argent has its own flow format) and `audit`. Chosen in #373.

- Setup (once per Mac): `npm install -g @swmansion/argent@0.38.0`, then
  `argent telemetry disable --scope global` before the first tool runs (telemetry is on by
  default). Don't run `argent init`: it registers an MCP server in the editor and adds its tools
  to the auto-approve list. Every tool runs from the CLI: `argent run <tool> --help`.
- Run it outside the Bash sandbox, like agent-device. `ARGENT_UDID=<udid>` picks the simulator.
- Its debugger tools default to Metro on 8081: pass `--port` when Metro runs elsewhere.
- Profile: `argent run debugger-connect`, `react-profiler-start`, use the app,
  `react-profiler-stop`, then `react-profiler-analyze --project_root <repo> --platform ios`.
  Times come from the dev build, so compare runs, not absolutes. Ignore the report's
  "React Compiler" header line; the rows tag the compiled components.
- Screenshot diff: save a baseline with `argent run screenshot --scale 1.0 --out <file>`, change
  the app, then `argent run screenshot-diff --baselinePath <file> --captureCurrent`. It boxes the
  changed regions; both images need the same device.
- Finish with `argent server stop`.

## Shipping

### Releases

A push to `main` that reaches the app gets a GitHub release once its checks pass
(`.github/workflows/release.yml`, the last stage of `main.yml`, after CI and Expo Doctor). A red
run makes no release; the next green one covers its commits. A push that changes only CI, docs,
tests or scripts (`.github/`, `.eas/`, `.maestro/`, `scripts/`, `src/__tests__/`, `test/`,
`*.md`) with the same iOS and Android native fingerprints makes no release and no OTA
(`.github/scripts/app-changed.sh`); its commits show up in the next real release. Anything else
counts as app. Versioned by
`.github/scripts/next-version.mjs` from the commits since the last release:

- **major**: the iOS or the Android native fingerprint changed (that platform needs a new build;
  its older builds get no OTA update of it)
- **minor**: a `feat` commit
- **patch**: anything else (`fix`, `docs`, `ci`, `chore`…)

The biggest change wins. The version lives only in tags and releases (`main` takes no bot
commits), and each release keeps its fingerprints in hidden `<!-- fingerprint: … -->` (iOS) and
`<!-- fingerprint-android: … -->` lines of its notes, which the next run compares with. Don't
edit those lines. `v1.0.0` is the baseline.

### Shipping a change

A JS-only merge ships by itself: right after its release, the `OTA update` job of `release.yml`
publishes it to the `preview` channel, on a GitHub runner (no EAS build minutes), as a robot
user whose `EXPO_TOKEN` lives in the main-only `ota` environment. The OTA goes only to the
platforms whose native fingerprint didn't change (`.github/scripts/ota-platform.sh`): an Android
native change still ships to iOS, and the other way round. The changed platform needs a new
build (below), and the release notes say which. Check the job ran after a merge, and its summary.
If it failed, re-run only the failed jobs of the Ship main run (a later docs- or CI-only push makes
no release, so it won't ship it either): "Re-run all jobs" finds the release
already made, so nothing is new and the OTA job is skipped.

To ship by hand (a failed job, an older commit), run from the Mac the command the job and
`.eas/workflows/ship-main.yml` run (on a clean `main`, after `yarn install --immutable`):
`APP_VERSION=<release without v> EXPO_PUBLIC_COMMIT=<sha7> npx -y eas-cli@<pinned> update --channel preview --environment preview --platform all --upload-source-maps --message "<subject>" --non-interactive`.
`APP_VERSION` is the version Settings shows: take it from the commit's release tag
(`git describe --tags --exact-match --match 'v[0-9]*.[0-9]*.[0-9]*' | sed 's/^v//'`), so wait for the release first. A local
build (`eas build --local`) needs it too; without it the app says 0.0.0.
Before you publish, check what the workflow checked: the runtime version matches the installed
preview build (compare with the last update, `eas update:list --branch preview`), and
`SETLISTFM_API_KEY` is set in the EAS `preview` environment (an update without it crashes every
build at launch). Use the `eas-cli` version pinned in `ship-main.yml`.
A native change needs a new preview build; build it locally (`eas build --local`) where you
can. `ship-main.yml` still exists but runs only by hand
(`eas workflow:run ship-main.yml --ref main`); ask Leo before starting it or any other EAS
cloud run. A preview build has to be installed by hand; the old build gets no more updates.
The `preview-device` profile is the same build for Leo's iPhone (ad hoc, on the same channel); after a
native change, build it again on the Mac (`eas build --local`). The fingerprint skips
`extra` (`fingerprint.config.js`), so keep native settings out of it.
The `preview` profile on Android makes an APK on the same channel, so updates go out for both
platforms. Build it on the Mac too
(`eas build --local --platform android --profile preview`). The fingerprint skips the
Android Maps key (`fingerprint.config.js`): it's in the EAS `preview` environment for the APK.

`main` has a ruleset ("main: human gate"): changes land only through a PR approved by a code
owner (`.github/CODEOWNERS`: Leo), and only admins can bypass it, through the PR. Adding the label `fixer:gh` to a bug issue Leo opened starts
`.github/workflows/agent-fix.yml`: an agent writes a failing test, fixes the bug and opens a
PR labeled `needs-human:review` with auto-merge on. Leo's approval merges it once CI passes
(the ruleset requires "Lint, test, typecheck"); never bypass the ruleset for those PRs.
Two GitHub Apps act for the flow, each limited to this repo. **Chronicles Roadie**
(`chronicles-roadie[bot]`, contents and pull requests) pushes the fix and opens the PR, so CI
runs on it without an "Approve and run workflows" click; its key (`AGENT_APP_PRIVATE_KEY`,
`AGENT_APP_CLIENT_ID`) is in the `agent-publish` environment. **Chronicles Soundcheck**
(`chronicles-soundcheck[bot]`, issues; pull requests only to post the review and its label)
opens the intake issue, writes the comments and labels, and closes the issue when the PR merges (`agent-close-issue.yml`; GitHub doesn't close
it for an App's merge); its key (`TRIAGE_APP_PRIVATE_KEY`, `TRIAGE_APP_CLIENT_ID`) is in
`observe`, `triage` and `agent-publish`. All three environments accept `main` only. The trust
checks in `agent-fix.yml` and the close gate name these logins: renaming an App changes them.

The agent's patch goes through `.github/scripts/apply-agent-patch.sh`, which keeps it small and
plain: `.ts`/`.tsx` in `src/` and `app/`, at most 10 files and 400 added lines, no new file that
takes over a module, and no characters outside ASCII but punctuation, symbols and Latin letters.
So a fix that needs, say, a Cyrillic or Japanese test fixture is refused, and Leo adds it by hand.

The fixer runs on Opus. A second model reviews each agent PR: the `review` job (Sonnet) reads
the fix, checks that the diff does only what the bug needs (the report can come from anyone), and
posts Must fix / Can wait / Won't fix through Soundcheck. It has no shell, and its
own claude.ai token (`REVIEW_OAUTH_TOKEN`, from `claude setup-token`, revocable on its own) in
its own `review` environment (main only). A Must fix in round 1 dispatches `agent-fix.yml` once more
with `round: 2` (the `round-two` job, `actions: write` only): the fixer works through the
findings on the same PR and the review runs again. After round 2 it stops: the PR gets
`review:passed` or `review:changes-requested`, and Leo decides.

`.github/workflows/observe-intake.yml` is the other way in: dispatched with an EAS Observe error
fingerprint (by `.eas/workflows/observe-new-error.yml` for each new preview error group, with
the fine-grained token `GH_INTAKE_DISPATCH_TOKEN` in EAS `preview`, or by hand), it opens an issue from a fixed template (`.github/scripts/observe-issue.mjs`,
label `source:observe`) and calls `agent-fix.yml` on it. Anyone can send errors to Observe, so
it opens at most one issue per error group and starts at most 3 agent runs per UTC day
(`budget:paused` past that; Leo adding `fixer:gh` to such an issue starts the agent); an error with no frame in `src/` or `app/` gets
`skipped:no-app-frames` and no agent. Its `observe` environment (main only) holds `EXPO_TOKEN`;
the intake job installs nothing, so no project code runs next to it. The fix agent reads only
open issues by Leo, or by the intake with `source:observe`. A policy test keeps
`observe-intake.yml` the only caller of `agent-fix.yml`.

## Environment

Create a `.env` file at the repo root:

```
SETLISTFM_API_KEY=your_key_here
```

The key is injected at build time via `app.config.js` → `extra.setlistFmApiKey`. The Android maps
also need `GOOGLE_MAPS_ANDROID_API_KEY` in `.env` (never print it: `.env` and `expo config`
output hold it); iOS uses Apple Maps and needs no key.

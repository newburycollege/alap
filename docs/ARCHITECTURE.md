# ALAP architecture

## Current assessment

The universal assessment uses matched activities in `src/assessment/` and produces version 2 evidence profiles. The design and scoring rules are described in [ALAP assessment design](ASSESSMENT.md). The milestone sections below describe earlier versions, including the version 1 format still accepted by the profile reader.

## Decision

Use Vite with vanilla TypeScript, semantic HTML and a small Fluent 2-inspired CSS token layer. Four physical HTML documents provide independent routes and meaningful content before JavaScript loads. Native controls cover basic input, disclosure and dialog behaviour. This keeps the browser runtime dependency-free at Milestone 1 and leaves the 150 KB gzip budget available for actual profiling features.

## Structure and build

| Path | Responsibility |
| --- | --- |
| `index.html` | Landing and learner/tutor entry points |
| `assess/index.html` | Strategy Check-In and, later, task runner and pre-flight |
| `profile/index.html` | Learning Profile and, later, share-link, calibration and report views |
| `tutor/index.html` | Tutor Workspace and, later, local import and planning |
| `src/styles/` | Fluent 2 global and semantic tokens, responsive layout and preference overrides |
| `src/shared/` | Cross-route UI, display preferences and embed handling |
| `src/assets/icons/` | Replaceable SVG icon sources |
| `public/` | Static assets copied to the publish root |
| `scripts/`, `tests/` | Build assertions and browser verification |
| `.github/workflows/ci-deploy.yml` | Verify on pushes and pull requests. Deploy tested production files from the default release branch once the six release gates exist and pass. |

Vite builds the four HTML entry points into `dist/`. The production base is `/alap/`. Relative links resolve from each physical route, and Vite rewrites compiled asset paths for the selected base. Local development uses `/`. Set `BASE_PATH=/another-prefix/` for a static mirror. GitHub Pages returns each route directly, leaving `#p=` available exclusively for profile payloads.

Each page enforces the specified policy with an early CSP meta tag. GitHub Pages offers no configurable HTTP response headers. The optional `_headers` file is a reference for compatible institutional mirrors. The build uses no remote fonts, client APIs, analytics, accounts or database. The only persisted state at this milestone is display preferences a user explicitly chooses to remember on the device.

## Performance and modules

CI builds once and budgets all entry JavaScript, including statically imported chunks, per route. Initial JavaScript must be at most 150,000 bytes gzipped and the published tree must be at most 25,000,000 bytes. Shared CSS and the shell are cached by ordinary browser asset caching. Optional fonts load only when chosen. The future scanner and WASM will be loaded on demand from the tutor route. Audio and domain packs will be loaded on demand from the selected learning context. A later service worker will add offline caching and audio range responses.

Planned module boundaries keep task views, declarative packs, scoring, the binary codec and tutor persistence independent. Scoring and the codec will be pure TypeScript modules for deterministic tests. Profile data will remain in memory or in `#p=` fragments. Learner-requested drafts will stay on the device. Tutors will keep cohort data in memory and may later export encrypted backups using Web Crypto. Reports will use semantic HTML and print styles.

## Milestones and release

Milestone 1 establishes the static shell, design tokens, privacy policy, build verification and deployment wiring. Its verification covers physical routes, CSP, local assets, bundle budgets, navigation, themes, reflow and motion preferences. Milestones 2 to 5 add the profiling and tutor features. Milestone 6 adds the service worker and complete release suite. The workflow leaves Pages deployment gated until the `test:release` command exists and passes the six full gates alongside the scaffold checks. Enable GitHub Actions as the Pages source in the repository when preparing the first release.

## Third-party assets and tooling

The optional Lexend and Atkinson Hyperlegible typefaces are self-hosted font assets under the SIL Open Font License. Their upstream notices are in `public/fonts/`. The npm dependency licence check permits MIT, Apache 2.0 and BSD. A local MIT plain-text formatter replaces PostCSS’s terminal colour dependency so that development tooling meets the same allowance.

## Milestone 2 profile model

The versioned packs in `src/data/packs/` describe the ten activities, distractors, expected answers, evidence weights and study guidance for each context. Task views should send the selected evidence IDs listed in each pack's `scoring` map. They can use the expected answers to explain individual activities. Scoring uses the learner's choices and enabled interaction cues, without ranking raw accuracy or absolute speed. Audio filenames and scripts describe the assets for the activity interface milestone.

`scoreCheckIn` accepts normalised choices and up to eight ordinal cue buckets. Explicit choices provide the baseline, and direct ergonomic evidence protects the corresponding domain from passive blending. Consent and assistive input mode gate all passive contributions and portable buckets. Where blending applies, the passive share is capped at 25%. Confidence is a display heuristic based on evidence coverage and agreement, with wider ranges for assistive input mode and skipped audio. Persona centroids, evidence weights and confidence ranges are initial design settings for pilot review.

`describeProfile` derives the optional persona, equaliser ranges and mediated strategy cards from active scores and modifiers. The predictable-variety card can be reconstructed after sharing. The self-chosen sound card requires the local explicit choice as well as the quiet-audio modifier.

The schema-1 codec uses big-endian 16-bit words, with the first modifier and cue bucket in the least significant bits. CRC-16/CCITT-FALSE uses polynomial `0x1021` and initial value `0xffff`. Profile fragments contain 28 unpadded Base64URL characters and carry no name or completion date. Shared-link views label the viewing month and year. The SVG QR generator uses [Nayuki QR Code generator v1.8.0](https://github.com/nayuki/QR-Code-generator/tree/7ad95cedd8464a87f82221283612732ae4f3f305), vendored with its MIT notice and exported as a module. QR generation loads on demand in the profile view. The ZXing decoder is a test dependency until the tutor scanner is built.

`npm run test:engine` covers the pack contracts, wire format, seeded round trips and scoring invariants. The browser suite verifies profile recovery and decodes the rendered SVG with ZXing. Build verification checks that each emitted route links to a compiled stylesheet at the configured base path.

## Milestone 3 check-in and preview publication

The assessment entry loads the chosen activity and keeps in-progress responses in memory. Each activity offers free navigation and uses the same structured response state for pointers and keyboard actions. A paused draft is written only when explicitly requested. Only one draft is kept by the browser. Finishing a resumed draft removes that draft. Display preferences applied in the typography activity take effect immediately in the check-in and are restored with a saved draft.

The optional cue tracker derives coarse buckets from relative timings and interactions within the current check-in. It starts no timer and retains no raw timings when consent is off or assistive input mode is on. A saved draft contains ordinal buckets alongside responses so it can resume without storing raw event times. Completion hands the scores to the profile page in a fragment.

For an explicitly requested milestone preview, a push to `main` can include a standalone `Publish verified milestone preview` line in the commit message. It runs the full implemented verification suite before deployment and checks the live commit marker, physical routes, compiled assets and sample audio on Pages. When the full release suite exists, it runs for every build, including requested previews.

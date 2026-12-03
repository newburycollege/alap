# ALAP

Adult Learning Acquisition Profile is a browser-based tool for exploring the conditions that help adults learn. The four public routes provide display preferences, a profile link reader and QR sharing. One untimed assessment uses short, paired activities to compare reading, listening, following plans and learning new material. Memory activities happen later in the same assessment. Learners can save their place locally and share their profile at the end.

## Develop and verify

Use Node.js 24. From the existing repository checkout, run:

```sh
npm ci
npm run dev
```

To check the production build and run the browser tests:

```sh
npx playwright install chromium
npm run verify
```

Set `CHROMIUM_EXECUTABLE` to a compatible installed Chromium to reuse it. Use `npm run preview` to serve the production build beneath `/alap/`. For a mirror, set `BASE_PATH` to the same leading- and trailing-slash path for the build, preview and checks.

## GitHub Pages

Set the Pages source to **GitHub Actions**. The branch root contains the Vite source templates and requires a build before publication. The workflow verifies every push and pull request. It uploads and deploys the verified `main` build only once the complete six-gate release suite is available and passes. An explicitly requested milestone preview can publish earlier after the implemented checks pass. Pages serves the four physical routes beneath `/alap/`.

[Assessment design](docs/ASSESSMENT.md) · [Architecture and release gates](docs/ARCHITECTURE.md) · [Icon manifest](docs/ICON_MANIFEST.md)

[Audio recording scripts and replacement guide](docs/AUDIO_MANIFEST.md)

# Human Atlas

An interactive 3D anatomy explorer built with React, Three.js, and shadcn/ui. Take the BodyParts3D adult male reference apart into **2,234 individually selectable meshes**, explore **15 anatomical systems**, and search **3,432 named concepts**.

**[Explore the live demo](https://human-atlas-seven.vercel.app)**

## Explore

- Orbit, zoom, and select structures directly on the body.
- Toggle individual systems or use skeleton and organ presets.
- Move from assembled anatomy to a spaced inventory of every visible piece.
- Search anatomical names and source identifiers.
- Isolate a selected structure and read its details.
- Use compact controls and detail panels on mobile.

## Run locally

Requires Node.js 22.13 or newer. No API keys or accounts are needed.

```sh
npm ci
npm run dev
```

Open http://localhost:3016. To build the static site, run `npm run build`; the output is in `dist/`.

## Validate

```sh
npm run check
node scripts/validate-atlas.mjs
node scripts/validate-interactions.mjs
node scripts/validate-orbit.mjs
node scripts/validate-history.mjs
npm run build
```

Validation covers mesh buffers, names and concept membership, nonoverlapping exploded layouts at desktop and mobile aspect ratios, search and inspection contracts, and tap-versus-drag handling. Browser interaction checks have exercised selection, system controls, search, isolation, rotation, and 390×844, 320×568, and 844×390 layouts. Phone controls stay clear of the exploded inventory, and isolated structures fit the space above or beside the detail panel.

### Galaxy S25 phone test

**Physical-device testing remains unverified.** The Node checks use simulated input and a synthetic clock. The orbit check also drives the Three.js camera in both zoom directions. They cannot establish phone latency, hardware multitouch, memory consumption, or frame rate.

Use a build of this branch. The demo link above may run another revision. For a repeatable run, build once and serve the static files on a trusted network.

```sh
npm run build
npm exec -- vite preview --host 0.0.0.0 --port 4173
```

On the phone, open `http://<computer-LAN-IP>:4173/?diagnostics=1` in Chrome or Samsung Internet. On a deployed build, append `?diagnostics=1` to the site root. The normal viewer loads no diagnostics panel or measurement module.

1. Start in portrait with auto-rotate enabled on the phone. Open **Phone test** at the top left. Confirm the physical device only if using your S25. Close the panel to interact. Reopen it to inspect readings and set your observations.
2. Wait for the whole model. Spread two fingers, lift both, then pinch. Check that the model zooms in and out and no details open. Drag with one finger for 10 seconds. Look for pauses or accidental selections.
3. Tap a visible structure. Compare the name and highlight to your target. Isolate it, turn to landscape and back, and check the selection, framing, readable details, and controls. Clear selection and tap empty space to exercise a miss.
4. Review the JS heap if available. Record the browser, connection, first or repeat load, and any issues. On the signed-in build, tap **Save run** before **New run** or **Exit diagnostics**. Wait for the saved run number. **Save JSON** remains available on every build. If downloads are blocked, use **View or copy JSON** and tap the snapshot to select it. Repeat under the same conditions for comparison. The first run may already have cached files.

The export separates observations from measurements. It includes browser and display context, notes, and the current run only. Static builds keep data on the device. The account build sends a snapshot only when you tap **Save run** or retry that save. The source defaults to **Unverified browser**. A checkbox records a **self-reported** S25. WebDriver, synthetic touch starts, or `?diagnostics=1&automated=1` label the run **Automated browser**. Always use that flag for browser automation. A touch-capable browser, trusted input, or matching viewport alone cannot prove hardware use.

| Reading | Interpretation |
| --- | --- |
| Loading | Milliseconds since page navigation to parsed catalogue, first draw containing geometry, and first draw after all batches are assembled. Includes the diagnostic import and cache effects. Errors and partial progress remain inspectable. |
| Multitouch | Peak concurrent canvas contacts, sequences with at least two touches, cancellations, and hits from those sequences. Pinches require a change of at least 12 CSS pixels in two-finger separation. Zoom counts require a camera-distance change of at least 1% during that gesture. |
| Rendering | Last 600 consecutive active draw intervals after loading. Idle animation ticks, resizes, and hidden-tab gaps break the sequence. FPS is draws per active second. p95 is the 95th percentile interval. Counts over 50 ms are descriptive. No pass threshold is assumed. |
| Selection | Touch taps accepted by the existing picker, including misses. The last 12 include mesh ID, name, pick duration, and time from release handling through the matching scene draw with details open. Draw timings measure renderer submission. They exclude display scanout and do not establish GPU completion. |
| Orientation | The last 20 viewport resizes include CSS size, drawing buffer dimensions, selection, isolation, and time to draw. Aspect flips can also come from resizing. Screen orientation events are recorded independently when supported. |
| Memory | Approximate JS heap in MiB at diagnostic startup, full draw, and review/export when the browser exposes `performance.memory`. Values may be rounded or shared. These readings cannot establish total GPU, tab, or device memory. Missing readings appear as a dash or “Unavailable” and export as `null`. |

### Account history

Open **Phone test → History** to see your saved runs across devices. Each save freezes one report, including the notes, browser, timestamps, and viewer build. Start a new run to record another sample. Retrying a save uses the original snapshot and ID. Unsaved results from earlier versions cannot be recovered from the server.

History compares the selected run with an earlier build of the same source when available. Use **Compare with** to change the baseline or load older runs. Check browser, screen size, cache conditions, and sample counts before attributing a difference to a code change. A dash marks a missing measurement. A single pair of runs cannot establish a trend.

The standard Vite and Vercel builds remain static. To package the private Sites version, run `npm run build` then `node scripts/build-phone-site.mjs`. Use the generated `phone-dist/` as the deployment's `dist/`, with `history/drizzle/` at the deployment root as `drizzle/`. Preserve the same project and D1 binding `DB` on updates. This Worker requires trusted Sites sign-in headers. Do not expose it directly to clients that can set identity headers. Its compiled viewer and model files determine the 12-character build ID.

The `phone_runs` table holds one report per account and run ID. It includes summary columns for direct review through the private Site’s database tools. The API scopes reads and writes to the signed-in visitor. Data persists across updates to that Site. The history validation script runs with local test identities and an isolated D1 database.

## Anatomy data

The current viewer uses **BodyParts3D 4.0**, an adult male reference anatomy, licensed **CC BY 4.0**. It does not represent every human structure or variation. Individual source meshes are distinct from named concepts, which may group multiple meshes. Descriptions distinguish general system context from individual organ explanations.

Geometry is simplified for browser performance while retaining every source mesh. The packaged model contains 2,288,268 triangles and downloads approximately 33 MB of compressed geometry. Full credits, source links, and adaptation details are in [ATTRIBUTION.md](public/ATTRIBUTION.md).

This is an educational explorer, not a diagnostic or surgical tool.

## How it works

Geometry is merged into batches. Per-structure GPU textures control translation, visibility, and selection, while component geometry supports accurate picking. Exploded layouts pack only the visible pieces. Rendering updates when the scene changes; orbit controls remain responsive without thousands of separate draw calls.

The optional WebMCP tools expose anatomy search and inspection in compatible browsers. The visible interface works without them.

## Rebuilding geometry

The repository includes browser-ready geometry. Rebuilding it is optional: obtain the official BodyParts3D OBJ archive and English metadata tables, prepare the joined concepts and display-system mappings, run `scripts/convert-anatomy.py`, then `node scripts/optimize-anatomy.mjs` and `node scripts/compress-models.mjs`. Simplification uses a 0.2% relative error limit per structure.

## Deploy

Import this repository into Vercel as a Vite project. The included `vercel.json` configures `npm ci`, `npm run build`, and the `dist` output directory. It can also be served by a static host.

## License

Original application code is released under the [MIT License](LICENSE). **The anatomy data has its own CC BY 4.0 license**; preserve the attribution when redistributing it. Third-party dependencies retain their respective licenses.

Issues and pull requests are welcome. Please include reproduction steps and browser/device details for interaction problems.

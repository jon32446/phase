# Technical reference

[Back to the README](../README.md) · [Diary guide](diary-guide.md)

## Static hosting and releases

Publish `index.html`, `styles.css`, `sw.js`, `manifest.webmanifest`, `icon.svg`, and the entire `src/` directory as a consistent set of assets. All runtime URLs are project-relative and support repository subpaths. No build step or third-party runtime dependency is required.

Use HTTPS. Service workers also work on trusted local development addresses such as `localhost` and `127.0.0.1`. Serve the manifest as `application/manifest+json`, the icon as `image/svg+xml`, and the service worker as JavaScript.

For each application release, increment `VERSION` in `sw.js` and keep its static asset allowlist in sync with the published files. Publish `sw.js` last where deployment is not atomic, and avoid long-lived HTTP caching of the worker script. An update becomes ready only if every listed asset downloads successfully.

Older static caches are retained while other windows remain open and cleaned on a later sole-window load. Future storage-schema changes must remain compatible with older open windows or define a separate migration/update policy before shipping.

## Local data and privacy

Diary records are held in IndexedDB. All application JavaScript, HTML, CSS, and other runtime assets are hosted with the app. There are no remote fonts, CDN imports, telemetry, or cloud sync. Development dependencies are not shipped as application dependencies.

The static shell has a restrictive Content Security Policy. The service worker caches only an explicit list of static application files, never diary records, imports, or exports. Static hosting still receives ordinary website-request metadata, and apps sharing an origin can access its storage. See the [privacy commitment and outstanding origin-isolation work](../README.md#privacy).

Exports read a consistent snapshot from browser storage. Restores validate the whole backup before preview and commit atomically. Restore and deletion check whether the stored diary has changed since preview and require a fresh preview if it has.

Complete deletion clears saved user data and in-memory diary/editor state without retaining an application recovery copy. Only application schema metadata and a new opaque reset token remain. Restore and deletion notify other open tabs to reload. A transactional reset-token check prevents old edits or Undo from restoring removed records even without cross-tab notifications.

## IndexedDB schema history

When the database version changes, older connections close. Older app versions cannot reopen the upgraded database, so reload any older windows before editing again.

| Version | Change |
|---|---|
| 1 | Created the `days` and `metadata` stores for daily bleeding records, period starts, and the schema version. |
| 2 | Added the `reviews` store for saved answers about period-start history. |
| 3 | Added the `dismissals` store for dismissed history check-ins. |
| 4 | Added optional daily notes, including notes on days without a bleeding observation. Existing rows did not need rewriting. The version bump prevented older app versions from dropping notes when saving a day. |
| 5 | Added optional ovulation marks and stored the estimate display preference in `metadata`. Existing rows did not need rewriting. The version bump prevented older app versions from dropping ovulation marks when saving a day. |
| 6 | Removed the retired `none` bleeding value in one upgrade transaction. Rows with a note or ovulation mark keep those values and get `bleeding: null`. Rows that only recorded `none` are deleted. |
| 7 | Added optional daily mucus and temperature observations. No row rewrite is needed. The version bump prevents older copies of the app from dropping the new fields during edits. |

## JSON backup format

**Save a backup** produces `phase-backup.json` with `format: "phase-backup"`, `version: 4`, and three arrays. Restore also accepts versions 1–3. Notes arrived in version 2, ovulation marks in version 3, and cycle observations in version 4. The backup version is separate from the internal IndexedDB schema version.

| Array | Fields |
|---|---|
| `records` | `date`, `bleeding` (`null` when not recorded), Boolean `periodStart`, optional nonblank text `note`, optional Boolean `ovulation` (written only when `true`), optional `mucus` and `temperature` |
| `reviews` | `id`, inclusive `start`/`end` dates, `answer` (`complete`, `missing`, or `unsure`), recorded `starts`, Boolean `needsReview`, Boolean `missingUnresolved` |
| `dismissals` | `id`, inclusive `start`/`end` dates, `anchor` (the latest start for open spans, otherwise `null`), recorded `starts` |

`mucus` stores one or both of `sensation` and `appearance` as diary choice identifiers. `temperature` stores `unit` (`C` or `F`), integer `hundredths`, optional `time` (`HH:MM`), optional Boolean `disturbed`, and optional `disturbanceDecision` (`include` or `exclude`, only for a disturbed reading). Backups include stale review answers and unresolved missing-start warnings. They exclude derived chart checks and estimates, the browser's estimate display preference, session Undo, and application schema metadata.

Review IDs are `start/end`. Dismissal IDs are `span:start/end` or `open:anchor`. All review and dismissal start contexts must match the backup's actual starts within their fixed spans, even when a review needs attention. Reviews may share a boundary date.

Restore rejects unsupported formats or versions, unknown or missing fields, invalid values or dates, duplicate dates or IDs, future observations or reviewed dates, overlapping reviews, and inconsistent recorded-start contexts. After validation, restore removes the retired `none` value from supported backups using the same rules as the [version 6 database upgrade](#indexeddb-schema-history). The preview counts reflect the migrated data.

## CSV export format

**Export observations CSV** produces `phase-observations.csv`, an unencrypted UTF-8 file with CRLF line endings and this header:

```csv
date,bleeding,periodStart
```

Rows appear in ascending date order, with one recorded day per row. Dates use `YYYY-MM-DD`. Bleeding is `spotting`, `light`, `medium`, or `heavy`, and period-start markers are `true` or `false`. For example, the synthetic row `2026-01-03,spotting,false` records spotting without a period start.

Dates without a bleeding observation are omitted. CSV excludes mucus, temperatures, note text, ovulation marks, reviews, and dismissals and cannot be restored into Phase.

## Evidence behind ovulation estimates

**Why count back.** Timing after ovulation is less variable than timing before it, but neither is fixed. [ASRM](https://www.asrm.org/practice-guidance/practice-committee-documents/diagnosis-and-treatment-of-luteal-phase-deciency-a-committee-opinion/) describes a typical luteal phase of about 12 to 14 days. [Bull et al.](https://europepmc.org/article/pmc/6710244) reported a mean of 12.4 days in a large app-derived cohort. Phase uses 14 calendar days as a simple baseline, counting back from the next recorded period start for usable completed cycles or from the best next-period estimate for the current cycle. It withholds the count-back estimate when the window would extend before the cycle start or when there is no usable next-start date. The offset has not been calibrated for Phase.

**Why six days.** [ASRM's fertility guidance](https://www.asrm.org/practice-guidance/practice-committee-documents/optimizing-natural-fertility-a-committee-opinion-2021/) describes a six-day fertile window ending on ovulation day, with the highest chances usually in the preceding two days. Phase highlights the five days before the estimated or manually marked ovulation day, plus that day. A manual mark replaces the count-back estimate for its cycle but does not change the window's length or confirm ovulation. Phase does not rank individual dates or assign probabilities. [Wilcox et al.](https://www.bmj.com/content/321/7271/1259) found wide variation in the timing of fertile days, even in people with regular cycles. Days outside Phase's highlight can still be fertile.

**How accurate is it?** In a [study of 949 volunteers](https://doi.org/10.1080/03007995.2018.1475348) using urinary LH to estimate timing, the calendar apps tested were right about the exact day at most 21% of the time. That is not a measured accuracy for Phase. There is no reason to expect Phase's forward estimates to be much better: they use period dates alone, with no hormone or temperature data. Counting back from a recorded start removes next-period forecast error but cannot confirm ovulation. Do not use these estimates for contraception.

## Testing

Use Node.js 20 or newer and npm. Install the locked development dependencies with `npm ci` and the matching Chromium browser with `npx playwright install chromium`. Chromium's operating-system libraries are separate prerequisites. If Playwright reports missing libraries, follow its platform-specific setup guidance.

| Command | Checks |
|---|---|
| `npm test` | Node unit tests, then Playwright browser tests |
| `npm run test:unit` | Node unit tests only |
| `npm run test:browser` | Playwright browser tests only |
| `npm run check` | JavaScript syntax |

Browser tests start their own local server on port 4173 by default. Stop `npm start` before running them, or set `PORT` to an unused port for the test command.

Coverage uses desktop Chromium and mobile Chromium emulation. Accessibility regression tests cover core keyboard journeys, focus return and visibility around fixed controls, touch-target sizes, supporting-text contrast, and 200% text at a 320px viewport. Interactive Playwright screenshot inspection supplements those assertions.

Other browser engines, real devices, and screen-reader usability remain best-effort follow-up work. These checks do not establish formal accessibility conformance. Use synthetic health data in tests and examples.

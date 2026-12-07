# Possible later additions

These are optional ideas, not commitments or first-release requirements.

See the [README](README.md) for current capabilities and the [diary guide](docs/diary-guide.md) for how they work. These later ideas are outside the [completed first-release scope](docs/first-release-plan.md).

- [ ] Improve origin isolation, for example by hosting Phase on a dedicated origin rather than alongside other apps on `username.github.io`. Moving origins requires an explicit export/import migration because browser storage does not move with the site.

- [ ] Add optional symptom logging, starting with a small, user-chosen set rather than a compulsory questionnaire.

- [ ] Show richer bleeding-duration and intensity summaries while distinguishing complete observations from gaps.

- [ ] Measure how the best-estimate date and range perform using saved forecasts or clearly labelled walk-forward backtests. Report sample count, exact and within-one-day hits, date error, and range coverage without using future information.

- [x] Explore better-calibrated period estimates when suitable evaluation data exists. Retain transparent baselines and explanations for withheld estimates.

- [ ] If suitable research data becomes available, measure retrospective ovulation estimates separately from prospective forecasts. Compare simple offsets against an independent hormone-derived reference and report how many cycles were eligible. [Current evidence and limits](docs/technical-reference.md#evidence-behind-ovulation-estimates).

- [ ] Add symptom patterns by relative cycle day only when there are enough observations to make the display useful.

- [ ] Add keyboard range selection, shift-click, or touch gestures for faster calendar editing without replacing the discoverable selection mode.

- [ ] Explore a year overview and faster navigation to distant historical dates.

- [ ] Add user-configurable calendar preferences, such as the first day of the week and display date format.

- [ ] Add localisation without remote translation services or runtime assets.

- [ ] Broaden browser testing to Firefox, WebKit, and real mobile devices, and supplement the Chromium accessibility checks with screen-reader walkthroughs. Real-device and screen-reader usability remain best-effort follow-up work. Agree on any necessary tooling and downloads first.

- [ ] Improve backup reminders and browser-storage persistence handling without suggesting that either guarantees recovery.

- [ ] Consider CSV import if there is a concrete interoperability need. Define format mapping, validation, and date/conflict handling first.

- [ ] Consider optional context for interpreting cycle history, such as explicitly recorded contraception changes or postpartum recovery, without inferring sensitive circumstances from bleeding patterns. This is separate from the first-release check-ins about whether period starts are missing; it does not establish a general interval-exclusion policy.

- [ ] Consider optional cervical mucus, BBT, and LH observations as a separate project phase. Observation logging and physiological inference are different features; neither should turn calendar estimates into contraception guidance.

- [ ] Consider clinically reviewed, non-diagnostic guidance only with an explicit evidence, audience, and wording review. Generic thresholds should not become automatic diagnoses.

- [ ] Explore improved standalone distribution if avoiding even static-host request metadata becomes a user requirement.

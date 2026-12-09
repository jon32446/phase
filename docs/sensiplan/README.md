# Phase's Sensiplan-based cycle checks

The Cycle chart uses the modules in [`src/`](../../src/) to explain the two Sensiplan-based checks for standard cycles. The chart leaves the Calendar forecast unchanged. It does not label days as infertile or diagnose ovulation. Do not rely on it for contraception. Agreement with selected worked examples does not establish contraceptive effectiveness.

Run `node --test tests/sensiplan.test.js`. The tests use synthetic inputs modeled on rule cases in the official [Sensiplan practice exercises and answer key](https://www.sensiplan.de/downloads). The key provides reference cases for a damp-only peak (46), temperature baselines with gaps and a dip (51), a combined closing check (162), and the first cycle, mucus override, and history limits (137–140 and 157). The repository does not include the original charts or a full validation corpus.

## Input and results

Both functions accept `{ context: 'standard', days }`. The caller must know the cycle start and context. Array index zero represents cycle day one, and every elapsed day needs an object. Pass only the observations available as of the evaluation day. `mucus` is a preclassified daily entry: `dry`, `none`, `damp` (Sensiplan `f`), `S`, or `S+`. Use `null` or omit it for an unknown observation, or use `obscured-by-menstruation` for explicitly identified initial menstrual days when mucus could not be observed. The prototype does not infer those days from bleeding or assume spotting qualifies.

`evaluateClosing` accepts an optional daily `temperature` of `{ unit, hundredths, disturbed?, disturbanceDecision? }`, with the raw reading in integer hundredths and its original `C` or `F` unit. The function returns the first cycle day on which both signs finish and the supporting days for each sign. The method's closing boundary is the **evening** of that day. An equal or higher mucus quality before both checks finish resets the mucus count; observations after the checks finish do not rewrite that result.

A mucus gap does not automatically prevent closing. The evaluator checks all possible categories for the gap and reports a result only if they agree on the first joint completion day and the supporting peak day. The original observation stays unknown. This is a Phase rule for handling incomplete data.

`evaluateOpening` also takes `priorFirstHigherDays`, a complete history of preceding cycle summaries in chronological order. An integer is the first higher day of a confirmed thermal rise; `null` records a known preceding cycle without a confirmed rise. An empty list means a known first chart, whereas an omitted list means unknown history. The function returns an opening event only once that day is within the input, including the triggering sign or history rule. It withholds an exact opening day if a mucus observation is missing before the trigger. Menstrual period dates alone cannot supply this thermal history.

Both functions return a machine-readable `cannot-evaluate` reason outside their supported inputs or before enough evidence is available. Malformed records throw. An evaluation result contains no stored data and cannot change the calendar forecast.

## Mucus entry

The day editor has two optional single-choice fields. If observations vary during the day, choose the strongest sign you observed. Phase stores the original choices and derives the category when drawing the chart.

| Prompt | Choices |
| --- | --- |
| What did you feel? | Nothing noticeable; dry or rough; damp; wet or slippery |
| What did you see? | No mucus seen; cloudy, milky, white, yellowish, thick, creamy, clumpy, sticky or non-stretchy; clear, stretchy or watery; blood-tinged mucus; hard to describe |

`classifyMucus({ sensation, appearance })` in `sensiplan-mucus.js` translates these groups into evaluator inputs. The grouping follows the [Sensiplan Belgium observation table](https://sensiplan.be/downloads/) and the precedence examples in [myNFP](https://www.mynfp.de/zervixschleim-beobachten#tabelle). The stronger sign determines the category. Wet or slippery can yield `S+` even when no mucus is visible. Clear, stretchy, and watery are alternatives. The prototype treats blood-tinged mucus as a distinct observation; it never reads that choice from bleeding or spotting.

The descriptions within each choice are alternatives. For example, cloudy mucus can fit the `S` choice even if its texture is unclear. If you saw mucus but could not describe its appearance, choose “Hard to describe.” Leave a field unset if you did not check. The classifier returns `null` when a missing or hard-to-describe sign could change the category. An explicit `S+` sign is enough on its own.

## Temperature readings

The evaluator accepts Celsius, Fahrenheit, or a mix of both. It uses [NIST's unit conversion](https://www.nist.gov/pml/owm/si-units-temperature) to round Fahrenheit readings directly to the same 0.05 °C grid as Celsius readings. It applies the same rules to both units and leaves the original readings unchanged.

An absent measurement is a gap. A `disturbed: true` flag before the thermal check finishes requires an explicit `disturbanceDecision` of `include` or `exclude`; otherwise evaluation is withheld. An excluded reading is skipped like a gap and its day is listed in a completed result. The flag and raw measurement remain intact. This models a decision already made by the caller; the evaluator does not decide when exclusion is appropriate. [myNFP's disturbance guidance](https://www.mynfp.de/temperatur-auswerten#klammerregeln) treats that as a judgment about the reading and its cycle context.

## Sources and coverage limits

The [Frank-Herrmann cohort paper](https://europepmc.org/article/MED/17314078) describes checking the earlier of mucus and history for opening and the later of mucus and temperature for closing. The official answer key documents the temperature exceptions. [myNFP's temperature](https://www.mynfp.de/temperatur-auswerten) and [combined-check examples](https://www.mynfp.de/temperatur-und-zervixschleim-kombinieren) clarify rounding, gaps, the non-combinable exceptions, and recurring mucus peaks.

For opening, the [myNFP early-cycle summary](https://www.mynfp.de/unfruchtbarkeit-am-zyklusanfang) adds detail about the preceding thermal rise and shortening the early limit. The cohort paper describes a rolling 12-cycle lookback; myNFP retains the earliest known rise across the charted history. Phase follows the latter within its available thermal history. The chart starts counting from the first qualifying cycle in the diary. It withholds opening if a later preceding cycle cannot supply a confirmed rise, rather than assuming the missing chart had no rise. The lookback in the current Sensiplan handbook has not been verified. The optional cycle-length-only rule is out of scope.

The [evaluator rationale](evaluator-rationale.md) explains the rule choices, the evidence behind them, and what Phase can show while history builds. The [workbook audit](workbook-audit.md) records individual exercise results and coverage gaps. Postpartum, breastfeeding, post-hormonal-contraception, and alternate cervix-based rules are outside this prototype.

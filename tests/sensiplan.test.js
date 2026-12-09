import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateClosing, evaluateOpening } from '../src/sensiplan.js';
import { classifyMucus } from '../src/sensiplan-mucus.js';

const baseline = [3610, 3620, 3615, 3620, 3605, 3615];
const series = (readings, mucus = {}) => readings.map((value, index) => ({
  temperature: value == null ? null : { unit: 'C', hundredths: value },
  mucus: Object.hasOwn(mucus, index + 1) ? mucus[index + 1] : 'none'
}));
const close = (days, context = 'standard') => evaluateClosing({ context, days });

test('standard closing waits for the later sign without using future days', () => {
  const days = series([...baseline, 3625, 3630, 3640, null], { 6: 'S', 7: 'S+' });
  assert.equal(close(days.slice(0, 9)).reason, 'mucus-peak-not-confirmed');
  assert.deepEqual(close(days), {
    status: 'checks-complete',
    completedDay: 10,
    temperature: {
      rule: 'standard', baselineDays: [1, 2, 3, 4, 5, 6], lineHundredthsC: 3620,
      firstHigherDay: 7, completedDay: 9, excludedTemperatureDays: []
    },
    mucus: { peakDay: 7, completedDay: 10 }
  });
  assert.deepEqual(close([...days, { mucus: 'S+' }]), close(days));
});

test('a renewed equal or better sign before closing resets the mucus count', () => {
  const days = series([
    ...baseline, 3615, 3620, 3615, 3620, 3625, 3630, 3645, null, null
  ], { 5: 'S', 9: 'S', 12: 'S+' });
  assert.equal(close(days.slice(0, 14)).reason, 'mucus-peak-not-confirmed');
  assert.deepEqual(close(days).mucus, { peakDay: 12, completedDay: 15 });
  assert.equal(close(days).completedDay, 15);
});

test('damp can be the best observed mucus quality, as in official exercise 46', () => {
  const days = series([...baseline, 3625, 3630, 3640], {
    1: 'dry', 2: 'dry', 3: 'damp', 4: 'damp', 5: 'damp', 6: 'damp', 7: 'damp', 8: 'dry'
  });
  days.push({ mucus: 'none' });
  assert.deepEqual(close(days).mucus, { peakDay: 7, completedDay: 10 });
});

test('temperature allows a single dip and counts readings across baseline gaps, as in exercise 51', () => {
  const days = series([3620, 3620, 3620, 3620, null, null, 3620, 3620,
    3630, 3630, 3610, 3640], { 6: 'S' });
  const result = close(days);
  assert.deepEqual(result.temperature, {
    rule: 'single-dip', baselineDays: [1, 2, 3, 4, 7, 8], lineHundredthsC: 3620,
    firstHigherDay: 9, completedDay: 12, excludedTemperatureDays: []
  });
  assert.equal(result.completedDay, 12);
});

test('both checks can finish on the same day, as in official exercise 162', () => {
  const days = series([...baseline, 3625, 3610, 3645, 3650], {
    4: 'S', 5: 'S+', 6: 'S+', 7: 'S+', 8: 'S', 9: 'S', 10: 'damp'
  });
  assert.equal(close(days.slice(0, 9)).status, 'cannot-evaluate');
  const result = close(days);
  assert.equal(result.temperature.rule, 'single-dip');
  assert.equal(result.temperature.completedDay, 10);
  assert.deepEqual(result.mucus, { peakDay: 7, completedDay: 10 });
  assert.equal(result.completedDay, 10);
});

test('rounding and the slow-rise exception do not lower the single-dip threshold', () => {
  const days = series([...baseline, 3623, 3628, 3637, 3624], { 4: 'S' });
  assert.equal(close(days.slice(0, 9)).reason, 'temperature-shift-not-confirmed');
  assert.equal(close(days).temperature.rule, 'slow-rise');

  const dip = series([...baseline, 3623, 3622, 3628, 3637], { 4: 'S' });
  assert.equal(close(dip).reason, 'temperature-shift-not-confirmed');
  dip.at(-1).temperature.hundredths = 3638;
  assert.equal(close(dip).temperature.rule, 'single-dip');
});

test('none is observed while missing mucus and unadjudicated disturbances withhold closing', () => {
  const days = series([...baseline, 3625, 3630, 3640], { 4: 'S', 5: 'damp' });
  assert.equal(close(days).status, 'checks-complete');
  assert.equal(close(days.slice(0, 8)).reason, 'temperature-shift-not-confirmed');
  assert.equal(close(series([...baseline, 3625, 3630, 3640])).reason, 'mucus-peak-not-confirmed');
  assert.equal(close(days, 'postpartum').reason, 'unsupported-cycle-context');
  assert.equal(close(days.with(5, { ...days[5], mucus: null })).reason, 'missing-mucus-observation');
  assert.equal(close(days.with(5, { ...days[5], temperature: {
    unit: 'C', hundredths: 3615, disturbed: true
  } })).reason, 'disturbed-temperature');
});

test('closing can recover from earlier mucus gaps when every possible peak is superseded', () => {
  const days = series([...baseline, 3625, 3630, 3640, null], { 2: null, 4: null, 7: 'S+' });
  assert.equal(close(days.slice(0, 9)).reason, 'mucus-peak-not-confirmed');
  assert.deepEqual(close(days).mucus, { peakDay: 7, completedDay: 10 });
  assert.equal(close(days).completedDay, 10);
  assert.deepEqual(close([...days, { mucus: null }]), close(days));

  days[6].mucus = 'S';
  assert.equal(close(days).reason, 'missing-mucus-observation');
});

test('later observations cannot establish an exact closing date if a gap could have allowed an earlier one', () => {
  const days = series([...baseline, 3625, 3630, 3640, null, null, null, null, null], {
    7: 'S+', 9: null, 11: 'S+'
  });
  assert.equal(close(days.with(8, { ...days[8], mucus: 'S' })).completedDay, 10);
  assert.equal(close(days.with(8, { ...days[8], mucus: 'S+' })).completedDay, 14);
  assert.equal(close(days).reason, 'missing-mucus-observation');
});

test('closing withholds when the same completion date could have different supporting peaks', () => {
  const days = series([...baseline, 3620, 3620, 3625, 3630, 3640], { 5: 'S+', 7: null });
  for (const [mucus, peakDay] of [['S', 5], ['S+', 7]]) {
    const result = close(days.with(6, { ...days[6], mucus }));
    assert.equal(result.completedDay, 11);
    assert.equal(result.mucus.peakDay, peakDay);
  }
  assert.equal(close(days).reason, 'missing-mucus-observation');
});

test('malformed input is rejected instead of silently becoming a gap', () => {
  assert.throws(() => close([{ mucus: 'other' }]), TypeError);
  assert.throws(() => close([{ temperature: { unit: 'C', hundredths: 36.15 } }]), TypeError);
  assert.throws(() => close(new Array(1)), TypeError);
});

test('equivalent Celsius, Fahrenheit, and mixed-unit readings produce the same result', () => {
  const days = series([...baseline, 3625, 3630, 3640], { 4: 'S' });
  const fahrenheit = [9698, 9716, 9707, 9716, 9689, 9707, 9725, 9734, 9752];
  const converted = days.map((entry, index) => ({ ...entry,
    temperature: Object.freeze({ unit: 'F', hundredths: fahrenheit[index] })
  }));
  const mixed = days.map((entry, index) => index % 2 === 0 ? converted[index] : entry);
  assert.deepEqual(close(converted), close(days));
  assert.deepEqual(close(mixed), close(days));

  const lastAsF = (hundredths) => mixed.with(8, { ...mixed[8], temperature: { unit: 'F', hundredths } });
  assert.equal(close(lastAsF(9747)).reason, 'temperature-shift-not-confirmed');
  assert.equal(close(lastAsF(9748)).temperature.completedDay, 9);
  assert.equal(mixed[8].temperature.hundredths, 9752);
});

test('an unresolved disturbance withholds closing until explicitly included or excluded', () => {
  const days = series([...baseline, 3625, 3630, 3640, 3645], { 4: 'S' });
  const flag = (index, decision) => days.with(index, { ...days[index],
    temperature: { ...days[index].temperature, disturbed: true, disturbanceDecision: decision }
  });
  assert.equal(close(flag(6)).reason, 'disturbed-temperature');
  assert.deepEqual(close(flag(6, 'include')), close(days));
  const excluded = close(flag(6, 'exclude')).temperature;
  assert.equal(excluded.firstHigherDay, 8);
  assert.equal(excluded.completedDay, 10);
  assert.deepEqual(excluded.excludedTemperatureDays, [7]);
  assert.deepEqual(close(flag(9)), close(days));
  assert.throws(() => close(days.with(6, { ...days[6],
    temperature: { ...days[6].temperature, disturbanceDecision: 'exclude' }
  })), TypeError);
});

test('initial menstruation can obscure mucus without counting as a lower-quality day', () => {
  const days = series([...baseline, 3625, 3630, 3640], {
    1: 'obscured-by-menstruation', 2: 'obscured-by-menstruation', 4: 'S'
  });
  assert.equal(close(days).completedDay, 9);
  days[5].mucus = 'obscured-by-menstruation';
  assert.equal(close(days).reason, 'mucus-obscured-after-observation');
});

const open = (mucus, priorFirstHigherDays) => evaluateOpening({
  context: 'standard', days: mucus.map((quality) => ({ mucus: quality })), priorFirstHigherDays
});
const dryDays = (n) => Array(n).fill('dry');
const obscuredDays = (n) => Array(n).fill('obscured-by-menstruation');

test('opening starts on day one without a previous rise, as in official exercise 137', () => {
  const chart = obscuredDays(3);
  assert.deepEqual(open(chart, []), { status: 'opening-found', day: 1, trigger: 'no-previous-rise' });
  assert.equal(open(chart, [15, null]).day, 1);
  assert.equal(open(chart, undefined).reason, 'unknown-cycle-history');
  assert.equal(open([], []).reason, 'cycle-not-started');
});

test('a mucus sign can precede the history calculation, as in official exercise 138', () => {
  const history = Array(16).fill(15);
  const chart = [...obscuredDays(5), 'none', 'S'];
  assert.equal(open(chart.slice(0, 6), history).reason, 'opening-not-yet-observed');
  assert.deepEqual(open(chart, history), {
    status: 'opening-found', day: 7, trigger: 'mucus', calculatedDay: 8
  });
  assert.equal(open([...obscuredDays(5), 'damp'], history).day, 6);
});

test('history opens on the day after minus eight, as in official exercises 139 and 140', () => {
  assert.deepEqual(open([...obscuredDays(3), ...dryDays(4), 'S'], Array(12).fill(15)), {
    status: 'opening-found', day: 8, trigger: 'history', calculatedDay: 8
  });
  assert.equal(open([...obscuredDays(3), ...dryDays(4)], Array(53).fill(14)).day, 7);
});

test('only evaluated cycles unlock extension and an early rise can shorten the initial limit', () => {
  const chart = dryDays(10);
  // Exercise 157 is cycle 12, with only 11 prior cycles.
  assert.equal(open(chart, Array(11).fill(16)).day, 6);
  assert.equal(open(chart, [null, ...Array(11).fill(16)]).day, 6);
  assert.equal(open(chart, Array(12).fill(16)).day, 9);
  assert.equal(open(chart, [12, 16, 16]).day, 5);
  assert.equal(open(chart, [12, ...Array(12).fill(16)]).day, 5);
  assert.equal(open(chart, [7]).day, 1);
});

test('a mucus gap before a trigger prevents an exact opening day', () => {
  assert.equal(open(['none', null, 'S', ...dryDays(4)], [16]).reason, 'missing-mucus-observation');
  assert.equal(open([...dryDays(5), null], [16]).day, 6);
  assert.equal(open(['damp', null], [16]).day, 1);
  assert.throws(() => open(dryDays(8), [6]), TypeError);
});

test('an explicit negative appearance preserves the distinction between neutral, dry, and damp', () => {
  assert.equal(classifyMucus({ sensation: 'neutral', appearance: 'none' }), 'none');
  assert.equal(classifyMucus({ sensation: 'dry', appearance: 'none' }), 'dry');
  assert.equal(classifyMucus({ sensation: 'damp', appearance: 'none' }), 'damp');
});

test('the higher-ranked observed sign wins, regardless of the other sign', () => {
  assert.equal(classifyMucus({ sensation: 'damp', appearance: 'thick-sticky' }), 'S');
  assert.equal(classifyMucus({ sensation: 'dry', appearance: 'thick-sticky' }), 'S');
  assert.equal(classifyMucus({ sensation: 'wet-slippery', appearance: 'thick-sticky' }), 'S+');
  assert.equal(classifyMucus({ sensation: 'wet-slippery', appearance: 'none' }), 'S+');
  assert.equal(classifyMucus({ sensation: 'wet-slippery' }), 'S+');
  assert.equal(classifyMucus({ appearance: 'clear-stretchy-watery' }), 'S+');
  assert.equal(classifyMucus({ sensation: 'neutral', appearance: 'blood-tinged-mucus' }), 'S+');
});

test('partial or hard-to-describe observations stay unknown unless the highest category is established', () => {
  for (const observation of [undefined, {}, { sensation: 'damp' }, { appearance: 'none' },
    { appearance: 'thick-sticky' }, { sensation: 'dry', appearance: 'other' }]) {
    assert.equal(classifyMucus(observation), null);
  }
  assert.equal(classifyMucus({ sensation: 'wet-slippery', appearance: 'other' }), 'S+');
  assert.throws(() => classifyMucus({ appearance: 'spotting' }), TypeError);
});

test('an unclassified diary entry cannot count as a lower mucus day during closing', () => {
  const days = series([...baseline, 3625, 3630, 3640, null]);
  days[6].mucus = classifyMucus({ sensation: 'wet-slippery' });
  days[7].mucus = classifyMucus({ sensation: 'dry' });
  assert.equal(close(days).reason, 'missing-mucus-observation');
  days[7].mucus = classifyMucus({ sensation: 'dry', appearance: 'none' });
  assert.deepEqual(close(days).mucus, { peakDay: 7, completedDay: 10 });
});

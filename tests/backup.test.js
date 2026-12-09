import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackup, createCSV, parseBackup, sameState } from '../src/backup.js';

const today = '2026-11-08';
const record = (date, bleeding = 'medium', periodStart = true) => ({ date, bleeding, periodStart });
const sample = () => ({
  records: [record('2026-10-01'), record('2026-10-28'), record('2026-11-05', 'spotting', false)],
  reviews: [{
    id: '2026-10-01/2026-10-28', start: '2026-10-01', end: '2026-10-28',
    answer: 'unsure', starts: ['2026-10-01', '2026-10-28'], needsReview: true, missingUnresolved: true
  }],
  dismissals: [{
    id: 'open:2026-10-28', start: '2026-10-28', end: today,
    anchor: '2026-10-28', starts: ['2026-10-28']
  }]
});
const serialize = (state) => JSON.stringify(createBackup(state, today));

test('JSON round-trip preserves all mutable health state, including stale reviews and dismissals', () => {
  const state = sample();
  assert.deepEqual(parseBackup(serialize(state), today), state);
  assert.deepEqual(parseBackup(serialize({ records: [], reviews: [], dismissals: [] }), today),
    { records: [], reviews: [], dismissals: [] });
  const reordered = sample();
  reordered.records.reverse();
  assert.ok(sameState(state, reordered));
  reordered.reviews[0].missingUnresolved = false;
  assert.ok(!sameState(state, reordered));
});

test('older backups restore and version 3 preserves standalone and observation notes', () => {
  const state = sample();
  const legacy = { format: 'phase-backup', version: 1, ...state };
  assert.deepEqual(parseBackup(JSON.stringify(legacy), today), state);
  state.records[0].note = '=1+2\nSynthetic text';
  state.records.push({ date: today, bleeding: null, periodStart: false, note: 'Standalone note' });
  assert.throws(() => parseBackup(JSON.stringify(legacy), today), /fields/);
  const backup = createBackup(state, today);
  assert.equal(backup.version, 4);
  assert.deepEqual(parseBackup(JSON.stringify({ ...backup, version: 2 }), today), state);
  assert.deepEqual(parseBackup(JSON.stringify(backup), today), state);
  const changed = structuredClone(state);
  changed.records[0].note = 'Edited note';
  assert.ok(!sameState(state, changed));
});

test('version 3 and later accept standalone ovulation marks and preserve them through JSON', () => {
  const state = sample();
  const marked = { date: today, bleeding: null, periodStart: false, ovulation: true };
  state.records.push(marked);
  const backup = createBackup(state, today);
  assert.deepEqual(parseBackup(JSON.stringify(backup), today).records.at(-1), marked);
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, version: 2 }), today), /Invalid daily record fields/);
  backup.records.at(-1).ovulation = 'yes';
  assert.throws(() => parseBackup(JSON.stringify(backup), today), /Invalid ovulation marker/);
  assert.equal(createCSV(state, today).includes(today), false);
});

test('version 4 preserves standalone cycle observations and rejects invalid nested fields', () => {
  const state = sample();
  state.records.push({
    ...record(today, null, false), mucus: { sensation: 'damp' },
    temperature: { unit: 'F', hundredths: 9770, time: '06:15', disturbed: true, disturbanceDecision: 'exclude' }
  });
  const backup = createBackup(state, today);
  assert.deepEqual(parseBackup(JSON.stringify(backup), today), state);
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, version: 3 }), today), /Invalid daily record fields/);
  assert.ok(!createCSV(state, today).includes(today));
  backup.records.at(-1).temperature.disturbed = false;
  assert.throws(() => parseBackup(JSON.stringify(backup), today), /disturbed reading/);
  delete backup.records.at(-1).temperature;
  backup.records.at(-1).mucus.appearance = ['none'];
  assert.throws(() => parseBackup(JSON.stringify(backup), today), /valid mucus/);
});

test('all supported JSON versions drop only the retired observation and preserve other diary data', () => {
  for (const version of [1, 2, 3]) {
    const state = sample();
    const retired = record('2026-11-06', 'none', false);
    const kept = version === 1 ? [] : [
      { ...record('2026-11-07', 'none', false), note: 'Synthetic note' },
      ...(version === 3 ? [{ ...record(today, 'none', false), ovulation: true }] : [])
    ];
    const legacy = { format: 'phase-backup', version, ...state, records: [...state.records, retired, ...kept] };
    const restored = parseBackup(JSON.stringify(legacy), today);
    assert.deepEqual(restored, { ...state, records: [...state.records,
      ...kept.map((day) => ({ ...day, bleeding: null }))] });
    assert.equal(createCSV(restored, today), createCSV(state, today));
    assert.throws(() => createBackup({ ...state, records: [retired] }, today), /bleeding/);
  }
});

test('CSV exports only recorded observations with explicit marker values, sorted by date', () => {
  const state = sample();
  state.records[0].note = '=1+2\nSynthetic text';
  state.records.push({ date: today, bleeding: null, periodStart: false, note: 'Standalone note' });
  state.records.reverse();
  assert.equal(createCSV(state, today),
    'date,bleeding,periodStart\r\n2026-10-01,medium,true\r\n2026-10-28,medium,true\r\n2026-11-05,spotting,false\r\n');
});

test('malformed, unsupported, duplicate, future, or inconsistent backups are rejected whole', () => {
  assert.throws(() => parseBackup('<script>not JSON</script>', today), /not valid JSON/);
  assert.throws(() => parseBackup('null', today), /Unsupported/);
  const cases = [
    [(backup) => { backup.version = 99; }, /Unsupported/],
    [(backup) => { backup.extra = 'not silently discarded'; }, /fields/],
    [(backup) => { backup.records = {}; }, /must be a list/],
    [(backup) => { backup.records.push(backup.records[0]); }, /Duplicate/],
    [(backup) => { backup.records.push(record('2026-11-05', 'none', false)); }, /Duplicate/],
    [(backup) => { backup.reviews.push(backup.reviews[0]); }, /Duplicate/],
    [(backup) => { backup.dismissals.push(backup.dismissals[0]); }, /Duplicate/],
    [(backup) => { backup.records[0].bleeding = '=WEBSERVICE("example")'; }, /bleeding/],
    [(backup) => { backup.records[2].bleeding = ['spotting']; }, /bleeding/],
    [(backup) => { backup.records[0].bleeding = 'spotting'; }, /period start/],
    [(backup) => { backup.records[0].bleeding = 'none'; }, /period start/],
    [(backup) => { backup.records[2] = { ...record('2026-11-05', 'none', false), ovulation: 1 }; }, /ovulation/],
    [(backup) => { backup.records.push(record('2026-11-09', 'none', false)); }, /future/],
    [(backup) => { backup.records[0].note = 42; }, /note/],
    [(backup) => { backup.records[0].note = ' \n '; }, /note/],
    [(backup) => { backup.records[2].bleeding = null; }, /needs an observation, a note, or an ovulation mark/],
    [(backup) => { backup.records[0].date = '2026-02-30'; }, /valid YYYY/],
    [(backup) => { backup.records.push(record('2026-11-09')); }, /future/],
    [(backup) => { backup.reviews[0].starts = []; }, /context/],
    [(backup) => { backup.dismissals[0].starts = []; }, /context/],
    [(backup) => {
      backup.dismissals = [{
        id: 'open:2026-10-01', start: '2026-10-01', end: '2026-10-28',
        anchor: '2026-10-01', starts: ['2026-10-01', '2026-10-28']
      }];
    }, /latest start/],
    [(backup) => {
      backup.dismissals[0].end = '2026-11-09';
    }, /future/],
    [(backup) => {
      backup.reviews.push({
        ...backup.reviews[0], id: '2026-10-20/2026-10-29',
        start: '2026-10-20', end: '2026-10-29', starts: ['2026-10-28']
      });
    }, /overlapping/]
  ];
  for (const [mutate, error] of cases) {
    const backup = createBackup(sample(), today);
    mutate(backup);
    assert.throws(() => parseBackup(JSON.stringify(backup), today), error);
  }
});

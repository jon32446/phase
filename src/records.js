import { parseDate } from './dates.js';

export const BLEEDING_LABELS = Object.freeze({
  none: 'None', spotting: 'Spotting', light: 'Light', medium: 'Medium', heavy: 'Heavy'
});

export function supportsStart(bleeding) {
  return ['light', 'medium', 'heavy'].includes(bleeding);
}

export function validateRecord(record) {
  if (!record || typeof record !== 'object') throw new TypeError('Invalid daily record.');
  parseDate(record.date);
  const { date, bleeding, periodStart, note } = record;
  if ((bleeding !== null && !Object.hasOwn(BLEEDING_LABELS, bleeding)) ||
      typeof record.periodStart !== 'boolean') {
    throw new TypeError('Choose a bleeding observation and a valid period-start marker.');
  }
  if (periodStart && !supportsStart(bleeding)) {
    throw new TypeError('A period start requires light, medium, or heavy bleeding.');
  }
  if (Object.hasOwn(record, 'note') && (typeof note !== 'string' || !note.trim())) {
    throw new TypeError('A saved note must contain text.');
  }
  if (bleeding === null && note === undefined) {
    throw new TypeError('A daily record needs a bleeding observation or a note.');
  }
  return { date, bleeding, periodStart, ...(note === undefined ? {} : { note }) };
}

export function sameRecord(a, b) {
  return a === b || Boolean(a && b && a.date === b.date &&
    a.bleeding === b.bleeding && a.periodStart === b.periodStart && a.note === b.note);
}

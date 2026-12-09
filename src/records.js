import { parseDate } from './dates.js';
import { MUCUS_APPEARANCES, MUCUS_SENSATIONS } from './sensiplan-mucus.js';

export const BLEEDING_LABELS = Object.freeze({
  spotting: 'Spotting', light: 'Light', medium: 'Medium', heavy: 'Heavy'
});

export function supportsStart(bleeding) {
  return ['light', 'medium', 'heavy'].includes(bleeding);
}

export function validateRecord(record) {
  return validate(record, false);
}

export function validateLegacyRecord(record) {
  return validate(record, true);
}

export function removeLegacyBleeding(record) {
  if (record.bleeding !== 'none') return record;
  return hasOtherObservations(record) ? { ...record, bleeding: null } : null;
}

export function hasOtherObservations(record) {
  return Boolean(record?.note || record?.ovulation || record?.mucus || record?.temperature);
}

function validateMucus(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length === 0 || Object.entries(value).some(([key, choice]) =>
        typeof choice !== 'string' || (key === 'sensation' ? !Object.hasOwn(MUCUS_SENSATIONS, choice) :
          key === 'appearance' ? !Object.hasOwn(MUCUS_APPEARANCES, choice) : true))) {
    throw new TypeError('Choose valid mucus observations.');
  }
  const { sensation, appearance } = value;
  return { ...(sensation ? { sensation } : {}), ...(appearance ? { appearance } : {}) };
}

export function temperatureCelsius({ unit, hundredths }) {
  return unit === 'C' ? hundredths / 100 : (hundredths / 100 - 32) * 5 / 9;
}

function validateTemperature(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some((key) => !['unit', 'hundredths', 'time', 'disturbed', 'disturbanceDecision'].includes(key))) {
    throw new TypeError('Enter a valid temperature reading.');
  }
  const { unit, hundredths, time, disturbed, disturbanceDecision } = value;
  if (!['C', 'F'].includes(unit) || !Number.isSafeInteger(hundredths) || hundredths <= 0 ||
      temperatureCelsius(value) <= 0) {
    throw new TypeError('Enter a positive temperature in °C or °F with up to two decimal places.');
  }
  if (time !== undefined && (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    throw new TypeError('Enter a valid measurement time.');
  }
  if ((disturbed !== undefined && typeof disturbed !== 'boolean') ||
      (disturbanceDecision !== undefined && (disturbed !== true ||
        !['include', 'exclude'].includes(disturbanceDecision)))) {
    throw new TypeError('Choose whether to use a disturbed reading.');
  }
  return { unit, hundredths, ...(time === undefined ? {} : { time }),
    ...(disturbed ? { disturbed: true } : {}), ...(disturbanceDecision ? { disturbanceDecision } : {}) };
}

function validate(record, legacy) {
  if (!record || typeof record !== 'object') throw new TypeError('Invalid daily record.');
  parseDate(record.date);
  const { date, bleeding, periodStart, note } = record;
  const ovulation = record.ovulation ?? false;
  if ((bleeding !== null && !(typeof bleeding === 'string' &&
      (Object.hasOwn(BLEEDING_LABELS, bleeding) || (legacy && bleeding === 'none')))) ||
      typeof record.periodStart !== 'boolean') {
    throw new TypeError('Choose a bleeding observation and a valid period-start marker.');
  }
  if (periodStart && !supportsStart(bleeding)) {
    throw new TypeError('A period start requires light, medium, or heavy bleeding.');
  }
  if (Object.hasOwn(record, 'ovulation') && typeof record.ovulation !== 'boolean') {
    throw new TypeError('Invalid ovulation marker.');
  }
  if (Object.hasOwn(record, 'note') && (typeof note !== 'string' || !note.trim())) {
    throw new TypeError('A saved note must contain text.');
  }
  const mucus = Object.hasOwn(record, 'mucus') ? validateMucus(record.mucus) : undefined;
  const temperature = Object.hasOwn(record, 'temperature') ? validateTemperature(record.temperature) : undefined;
  if (bleeding === null && note === undefined && !ovulation && !mucus && !temperature) {
    throw new TypeError('A daily record needs an observation, a note, or an ovulation mark.');
  }
  return { date, bleeding, periodStart, ...(note === undefined ? {} : { note }),
    ...(ovulation ? { ovulation } : {}), ...(mucus ? { mucus } : {}), ...(temperature ? { temperature } : {}) };
}

export function sameRecord(a, b) {
  return a === b || Boolean(a && b && a.date === b.date &&
    a.bleeding === b.bleeding && a.periodStart === b.periodStart && a.note === b.note &&
    Boolean(a.ovulation) === Boolean(b.ovulation) && sameCycleObservations(a, b));
}

export function sameCycleObservations(a, b) {
  return a?.mucus?.sensation === b?.mucus?.sensation && a?.mucus?.appearance === b?.mucus?.appearance &&
    a?.temperature?.unit === b?.temperature?.unit && a?.temperature?.hundredths === b?.temperature?.hundredths &&
    a?.temperature?.time === b?.temperature?.time &&
    Boolean(a?.temperature?.disturbed) === Boolean(b?.temperature?.disturbed) &&
    a?.temperature?.disturbanceDecision === b?.temperature?.disturbanceDecision;
}

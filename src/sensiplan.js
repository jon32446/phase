const mucusRanks = new Map([['dry', 0], ['none', 0], ['damp', 1], ['S', 2], ['S+', 3]]);
const possibleMucusRanks = [...new Set(mucusRanks.values())];
const obscured = 'obscured-by-menstruation';
const unavailable = (reason) => ({ status: 'cannot-evaluate', reason });

function validateDays(days) {
  if (!Array.isArray(days)) throw new TypeError('Expected an array of cycle days.');
  for (const day of days) {
    if (!day || typeof day !== 'object' || Array.isArray(day) ||
        (day.mucus != null && day.mucus !== obscured && !mucusRanks.has(day.mucus))) {
      throw new TypeError('Expected one entry per day with a supported mucus category or a gap.');
    }
    const reading = day.temperature;
    if (reading != null && (!['C', 'F'].includes(reading.unit) ||
        !Number.isSafeInteger(reading.hundredths) || reading.hundredths <= 0 ||
        (reading.disturbed !== undefined && typeof reading.disturbed !== 'boolean'))) {
      throw new TypeError('Expected a temperature with a unit and integer hundredths.');
    }
    if (reading?.disturbanceDecision !== undefined && (reading.disturbed !== true ||
        !['include', 'exclude'].includes(reading.disturbanceDecision))) {
      throw new TypeError('Only a flagged temperature can have an include or exclude decision.');
    }
  }
}

function roundTemperature({ unit, hundredths }) {
  const gridSteps = unit === 'C' ? hundredths / 5 : (hundredths - 3200) / 9;
  return Math.round(gridSteps) * 5;
}

function temperatureShift(readings) {
  for (const count of [4, 3]) {
    if (readings.length < 6 + count) continue;
    const baseline = readings.slice(-6 - count, -count);
    const rise = readings.slice(-count);
    const line = Math.max(...baseline.map(({ rounded }) => rounded));
    const above = rise.map(({ rounded }) => rounded > line);
    const last = rise.at(-1);
    const reachesThreshold = last.rounded - line >= 20;
    let rule;
    if (count === 3 && above.every(Boolean) && reachesThreshold) rule = 'standard';
    if (count === 4 && above.every(Boolean) && rise[2].rounded - line < 20) rule = 'slow-rise';
    if (count === 4 && above[0] && above[3] && above[1] !== above[2] && reachesThreshold) rule = 'single-dip';
    if (rule) return { rule, baselineDays: baseline.map(({ day }) => day), lineHundredthsC: line,
      firstHigherDay: rise[0].day, completedDay: last.day };
  }
  return null;
}

function addTemperature(readings, reading, day) {
  readings.push({ day, rounded: roundTemperature(reading) });
  if (readings.length > 10) readings.shift();
  return temperatureShift(readings);
}

export function evaluateTemperature(days) {
  validateDays(days);
  const readings = [];
  for (const [index, { temperature }] of days.entries()) {
    if (!temperature) continue;
    if (temperature.disturbed && !temperature.disturbanceDecision) return unavailable('disturbed-temperature');
    if (temperature.disturbanceDecision !== 'exclude') {
      const shift = addTemperature(readings, temperature, index + 1);
      if (shift) return { status: 'shift-confirmed', ...shift };
    }
  }
  return unavailable('temperature-shift-not-confirmed');
}

export function evaluateClosing({ context, days }) {
  if (context !== 'standard') return unavailable('unsupported-cycle-context');
  validateDays(days);
  const readings = [];
  const excludedTemperatureDays = [];
  let temperature = null;
  let peaks = new Map([[0, { day: 0, rank: 0 }]]);
  let pastObscuredDays = false;
  for (const [index, observation] of days.entries()) {
    const day = index + 1;
    const { temperature: reading, mucus } = observation;
    if (mucus === obscured && pastObscuredDays) return unavailable('mucus-obscured-after-observation');
    if (!temperature && reading != null) {
      if (reading.disturbed && !reading.disturbanceDecision) return unavailable('disturbed-temperature');
      if (reading.disturbanceDecision === 'exclude') {
        excludedTemperatureDays.push(day);
      } else {
        temperature = addTemperature(readings, reading, day);
      }
    }

    if (mucus === obscured) continue;
    pastObscuredDays = true;
    const ranks = mucus == null ? possibleMucusRanks : [mucusRanks.get(mucus)];
    const nextPeaks = new Map();
    for (const peak of peaks.values()) {
      for (const rank of ranks) {
        const next = rank > 0 && rank >= peak.rank ? { day, rank } : peak;
        nextPeaks.set(`${next.day}:${next.rank}`, next);
      }
    }
    peaks = nextPeaks;
    if (temperature) {
      const completed = [...peaks.values()].filter((peak) => peak.rank > 0 && day - peak.day >= 3);
      if (completed.length === 0) continue;
      const peakDay = completed[0].day;
      // A branch that closes today cannot agree with one that closes later.
      if (completed.length !== peaks.size || completed.some((peak) => peak.day !== peakDay)) {
        return unavailable('missing-mucus-observation');
      }
      return { status: 'checks-complete', completedDay: day, temperature: { ...temperature, excludedTemperatureDays },
        mucus: { peakDay, completedDay: peakDay + 3 } };
    }
  }
  return unavailable(!temperature ? 'temperature-shift-not-confirmed' : 'mucus-peak-not-confirmed');
}

export function evaluateOpening({ context, days, priorFirstHigherDays }) {
  if (context !== 'standard') return unavailable('unsupported-cycle-context');
  validateDays(days);
  if (priorFirstHigherDays == null) return unavailable('unknown-cycle-history');
  if (!Array.isArray(priorFirstHigherDays)) throw new TypeError('Expected an array of prior cycle summaries.');
  let earliest = Infinity;
  let evaluated = 0;
  for (const day of priorFirstHigherDays) {
    if (day === null) continue;
    if (!Number.isSafeInteger(day) || day < 7) throw new TypeError('Invalid prior first higher day.');
    earliest = Math.min(earliest, day);
    evaluated++;
  }
  if (!days.length) return unavailable('cycle-not-started');
  if (priorFirstHigherDays.at(-1) == null) {
    return { status: 'opening-found', day: 1, trigger: 'no-previous-rise' };
  }

  const lastDayBeforeOpening = evaluated < 12 ? Math.min(5, earliest - 8) : earliest - 8;
  const calculatedDay = Math.max(1, lastDayBeforeOpening + 1);
  let observedMucus = false;
  for (const [index, { mucus }] of days.entries()) {
    const day = index + 1;
    if (day === calculatedDay) {
      return { status: 'opening-found', day, trigger: 'history', calculatedDay };
    }
    if (mucus == null) return unavailable('missing-mucus-observation');
    if (mucus === obscured) {
      if (observedMucus) return unavailable('mucus-obscured-after-observation');
      continue;
    }
    observedMucus = true;
    if (mucusRanks.get(mucus) > 0) {
      return { status: 'opening-found', day, trigger: 'mucus', calculatedDay };
    }
  }
  return unavailable('opening-not-yet-observed');
}

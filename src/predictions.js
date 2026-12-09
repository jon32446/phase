import { addDays, dayDifference, parseDate } from './dates.js';
import {
  containsDate, deriveHistory, expandReviewSpan, overlaps, reviewNeedsAttention,
  startsInSpan, summarizeIntervals
} from './history.js';

export const PREDICTION_VERSION = 2;
const MIN_HISTORY = 3;
const HISTORY_LIMIT = 6;
const OVULATION_OFFSET = 14;
const FERTILE_LEAD = 5;

const usable = (interval) => ['complete', 'provisional'].includes(interval.status);
const sameStarts = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function median(sorted) {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function baseline(intervals) {
  const lengths = intervals.filter(usable).slice(-HISTORY_LIMIT)
    .map((interval) => interval.days).sort((a, b) => a - b);
  if (lengths.length < MIN_HISTORY) return null;
  return { threshold: median(lengths) * 1.5, count: lengths.length };
}

export function validateDismissal(value) {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid check-in dismissal.');
  const { id, start, end, anchor, starts } = value;
  parseDate(start);
  parseDate(end);
  if (anchor !== null) parseDate(anchor);
  if (start >= end || (anchor !== null && !containsDate(value, anchor)) ||
      id !== (anchor === null ? `span:${start}/${end}` : `open:${anchor}`) || !Array.isArray(starts)) {
    throw new TypeError('Invalid check-in dismissal.');
  }
  for (const [index, date] of starts.entries()) {
    parseDate(date);
    if (!containsDate(value, date) || (index > 0 && starts[index - 1] >= date)) {
      throw new TypeError('Invalid dismissed-start context.');
    }
  }
  return { id, start, end, anchor, starts: [...starts] };
}

export function sameDismissal(a, b) {
  return a === b || Boolean(a && b && a.id === b.id && a.start === b.start &&
    a.end === b.end && a.anchor === b.anchor && sameStarts(a.starts, b.starts));
}

export function deriveInsights(records, reviews, dismissals, today) {
  const base = deriveHistory(records, reviews, today);
  const checks = new Map();
  const addCheck = (requested, reason, comparison = null, anchor = null) => {
    const reviewed = expandReviewSpan(requested, reviews);
    const span = expandReviewSpan(reviewed, [...checks.values()]);
    const merged = [...checks.values()].filter((check) => overlaps(check, span));
    for (const check of merged) checks.delete(check.id);
    anchor ??= merged.find((check) => check.anchor)?.anchor ?? null;
    const id = anchor === null ? `span:${span.start}/${span.end}` : `open:${anchor}`;
    const priority = { limited: 1, long: 2, changed: 3 };
    const source = [{ reason, comparison }, ...merged]
      .sort((a, b) => priority[b.reason] - priority[a.reason])[0];
    checks.set(id, {
      id, ...span, anchor, starts: startsInSpan(base.starts, span),
      reason: source.reason, comparison: source.comparison
    });
  };
  // Score each gap against the same unflagged input set, not a cascading detection result.
  const intervals = base.intervals.map((interval) => {
    const answers = reviews.filter((review) => overlaps(interval, review));
    if (answers.some((review) => reviewNeedsAttention(review, base.starts))) {
      addCheck(interval, 'changed');
    }

    if (interval.status !== 'provisional') return interval;
    const comparison = baseline(base.intervals.filter((other) => other !== interval));
    if (!comparison) {
      addCheck(interval, 'limited');
      return interval;
    }
    if (interval.days > comparison.threshold) {
      addCheck(interval, 'long', { ...comparison, days: interval.days });
      return { ...interval, status: 'unresolved' };
    }
    return interval;
  });

  let openBlocked = false;
  if (base.openSpan) {
    const open = base.openSpan;
    const answers = reviews.filter((review) => overlaps(open, review));
    const changed = answers.some((review) => reviewNeedsAttention(review, base.starts));
    const unresolved = answers.some((review) => review.missingUnresolved ||
      review.answer === 'unsure' || reviewNeedsAttention(review, base.starts));
    if (changed) addCheck(open, 'changed', null, open.start);
    openBlocked = unresolved;
    if (!unresolved) {
      const completeThrough = answers.filter((review) => review.answer === 'complete' &&
        review.start <= open.start).map((review) => review.end).sort().at(-1);
      const coolingDown = completeThrough &&
        (completeThrough >= today || dayDifference(completeThrough, today) < 7);
      if (!coolingDown) {
        const comparison = baseline(base.intervals);
        const days = dayDifference(open.start, today);
        if (!comparison) addCheck(open, 'limited', null, open.start);
        else if (days > comparison.threshold) {
          addCheck(open, 'long', { ...comparison, days }, open.start);
          openBlocked = true;
        }
      }
    }
  }
  const recent = intervals.slice(-HISTORY_LIMIT);
  const eligible = recent.filter(usable);
  let forecast;
  if (openBlocked || recent.some((interval) => interval.status === 'unresolved')) {
    forecast = {
      status: 'blocked',
      reason: openBlocked ? 'Start history since the latest start is missing or unresolved.' :
        'One or more of the six most recent recorded intervals need history review.'
    };
  } else if (eligible.length < MIN_HISTORY) {
    forecast = { status: 'insufficient' };
  } else {
    const lengths = eligible.map((interval) => interval.days).sort((a, b) => a - b);
    try {
      const anchor = base.starts.at(-1);
      const start = addDays(anchor, Math.max(1, lengths[0] - 2));
      const end = addDays(anchor, lengths.at(-1) + 2);
      const bestDate = addDays(anchor, Math.round(median(lengths)));
      forecast = { status: today > end ? 'passed' : 'available', start, end, bestDate };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      forecast = { status: 'unavailable', reason: 'The estimated dates fall outside the supported calendar.' };
    }
  }
  return {
    history: { ...base, intervals, openBlocked, summary: summarizeIntervals(intervals) },
    checkins: [...checks.values()].filter((check) => !dismissals.some((dismissal) =>
      dismissal.id === check.id && sameStarts(dismissal.starts, check.starts))),
    forecast: {
      ...forecast, sampleCount: eligible.length,
      provisionalCount: eligible.filter((interval) => interval.status === 'provisional').length
    }
  };
}

export function deriveOvulationWindows(records, { history, forecast }) {
  const marked = records.filter((record) => record.ovulation).map((record) => record.date);
  const windows = [];
  const addWindow = (start, nextStart, kind) => {
    if (marked.some((date) => date >= start && (kind === 'current' || date < nextStart))) return;
    if (dayDifference(start, nextStart) < OVULATION_OFFSET + FERTILE_LEAD) return;
    const ovulation = addDays(nextStart, -OVULATION_OFFSET);
    windows.push({ start: addDays(ovulation, -FERTILE_LEAD), ovulation, kind });
  };
  for (const interval of history.intervals) {
    if (usable(interval)) addWindow(interval.start, interval.end, 'retrospective');
  }
  if (forecast.status === 'available') {
    addWindow(history.starts.at(-1), forecast.bestDate, 'current');
  }
  for (const ovulation of marked) {
    const lead = Math.min(FERTILE_LEAD, dayDifference('0001-01-01', ovulation));
    windows.push({ start: addDays(ovulation, -lead), ovulation, kind: 'manual' });
  }
  return windows;
}

import { addDays, dateLabel, dayDifference, parseDate } from './dates.js';
import { BLEEDING_LABELS, temperatureCelsius } from './records.js';
import { evaluateClosing, evaluateOpening, evaluateTemperature } from './sensiplan.js';
import { classifyMucus } from './sensiplan-mucus.js';

const MUCUS_LABELS = {
  none: 'No sensation or visible mucus', dry: 'Dry', damp: 'Damp',
  S: 'S: mucus such as cloudy, creamy or sticky',
  'S+': 'S+: wet or slippery sensation, or mucus such as clear, stretchy or watery',
  unknown: 'Unclassified'
};
const MUCUS_MARKS = { none: 'Ø', dry: 't', damp: 'f', S: 'S', 'S+': 'S+', unknown: '?' };
const POTENTIALLY_FERTILE = 'Potentially fertile';
const FERTILITY_UNKNOWN = 'Fertility unknown';
const FLOW = { spotting: 1, light: 2, medium: 3, heavy: 4 };
const CYCLE_RANGE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const MAX_CHART_DAYS = 366;
const svgNS = 'http://www.w3.org/2000/svg';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function svgElement(tag, attrs, text) {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
}

function chartDays(records, start, end) {
  return Array.from({ length: dayDifference(start, end) + 1 }, (_, index) => {
    const date = addDays(start, index);
    const record = records.get(date);
    return { date, temperature: record?.temperature,
      bleeding: record?.bleeding, mucus: classifyMucus(record?.mucus), recordedMucus: Boolean(record?.mucus) };
  });
}

function supported(interval) {
  return interval && ['provisional', 'complete'].includes(interval.status);
}

function priorRises(records, history, index) {
  const rises = [];
  const temperatures = [...records.values()].filter(({ temperature }) => temperature);
  for (const [position, interval] of history.intervals.slice(0, index).entries()) {
    const last = addDays(interval.end, -1);
    const readings = temperatures.filter(({ date }) => date >= interval.start && date <= last);
    const result = supported(interval) && interval.days <= MAX_CHART_DAYS && readings.length >= 9 ?
      evaluateTemperature(chartDays(records, interval.start, last)) : null;
    if (result?.status === 'shift-confirmed') rises.push(result.firstHigherDay);
    else if (position === index - 1 || rises.length) return undefined;
  }
  return rises.length ? rises : undefined;
}

function closingText(result) {
  return ({
    'missing-mucus-observation': 'A missing or incomplete mucus observation could change the result.',
    'disturbed-temperature': 'Choose whether to include or exclude the flagged temperature.',
    'temperature-shift-not-confirmed': 'There is no confirmed temperature rise in this chart yet.',
    'mucus-peak-not-confirmed': 'The chart does not yet show a peak followed by three lower mucus observations.'
  })[result.reason] ?? 'Phase could not complete the closing check for this chart.';
}

function summary(days, closing, opening, historyUncertain, current, hasWindow) {
  const box = element('div', null, 'cycle-summary forecast-card');
  const fertility = element('div', null, 'cycle-summary-wide');
  const fertilityText = hasWindow ? `Days ${opening.day} to ${closing.completedDay}, including the closing day.` :
    opening.status !== 'opening-found' ? 'Phase cannot highlight potentially fertile days without an opening date.' :
      closing.status === 'checks-complete' ? 'The closing date comes before the opening date, so Phase cannot show a window.' :
        current ? 'The potentially fertile span may still be open.' :
          'The closing check did not establish when the potentially fertile span ended.';
  fertility.append(element('h3', 'Potentially fertile days'), element('p', fertilityText));
  box.append(fertility);
  if (historyUncertain) {
    const item = element('div', null, 'cycle-summary-wide');
    item.append(element('h3', 'Cycle checks unavailable'),
      element('p', 'This span may be missing a period start. You can still read or edit the observations below.'));
    box.append(item);
    return box;
  }
  if (closing.status === 'checks-complete') {
    for (const [label, value] of [
      ['Closing check', `Day ${closing.completedDay}, evening`],
      ['Mucus peak', `Day ${closing.mucus.peakDay}`],
      ['Temperature check', `Completed on day ${closing.temperature.completedDay}`]
    ]) {
      const item = element('div');
      item.append(element('h3', label), element('p', value));
      box.append(item);
    }
  } else {
    const item = element('div', null, 'cycle-summary-wide');
    item.append(element('h3', 'Closing check incomplete'), element('p', closingText(closing)));
    box.append(item);
  }
  const openingLine = element('p', null, 'cycle-summary-wide');
  const firstSign = days.findIndex(({ mucus }) => ['damp', 'S', 'S+'].includes(mucus)) + 1;
  openingLine.textContent = opening.status === 'opening-found' ?
    `Opening check: day ${opening.day} (${opening.trigger === 'history' ? 'temperature history' : 'recorded mucus sign'}).` :
    `${firstSign ? `First recorded mucus sign: day ${firstSign}. ` : ''}${
      opening.reason === 'missing-mucus-observation' ? 'A mucus gap could hide an earlier sign.' :
        opening.reason === 'unknown-cycle-history' ? 'The opening check needs a confirmed rise in the preceding chart.' :
          opening.reason === 'mucus-obscured-after-observation' ? 'Bleeding could hide an earlier mucus sign.' :
            'The chart has not reached an opening date yet.'}`;
  box.append(openingLine);
  return box;
}

function plot(days, closing) {
  const step = 44;
  const width = days.length * step;
  const values = days.flatMap(({ temperature }) => temperature ? [temperatureCelsius(temperature)] : []);
  const svg = svgElement('svg', { width, height: 164, 'aria-hidden': 'true' });
  if (!values.length) return { svg, scale: [] };
  const min = values.reduce((a, b) => Math.min(a, b));
  const max = values.reduce((a, b) => Math.max(a, b));
  const increment = Math.max(.1, Math.ceil((max - min) / .4) / 10);
  const lower = Math.floor(min / increment) * increment;
  const upper = Math.max(lower + increment * 4, Math.ceil(max / increment) * increment);
  const y = (value) => 12 + (upper - value) * 138 / (upper - lower);
  const x = (index) => index * step + step / 2;
  const scale = Array.from({ length: 5 }, (_, index) => upper - index * (upper - lower) / 4);
  for (const value of scale) {
    svg.append(svgElement('line', { x1: 0, x2: width, y1: y(value), y2: y(value), class: 'chart-gridline' }));
  }
  if (closing.status === 'checks-complete') {
    for (const day of new Set([closing.mucus.peakDay, closing.temperature.firstHigherDay,
      closing.temperature.completedDay, closing.completedDay])) {
      svg.append(svgElement('line', { x1: x(day - 1), x2: x(day - 1), y1: 0, y2: 164, class: 'chart-event' }));
    }
    const baseline = y(closing.temperature.lineHundredthsC / 100);
    svg.append(svgElement('line', { x1: x(closing.temperature.baselineDays[0] - 1),
      x2: x(closing.temperature.completedDay - 1), y1: baseline, y2: baseline, class: 'chart-event' }));
  }
  let last;
  for (const [index, { temperature }] of days.entries()) {
    if (!temperature) {
      last = undefined;
      continue;
    }
    const cx = x(index);
    const cy = y(temperatureCelsius(temperature));
    const excluded = temperature.disturbanceDecision === 'exclude';
    const unresolved = temperature.disturbed && !temperature.disturbanceDecision;
    if (excluded || unresolved) {
      svg.append(excluded ? svgElement('path', {
        d: `M${cx - 4},${cy - 4}l8,8m0,-8l-8,8`, class: 'chart-flagged'
      }) : svgElement('circle', { cx, cy, r: 5, class: 'chart-flagged' }));
      last = undefined;
      continue;
    }
    if (last) svg.append(svgElement('line', { x1: last.x, y1: last.y, x2: cx, y2: cy, class: 'chart-trace' }));
    svg.append(svgElement('circle', { cx, cy, r: 3, class: 'chart-point' }));
    last = { x: cx, y: cy };
  }
  return { svg, scale };
}

function renderPlot(days, closing, isInWindow, onDay) {
  const figure = element('figure', null, 'cycle-figure');
  const labels = element('div', null, 'cycle-axis');
  const graph = plot(days, closing);
  const scale = element('div', null, 'cycle-scale');
  scale.append(element('span', '°C', 'cycle-axis-unit'));
  for (const value of graph.scale) scale.append(element('span', value.toFixed(2)));
  labels.append(scale, element('span', 'Day'), element('span', 'Mucus'), element('span', 'Bleeding'),
    element('span', 'Checks'), element('span', 'Fertility'));
  const scroll = element('div', null, 'cycle-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Scrollable cycle timeline');
  const columns = element('div', null, 'cycle-columns');
  for (const [index, entry] of days.entries()) {
    const day = index + 1;
    const column = element('div', null, 'cycle-column');
    const button = element('button', String(day), 'cycle-day');
    button.type = 'button';
    button.dataset.date = entry.date;
    const temperature = entry.temperature;
    const reading = temperature ? `${(temperature.hundredths / 100).toFixed(2)} °${temperature.unit}${
      temperature.time ? ` at ${temperature.time}` : ''}${
      temperature.disturbanceDecision === 'exclude' ? ', excluded' :
        temperature.disturbed && !temperature.disturbanceDecision ? ', disturbance decision needed' : ''}` : 'no temperature';
    const mucus = entry.mucus ?? (entry.recordedMucus ? 'unknown' : null);
    const inWindow = isInWindow(entry.date);
    const markers = [];
    if (closing.status === 'checks-complete') {
      if (day === closing.temperature.firstHigherDay) markers.push(['H', 'first higher reading']);
      if (day === closing.mucus.peakDay) markers.push(['P', 'mucus peak']);
      if (day === closing.temperature.completedDay) markers.push(['T', 'temperature check complete']);
      if (day === closing.completedDay) markers.push(['C', 'closing check complete']);
    }
    const label = `Day ${day}, ${dateLabel(entry.date)}: ${reading}, ${
      mucus ? MUCUS_LABELS[mucus] : 'mucus not recorded'}, ${
      BLEEDING_LABELS[entry.bleeding] ?? 'bleeding not recorded'}${markers.map(([, mark]) => `, ${mark}`).join('')}. ${
      inWindow ? POTENTIALLY_FERTILE : FERTILITY_UNKNOWN}`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.addEventListener('click', () => onDay(entry.date));
    const flow = element('span', null, 'cycle-flow');
    if (entry.bleeding) flow.style.setProperty('--flow-level', FLOW[entry.bleeding]);
    const details = element('div', null, 'cycle-column-marks');
    details.setAttribute('aria-hidden', 'true');
    const fertilityMark = element('span', inWindow ? null : '?', 'cycle-fertility');
    fertilityMark.toggleAttribute('data-fertile', inWindow);
    details.append(element('span', MUCUS_MARKS[mucus]), flow, element('span', markers.map(([mark]) => mark).join('/')),
      fertilityMark);
    column.append(button, details);
    columns.append(column);
  }
  scroll.append(graph.svg, columns);
  const body = element('div', null, 'cycle-plot');
  body.append(labels, scroll);
  const legend = element('figcaption', null, 'legend cycle-legend');
  for (const label of ['● Temperature', '× Excluded', '○ Decision needed', 'Ø No mucus seen or felt',
    't Dry · f Damp · ? Unclassified', 'Blank: no entry', MUCUS_LABELS.S, MUCUS_LABELS['S+'],
    'H First higher reading · P Mucus peak',
    'T Temperature check · C Closing check']) legend.append(element('span', label));
  const fertilityKey = element('span', POTENTIALLY_FERTILE);
  const swatch = element('span', null, 'fertile-swatch');
  swatch.setAttribute('aria-hidden', 'true');
  fertilityKey.prepend(swatch);
  legend.append(fertilityKey, element('span', `? ${FERTILITY_UNKNOWN}`));
  figure.append(body, legend);
  return { figure, scroll };
}

export function createCycleChart(container, onDay) {
  let selectedStart;
  let latestStart;
  let estimatedDates;
  const isInWindow = (date) => Boolean(estimatedDates && date >= estimatedDates.start && date <= estimatedDates.end);
  function render(records, history, today) {
    estimatedDates = undefined;
    const starts = history.starts;
    if (!starts.length) {
      selectedStart = latestStart = undefined;
      container.replaceChildren(element('h2', 'Start with a period date'),
        element('p', 'Mark the start of a period in Calendar to see a cycle chart. You can record mucus and temperature before then.'));
      return;
    }
    const scrollLeft = container.querySelector('.cycle-scroll')?.scrollLeft ?? 0;
    const previousSelection = selectedStart;
    const wasCurrent = previousSelection === latestStart;
    if (wasCurrent || !starts.includes(selectedStart)) selectedStart = starts.at(-1);
    latestStart = starts.at(-1);
    const index = starts.indexOf(selectedStart);
    const current = index === starts.length - 1;
    const end = current ? today : addDays(starts[index + 1], -1);
    const uncertain = current ? history.openBlocked : !supported(history.intervals[index]);
    const toolbar = element('div', null, 'calendar-toolbar cycle-toolbar');
    toolbar.append(element('h2', CYCLE_RANGE.formatRange(parseDate(selectedStart), parseDate(end))));
    const controls = element('div', null, 'month-controls');
    for (const [offset, text, name] of [[-1, '‹', 'Previous cycle'], [1, '›', 'Next cycle']]) {
      const button = element('button', text, 'icon-button');
      button.type = 'button';
      button.setAttribute('aria-label', name);
      button.disabled = !starts[index + offset];
      button.addEventListener('click', () => {
        selectedStart = starts[index + offset];
        render(records, history, today);
        const target = controlsFor(name);
        (target?.disabled ? container.querySelector('.month-controls button:not(:disabled)') : target)?.focus();
      });
      controls.append(button);
    }
    const controlsFor = (name) => container.querySelector(`.month-controls button[aria-label="${name}"]`);
    toolbar.append(controls);
    if (dayDifference(selectedStart, end) >= MAX_CHART_DAYS) {
      container.replaceChildren(toolbar, element('p', 'This span is too long to chart as one cycle. You can still read or edit its entries in Calendar.'));
      return;
    }
    const days = chartDays(records, selectedStart, end);
    const stub = { status: 'cannot-evaluate' };
    const closing = uncertain ? stub : evaluateClosing({ context: 'standard', days });
    const opening = uncertain ? stub : evaluateOpening({
      context: 'standard', days, priorFirstHigherDays: priorRises(records, history, index)
    });
    if (opening.status === 'opening-found' && closing.status === 'checks-complete' && opening.day <= closing.completedDay) {
      estimatedDates = { start: days[opening.day - 1].date, end: days[closing.completedDay - 1].date };
    }
    const { figure, scroll } = renderPlot(days, closing, isInWindow, onDay);
    container.replaceChildren(toolbar, summary(days, closing, opening, uncertain, current, Boolean(estimatedDates)), figure,
      element('p', 'These checks cover standard cycles only. Phase does not label days as infertile. Do not rely on this chart for contraception.', 'fertility-warning'));
    if (previousSelection === selectedStart) scroll.scrollLeft = scrollLeft;
    else if (current && closing.status === 'checks-complete') {
      scroll.scrollLeft = Math.max(0, closing.mucus.peakDay * 44 - scroll.clientWidth / 2);
    }
  }
  return { render, fertilityFor: (date) => isInWindow(date) ? POTENTIALLY_FERTILE : FERTILITY_UNKNOWN };
}

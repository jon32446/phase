import { test, expect } from '@playwright/test';

const FIXED_TIME = new Date('2026-11-08T12:00:00Z');
const day = (page, date) => page.locator(`#calendar button[data-date="${date}"]`);
const editor = (page) => page.getByRole('dialog');

async function start(page, path = '/') {
  await page.clock.install({ time: FIXED_TIME });
  await page.goto(path);
  await expect(page.getByRole('status')).toHaveText('Local records ready.');
}

async function edit(page, date, bleeding, periodStart = false) {
  await day(page, date).click();
  await expect(editor(page)).toBeVisible();
  await page.locator(`#bleeding input[value="${bleeding}"]`).check();
  await page.getByLabel('Period started this day').setChecked(periodStart);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor(page)).not.toBeVisible();
}

async function storedRecords(page) {
  return page.evaluate(async () => {
    const { openStorage } = await import(new URL('src/storage.js', location.href));
    const store = await openStorage();
    try {
      return await store.read();
    } finally {
      store.db.close();
    }
  });
}

test('cycle chart edits share the diary, preserve both signals, and can be undone', async ({ page }) => {
  await start(page, '/phase/');
  await edit(page, '2026-11-01', 'medium', true);
  await page.getByRole('button', { name: 'Cycle chart', exact: true }).click();
  const chart = page.locator('#cycle-chart');
  const chartDay = chart.locator('[data-date="2026-11-02"]');
  await chartDay.click();
  await page.getByLabel('What did you feel?').selectOption('damp');
  await page.getByLabel('What did you see?').selectOption('none');
  await page.getByLabel('Basal temperature', { exact: true }).fill('97.70');
  await page.getByLabel('Temperature unit').selectOption('F');
  await page.getByLabel('Measurement time (optional)').fill('06:15');
  await page.getByLabel('Disturbed reading').check();
  await page.getByLabel('Use this reading in the check?').selectOption('exclude');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(editor(page)).not.toBeVisible();
  await expect(chartDay).toBeFocused();
  await expect(chartDay).toHaveAccessibleName(/97\.70 °F at 06:15, excluded, Damp/);
  await chartDay.click();
  await page.getByRole('button', { name: 'Clear temperature reading' }).click();
  await save.click();
  await expect(chartDay).toHaveAccessibleName(/no temperature, Damp/);
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(chartDay).toHaveAccessibleName(/97\.70 °F/);
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  await edit(page, '2026-11-02', 'light');
  await day(page, '2026-11-02').click();
  await page.getByRole('button', { name: 'Clear bleeding observation' }).click();
  await expect(editor(page)).not.toBeVisible();
  expect((await storedRecords(page)).at(-1)).toEqual({
    date: '2026-11-02', bleeding: null, periodStart: false,
    mucus: { sensation: 'damp', appearance: 'none' },
    temperature: { unit: 'F', hundredths: 9770, time: '06:15', disturbed: true, disturbanceDecision: 'exclude' }
  });
});

test('cycle chart highlights potentially fertile days only when both checks establish dates', async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    const { openStorage } = await import('/src/storage.js');
    const store = await openStorage();
    try {
      for (const [month, count, riseDay] of [['09', 14, 11], ['10', 10, 7], ['11', 8, null]]) {
        for (let day = 1; day <= count; day++) {
          const date = `2026-${month}-${String(day).padStart(2, '0')}`;
          await store.replaceDay(date, { date, bleeding: day === 1 ? 'medium' : null, periodStart: day === 1,
            mucus: { sensation: day === (riseDay ?? 3) ? 'wet-slippery' : 'neutral', appearance: 'none' },
            ...(riseDay ? { temperature: { unit: 'C', hundredths: day < riseDay ? 3620 : 3650 } } : {})
          }, null);
        }
      }
    } finally {
      store.db.close();
    }
  });
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Local records ready.');
  await page.getByRole('button', { name: 'Cycle chart', exact: true }).click();
  const chart = page.locator('#cycle-chart');
  const chartDay = (date) => chart.locator(`[data-date="${date}"]`);
  const highlights = chart.locator('.cycle-fertility[data-fertile]');
  await expect(chart.getByText(/Opening check: day 1/)).toBeVisible();
  await expect(chart.getByText('Closing check incomplete')).toBeVisible();
  await expect(chart.getByRole('heading', { name: 'Potentially fertile days' })).toBeVisible();
  await expect(chart.getByText('The potentially fertile span may still be open.')).toBeVisible();
  await expect(highlights).toHaveCount(0);
  await expect(chartDay('2026-11-01')).toHaveAccessibleName(/Fertility unknown$/);
  await chart.getByRole('button', { name: 'Previous cycle' }).click();
  await expect(chart.getByText('Days 4 to 10, including the closing day.')).toBeVisible();
  await expect(chart.getByText('Day 10, evening')).toBeVisible();
  await expect(chart.getByText('Completed on day 9')).toBeVisible();
  await expect(chart.getByText('S: mucus such as cloudy, creamy or sticky', { exact: true })).toBeVisible();
  await expect(chart.getByText(/^S\+: wet or slippery sensation/)).toBeVisible();
  await expect(chartDay('2026-10-07')).toHaveAccessibleName(/first higher reading, mucus peak/);
  await expect(highlights).toHaveCount(7);
  for (const date of ['2026-10-04', '2026-10-10']) {
    await expect(chartDay(date)).toHaveAccessibleName(/Potentially fertile$/);
  }
  for (const date of ['2026-10-03', '2026-10-11']) {
    await expect(chartDay(date)).toHaveAccessibleName(/Fertility unknown$/);
  }
  await chartDay('2026-10-10').click();
  await expect(editor(page).getByText(/Potentially fertile\./)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chartDay('2026-10-10')).toBeFocused();
  const spaceBelowTimeline = await chart.locator('.cycle-scroll').evaluate((scroll) =>
    scroll.getBoundingClientRect().top + scroll.clientHeight -
      scroll.querySelector('.cycle-column-marks').getBoundingClientRect().bottom);
  expect(spaceBelowTimeline).toBeGreaterThanOrEqual(16);
  await chart.getByRole('button', { name: 'Previous cycle' }).click();
  await expect(chart.getByText('Day 14, evening')).toBeVisible();
  await expect(chart.getByText('Phase cannot highlight potentially fertile days without an opening date.')).toBeVisible();
  await expect(chart.getByText(/opening check needs a confirmed rise/i)).toBeVisible();
  await expect(highlights).toHaveCount(0);
  await chart.getByRole('button', { name: 'Next cycle' }).click();
  await expect(highlights).toHaveCount(7);
});

test('ovulation marks survive clearing bleeding and can be removed without leaving a blank record', async ({ page }) => {
  await start(page);
  const date = '2026-11-02';
  await edit(page, date, 'medium');
  await day(page, date).click();
  const mark = page.getByLabel('Mark ovulation on this day');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await mark.check();
  await save.click();
  await expect(editor(page)).not.toBeVisible();
  await day(page, date).click();
  await page.getByRole('button', { name: 'Clear bleeding observation' }).click();
  await expect(day(page, date)).toHaveAccessibleName(/Not recorded, ovulation you marked/);
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Local records ready.');
  await expect(day(page, date)).toHaveAccessibleName(/ovulation you marked/);
  await day(page, date).click();
  await expect(mark).toBeChecked();
  await mark.uncheck();
  await save.click();
  await expect(editor(page)).not.toBeVisible();
  expect(await storedRecords(page)).toEqual([]);
});

for (const path of ['/', '/phase/']) {
  test(`diary persists observations and marker corrections under ${path}`, async ({ page }) => {
    await start(page, path);
    await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Not recorded/);
    await expect(day(page, '2026-11-09')).toBeDisabled();
    await expect(day(page, '2026-11-09')).toHaveAccessibleName(/future date, view-only/);
    await edit(page, '2026-11-02', 'light');
    await edit(page, '2026-11-03', 'spotting');
    await edit(page, '2026-11-04', 'medium', true);
    await expect(day(page, '2026-11-01')).toHaveAccessibleName(/Not recorded/);
    await expect(day(page, '2026-11-05')).toHaveAccessibleName(/Not recorded/);
    await page.reload();
    await expect(page.getByRole('status')).toHaveText('Local records ready.');
    await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Light/);
    await expect(day(page, '2026-11-03')).toHaveAccessibleName(/Spotting/);
    await expect(day(page, '2026-11-04')).toHaveAccessibleName(/Medium, period start/);
    await expect(page.getByRole('button', { name: 'Undo last edit' })).not.toBeVisible();
    await page.getByRole('button', { name: 'History', exact: true }).click();
    const historyDate = page.locator('#history button');
    await expect(historyDate).toHaveCount(1);
    await historyDate.click();
    await page.getByRole('radio', { name: 'Light', exact: true }).check();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor(page)).not.toBeVisible();
    await expect(page.locator('#history button')).toHaveText(/Light/);
    await expect(page.locator('#history button')).toBeFocused();
    expect(await storedRecords(page)).toEqual([
      { date: '2026-11-02', bleeding: 'light', periodStart: false },
      { date: '2026-11-03', bleeding: 'spotting', periodStart: false },
      { date: '2026-11-04', bleeding: 'light', periodStart: true }
    ]);
  });
}

test('start conflicts require explicit resolution and Undo restores both fields', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'heavy', true);
  await day(page, '2026-11-02').click();
  await page.getByRole('radio', { name: 'Spotting', exact: true }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove period start and save' })).toBeFocused();
  expect(await storedRecords(page)).toEqual([
    { date: '2026-11-02', bleeding: 'heavy', periodStart: true }
  ]);
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('radio', { name: 'Spotting', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Remove period start and save' }).click();
  await expect(editor(page)).not.toBeVisible();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Spotting$/);
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(page.getByRole('status')).toHaveText(/Undid/);
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Heavy, period start/);
  await page.reload();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Heavy, period start/);
});

test('clearing a start asks explicitly and Undo restores the record', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'light', true);
  await day(page, '2026-11-02').click();
  await page.getByRole('button', { name: 'Clear bleeding observation' }).click();
  await expect(page.getByRole('button', { name: 'Remove observation and period start' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor(page)).not.toBeVisible();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Light, period start/);
  await day(page, '2026-11-02').click();
  await page.getByRole('button', { name: 'Clear bleeding observation' }).click();
  await page.getByRole('button', { name: 'Remove observation and period start' }).click();
  await expect(editor(page)).not.toBeVisible();
  expect(await storedRecords(page)).toEqual([]);
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Not recorded/);
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Light, period start/);
});

test('ordinary clear persists unknown, and Undo of creation removes only that day', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'light');
  await edit(page, '2026-11-03', 'heavy');
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(day(page, '2026-11-03')).toHaveAccessibleName(/Not recorded/);
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Light/);
  await expect(page.getByRole('button', { name: 'Undo last edit' })).not.toBeVisible();
  await day(page, '2026-11-02').click();
  await page.getByRole('button', { name: 'Clear bleeding observation' }).click();
  await expect(editor(page)).not.toBeVisible();
  await page.reload();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Not recorded/);
  expect(await storedRecords(page)).toEqual([]);
});

test('a standalone note persists, stays private on the calendar, and can be removed and undone', async ({ page }) => {
  await start(page);
  const date = day(page, '2026-11-02');
  const note = page.getByRole('textbox', { name: 'Note', exact: true });
  const text = 'Synthetic note\n<example> second line';
  await date.click();
  await expect(note).toBeHidden();
  await page.getByRole('button', { name: 'Add a note' }).press('Enter');
  await expect(note).toBeFocused();
  await note.fill(text);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(editor(page)).not.toBeVisible();
  await expect(date).toBeFocused();
  await page.reload();
  await expect(date).toHaveAccessibleName(/Not recorded, has a note$/);
  await expect(date).not.toContainText('Synthetic note');
  await date.click();
  await expect(note).toHaveValue(text);
  await note.fill('Unsaved draft');
  await page.keyboard.press('Escape');
  await date.click();
  await expect(note).toHaveValue(text);
  await note.fill(' \n ');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(date).not.toHaveAccessibleName(/has a note/);
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await date.click();
  await expect(note).toHaveValue(text);
});

test('clearing bleeding preserves a note when a period start is removed', async ({ page }) => {
  await start(page);
  const date = day(page, '2026-11-02');
  await date.click();
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  await page.getByLabel('Period started this day').check();
  await page.getByRole('button', { name: 'Add a note' }).click();
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('Synthetic note');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(date).toHaveAccessibleName(/Light, period start, has a note/);
  await date.click();
  await page.getByRole('button', { name: 'Clear bleeding observation' }).click();
  await page.getByRole('button', { name: 'Remove observation and period start' }).click();
  await expect(date).toHaveAccessibleName(/Not recorded, has a note/);
  expect(await storedRecords(page)).toEqual([
    { date: '2026-11-02', bleeding: null, periodStart: false, note: 'Synthetic note' }
  ]);
});

test('Undo survives elapsed time, navigation, cancelled and unchanged edits', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'medium');
  await day(page, '2026-11-03').click();
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor(page)).not.toBeVisible();
  await edit(page, '2026-11-02', 'medium');
  await expect(page.getByRole('status')).toHaveText('No changes to save.');
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  await page.clock.fastForward(3600000);
  await expect(page.getByRole('button', { name: 'Undo last edit' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Not recorded/);
});

test('save confirmations dismiss independently while contextual header Undo remains available', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'medium', true);
  const headerUndo = page.getByRole('button', { name: 'Undo last edit', exact: true });
  await expect(page.locator('#save-notice')).toBeVisible();
  await expect(headerUndo).toHaveAccessibleDescription('Recorded medium flow for 2 Nov 2026. Period start recorded.');
  const viewport = page.viewportSize();
  for (const width of [320, 393, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const control of [headerUndo, page.locator('#undo-notice'), page.locator('#dismiss-save')]) {
      const box = await control.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
  await page.setViewportSize(viewport);
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(page.locator('#save-notice')).toBeHidden();
  await expect(headerUndo).toBeFocused();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Medium, period start/);
  await page.clock.fastForward(3600000);
  await headerUndo.click();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Not recorded/);
  await expect(headerUndo).toBeHidden();
  await expect(page.getByRole('button', { name: 'Calendar', exact: true })).toBeFocused();

  await edit(page, '2026-11-03', 'spotting');
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('#save-notice')).toBeHidden();
  await expect(headerUndo).toHaveAccessibleDescription('Recorded spotting for 3 Nov 2026.');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(headerUndo).toBeVisible();
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  await expect(page.locator('#save-notice')).toBeHidden();
  await edit(page, '2026-11-04', 'light');
  await expect(page.locator('#save-notice')).toBeVisible();
  await expect(headerUndo).toHaveAccessibleDescription('Recorded light flow for 4 Nov 2026.');
  await page.getByRole('button', { name: 'Undo this edit', exact: true }).click();
  await expect(page.locator('#save-notice')).toBeHidden();
  await expect(headerUndo).toBeHidden();
  await expect(page.getByRole('button', { name: 'Calendar', exact: true })).toBeFocused();
  await expect(day(page, '2026-11-04')).toHaveAccessibleName(/Not recorded/);
  await expect(day(page, '2026-11-03')).toHaveAccessibleName(/Spotting/);
});

test('aborted saves preserve committed data, the draft, and the previous Undo', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'medium', true);
  await day(page, '2026-11-02').click();
  await page.getByRole('radio', { name: 'Heavy', exact: true }).check();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const result = put.apply(this, args);
      if (this.name === 'days') this.transaction.abort();
      return result;
    };
  });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#editor-error')).toHaveText(/not saved/);
  await expect(editor(page)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Heavy', exact: true })).toBeChecked();
  await expect(page.getByLabel('Period started this day')).toBeChecked();
  expect(await storedRecords(page)).toEqual([
    { date: '2026-11-02', bleeding: 'medium', periodStart: true }
  ]);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor(page)).not.toBeVisible();
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Not recorded/);
});

test('quota failure is visible and a failed Undo does not report success', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'light');
  await edit(page, '2026-11-02', 'heavy');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.restorePut = () => { IDBObjectStore.prototype.put = put; };
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'days') throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(page.getByRole('status')).toHaveText(/storage is full.*not saved/);
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Heavy/);
  await expect(page.getByRole('button', { name: 'Undo last edit' })).toBeVisible();
  await page.evaluate(() => window.restorePut());
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Light/);
});

test('stale edits and Undo do not overwrite another tab-like change', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'light');
  await day(page, '2026-11-02').click();
  await page.evaluate(async () => {
    const { openStorage } = await import(new URL('src/storage.js', location.href));
    const store = await openStorage();
    await store.replaceDay('2026-11-02',
      { date: '2026-11-02', bleeding: 'medium', periodStart: true },
      await store.read('2026-11-02'));
    store.db.close();
  });
  await page.getByRole('radio', { name: 'Heavy', exact: true }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#editor-error')).toHaveText(/changed elsewhere/);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor(page)).not.toBeVisible();
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(page.getByRole('status')).toHaveText(/changed elsewhere/);
  await day(page, '2026-11-02').click();
  await expect(page.getByRole('radio', { name: 'Medium', exact: true })).toBeChecked();
  await expect(page.getByLabel('Period started this day')).toBeChecked();
});

test('unavailable storage fails visibly without offering successful edits', async ({ page }) => {
  await page.clock.install({ time: FIXED_TIME });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined });
  });
  await page.goto('/');
  await expect(page.locator('#storage-error')).toHaveText(/unavailable.*Editing is unavailable/);
  await day(page, '2026-11-02').click();
  await expect(editor(page)).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo last edit' })).not.toBeVisible();
});

test('opening blocked storage reports the problem', async ({ page }) => {
  await start(page);
  await edit(page, '2026-11-02', 'medium');
  await page.addInitScript(() => {
    indexedDB.open = () => {
      const request = {};
      setTimeout(() => request.onblocked(), 0);
      return request;
    };
  });
  await page.reload();
  await expect(page.locator('#storage-error')).toHaveText(/Another tab.*reload/);
  await expect(editor(page)).not.toBeVisible();
});

test('today uses the local calendar date rather than the UTC date', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-08T22:30:00Z') });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Local records ready.');
  await expect(day(page, '2026-11-09')).toHaveAttribute('aria-current', 'date');
  await expect(day(page, '2026-11-09')).toBeEnabled();
  await expect(day(page, '2026-11-10')).toBeDisabled();
});

test('historical month navigation is Monday-first and Today returns to local today', async ({ page }) => {
  await start(page);
  await expect(page.locator('#calendar > span')).toHaveCount(6);
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.locator('#month-heading')).toHaveText('October 2026');
  await edit(page, '2026-10-01', 'medium', true);
  await page.reload();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(day(page, '2026-10-01')).toHaveAccessibleName(/Medium, period start/);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(day(page, '2026-11-08')).toBeFocused();
});

test('day editor works by keyboard, contains focus, and returns it on Escape and save', async ({ page }) => {
  await start(page);
  await day(page, '2026-11-02').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: 'Spotting', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Save', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#editor-error')).toHaveText(/Record an observation/);
  await expect(page.getByRole('radio', { name: 'Spotting', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor(page)).not.toBeVisible();
  await expect(day(page, '2026-11-02')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Period started this day')).toBeFocused();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Save', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Save', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(editor(page)).not.toBeVisible();
  await expect(day(page, '2026-11-02')).toBeFocused();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Medium, period start/);
});

test('runtime requests contain only static assets, no health data or external resources', async ({ page, baseURL }) => {
  const requests = [];
  const violations = [];
  const errors = [];
  page.on('request', (request) => requests.push({ url: request.url(), body: request.postData() }));
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.cspViolations.push(event.violatedDirective);
    });
  });
  await start(page, '/phase/');
  await edit(page, '2026-11-02', 'heavy', true);
  await day(page, '2026-11-02').click();
  await page.getByRole('radio', { name: 'Spotting', exact: true }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Remove period start and save' }).click();
  await expect(editor(page)).not.toBeVisible();
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('#open-span button').click();
  await page.locator('#review-answer input[value="missing"]').check();
  await page.getByRole('button', { name: 'Save review', exact: true }).click();
  await expect(page.locator('#review-editor')).not.toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.locator('#export-json').click();
  await download;
  const backup = await page.evaluate(async () => {
    const { openStorage } = await import(new URL('src/storage.js', location.href));
    const storage = await openStorage();
    try {
      return JSON.stringify({ format: 'phase-backup', version: 1, ...await storage.readState() });
    } finally {
      storage.db.close();
    }
  });
  await page.locator('#import-file').setInputFiles({
    name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(backup)
  });
  await page.locator('#preview-import').click();
  await page.locator('#data-approval').check();
  await page.locator('#confirm-data').click();
  await expect(page.locator('#status')).toHaveText(/Backup restored/);
  await page.locator('#delete-data').click();
  await page.locator('#data-approval').check();
  await page.locator('#confirm-data').click();
  await expect(page.locator('#status')).toHaveText(/All saved Phase data deleted/);
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Local records ready.');
  violations.push(...await page.evaluate(() => window.cspViolations));
  expect(errors).toEqual([]);
  expect(violations).toEqual([]);
  for (const request of requests) {
    const url = new URL(request.url);
    expect(url.origin).toBe(new URL(baseURL).origin);
    expect(url.pathname).toMatch(/^\/phase\/(?:index\.html|styles\.css|sw\.js|manifest\.webmanifest|icon\.svg|src\/(?:app|offline|dates|records|storage|history|predictions|backup|cycle-chart|sensiplan|sensiplan-mucus)\.js)?$/);
    expect(url.search).toBe('');
    expect(url.hash).toBe('');
    expect(request.body).toBeNull();
  }
  expect(page.url()).toBe(`${baseURL}/phase/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    return Promise.all(names.map(async (name) => ({
      name, urls: (await (await caches.open(name)).keys()).map((request) => request.url)
    })));
  });
  expect(cached).toHaveLength(1);
  for (const { name, urls } of cached) {
    expect(name).toContain('/phase/:');
    expect(urls).toHaveLength(16);
    for (const url of urls) {
      expect(url).toMatch(/\/phase\/(?:index\.html|styles\.css|manifest\.webmanifest|icon\.svg|src\/(?:app|offline|dates|records|storage|history|predictions|backup|cycle-chart|sensiplan|sensiplan-mucus)\.js)?$/);
    }
  }
});

test('mobile/touch controls fit the viewport and editor supports a touch workflow', async ({ page }) => {
  await start(page);
  for (const width of [320, 360, 393, 430]) {
    await page.setViewportSize({ width, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const locator of [day(page, '2026-11-02'), page.getByRole('button', { name: 'Calendar', exact: true })]) {
      const box = await locator.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  if (test.info().project.name === 'mobile-chromium') await day(page, '2026-11-02').tap();
  else await day(page, '2026-11-02').click();
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  if (test.info().project.name === 'mobile-chromium') {
    await page.getByRole('button', { name: 'Save', exact: true }).tap();
  } else await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor(page)).not.toBeVisible();
  await expect(day(page, '2026-11-02')).toHaveAccessibleName(/Light$/);
});

test('Log today returns from an older month and keeps a new day blank until saved', async ({ page }) => {
  await start(page);
  await expect(page.getByRole('button', { name: 'Select days', exact: true })).toHaveCount(0);
  await page.getByText('Calendar guide', { exact: true }).click();
  await expect(page.locator('.legend')).not.toContainText('No bleeding');
  await page.getByRole('button', { name: 'Previous month' }).click();
  await page.getByRole('button', { name: 'Log today', exact: true }).click();
  await expect(page.locator('#month-heading')).toHaveText('November 2026');
  await expect(page.locator('#editor-heading')).toHaveText('8 Nov 2026');
  await expect(page.locator('#bleeding input:checked')).toHaveCount(0);
  await expect(page.locator('#bleeding label')).toHaveText(['Spotting', 'Light', 'Medium', 'Heavy']);
  await expect(page.locator('#clear-day')).toBeHidden();
  for (const option of await page.locator('.flow-option').all()) {
    const box = await option.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await storedRecords(page)).toEqual([]);
  await expect(day(page, '2026-11-08')).toBeFocused();
  await page.getByRole('button', { name: 'Log today', exact: true }).click();
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(day(page, '2026-11-08')).toHaveAccessibleName(/Light$/);
  await expect(day(page, '2026-11-07')).toHaveAccessibleName(/Not recorded/);
  await expect(day(page, '2026-11-08').locator('.day-value svg')).toHaveCount(1);
  await expect(day(page, '2026-11-07').locator('.day-value svg')).toHaveCount(0);
  await page.locator('#undo').click();
  await expect(day(page, '2026-11-08')).toHaveAccessibleName(/Not recorded/);
});

# Using Phase

[Open Phase](https://jon32446.github.io/phase/) · [Back to the README](../README.md)

## Record and correct your history

Choose **Log today** or tap a past calendar date. Record spotting or light, medium, or heavy bleeding, and mark period starts separately. You can correct old entries at any time.

If a day has no bleeding symbol, bleeding was not logged. You do not need to log every day for your period-start history to be useful.

To clear a day’s bleeding entry, open the date and choose **Clear bleeding observation**. If that removes a period start, Phase asks you to confirm.

### Write and read notes

Open a day and choose **Add a note**. Write what you want to remember and choose **Save**. You can leave the bleeding choices blank when you only want to write a note.

A note icon marks the date in the calendar. Open that date to read or edit its note. To remove the note, erase its text and save. Clearing a bleeding observation keeps the saved note. Notes do not affect cycle estimates.

### Mark ovulation

Open a day and choose **Mark ovulation on this day**, then save. You can mark ovulation without logging bleeding or a note. A solid circle identifies your mark. Open the day and uncheck the box to remove it. Clearing bleeding keeps your mark.

### Undo an edit

The save confirmation offers **Undo**. If you dismiss the confirmation or change tabs, **Undo last edit** remains in the header.

Undo covers the last changed day or history-review answer. It remains available until your next successful changed edit or a reload. Unchanged saves, cancelled edits, failed saves, navigation, and elapsed time do not replace it. Successful backup restores and complete deletion clear Undo.

## Understand your history

History shows your recorded starts, the intervals between them, descriptive length ranges, and your saved answers about gaps.

Check-ins ask whether all period starts are recorded for a particular span. You can say that the history is complete, that a start is missing but you have forgotten the date, or that you are unsure. These answers do not change your daily observations or invent missing dates.

Correcting a period start can make an earlier answer need review. Use **Check this history** or **Change answer**, choose what you remember, and approve replacing the earlier answer. If you remember the actual date, choose **Remember a missing start date?** to record it.

Answers cover fixed dates and do not extend automatically. Re-reviewing overlapping answers replaces their whole covered span with your approval. Adding a remembered start does not by itself resolve an existing missing-start report. An unsure answer preserves that warning until you explicitly resolve or remove it.

### How summaries and estimates use history

The usable-interval summary includes confirmed complete intervals and provisional intervals without reported missing starts or unresolved reviews. Their counts are shown separately. Missing and unresolved intervals are excluded. Confirmed complete long intervals keep their actual lengths.

The Calendar can show a next-period range when at least three eligible intervals exist among the latest six recorded intervals. It takes the shortest and longest eligible lengths and adds two days of padding on each side. The earliest estimated date is at least one day after the latest start. The display includes the sample count and any provisional-history caveat. **About this estimate** explains the method in the app.

Below the range, **Best estimate** gives you one date to plan around. The calendar shows it with an outlined flag while the range is still current. A filled flag marks a period start you recorded. Phase adds the median (middle length) of the same intervals to your latest start. If there are two middle lengths, it averages them and rounds to the nearest day, rounding half days up. Your period may start on another day.

Relevant unresolved history withholds both estimates, even when an affected interval is short. Known-missing completed intervals are excluded. Once the range has passed, Phase labels it as your last estimate and keeps both dates as originally calculated.

A long interval does not automatically mean a period start is missing. Gap checks compare with your personal median only when at least three other usable intervals exist. Otherwise they explain that history is limited without applying a population-based duration cutoff. Dismissing a check-in does not confirm the history or unlock an estimate. Dismissed and unsure spans are not prompted again unless their recorded starts change. After you confirm history since the latest start, automatic check-ins wait at least seven days before asking again.

The estimated range is an engineering heuristic, not a calibrated confidence interval. Timing can vary. Phase cannot diagnose health conditions. Do not rely on its estimates for contraception.

### How ovulation estimates work

In Settings, turn on **Show estimated ovulation and fertile days** to see outlined ovulation markers and a six-day highlight. For the current cycle, Phase counts back 14 calendar days from the best estimate for your next start. For a completed cycle with usable history, it counts back from your next recorded start.

The **Estimated fertile window** covers the five days before ovulation and the ovulation day itself. If you mark ovulation, Phase uses each marked date in place of that cycle's estimate. The highlight can cross a period start or appear without period history. Overlapping highlights join together. Your marks do not change future forecasts.

Ovulation timing can vary even in regular cycles. Days outside the estimated window can still be fertile. Do not use these estimates for contraception. See the [research behind the count-back rule and its limits](technical-reference.md#evidence-behind-ovulation-estimates).

## Cycle chart

Open **Mucus and temperature** in the day editor to record what you felt and saw, plus one basal temperature reading. You can leave fields blank or save them on a day with no bleeding. Temperature starts in Celsius for a new entry. You can switch to Fahrenheit and optionally record the time. If the reading was disturbed, flag it and choose whether to include it in the check. Use **Clear temperature reading** to remove the reading and its details, then save.

Open **Cycle chart** to see temperature, mucus, and bleeding aligned by cycle day. Mark a period start to anchor the chart. Use the arrow buttons to browse cycles, and tap a day number to open the same daily editor. On narrower screens, scroll the timeline sideways. Missing temperatures break the line. A cross marks an excluded reading and an open circle marks a disturbance that still needs a decision. The scale uses Celsius and the day editor preserves the original unit.

The closing check uses the selected chart. The opening check needs usable prior temperature charts and can show the first recorded mucus sign even when it cannot supply a date. When both checks establish dates, the **Fertility** row marks the opening day through the closing day as **Potentially fertile**. This span can be wider than the Calendar estimate because its boundaries come from the chart checks. Tap a day to see its fertility status in the editor. Days outside the highlight or in a cycle without both dates show **Fertility unknown**. For the current cycle, the summary tells you if an opening date is known but the potentially fertile span may still be open.

These [standard-cycle checks](sensiplan/README.md) are separate from Calendar forecasts. They do not estimate an ovulation date or assess postpartum, breastfeeding, or post-hormonal cycles. Do not rely on the chart for contraception.

## Back up or move your diary

In Settings, **Save a backup** downloads `phase-backup.json`. It includes notes, observations, period starts, ovulation marks, history-review answers, and check-in dismissals. The estimate display preference stays in this browser. Everything is read locally without uploading your diary.

Keep this unencrypted file somewhere secure. Browser storage can be lost, including when you clear site data. Installation and offline caching do not provide a backup.

### Restore a backup

Choose a JSON backup with **Preview restore**. Phase validates the file and shows counts for your existing diary and the incoming data before asking for confirmation.

**Restoring replaces your entire diary. It does not merge entries and cannot be undone.** Save a backup of your current diary first if you want to keep it. An empty backup intentionally replaces the diary with no records.

Phase can restore older backups. It leaves bleeding unlogged on days with the retired **No bleeding** value and keeps any notes or ovulation marks on those dates. Check the note count in the preview: if the incoming backup has no notes, restoring it removes any notes currently in the diary.

Invalid backups and failed writes leave existing data intact. If your stored diary changes while a preview is open, open a fresh preview before confirming.

To move between devices, browsers, or hosting addresses, save a backup in the old location and restore it in the new one. There is no automatic sync.

### Export a spreadsheet

Open **Need a spreadsheet instead?** in Settings and choose **Export observations CSV**. The resulting `phase-observations.csv` includes bleeding observations and period-start markers. It leaves out mucus, temperature, notes, ovulation marks, days without a bleeding observation, history reviews, and check-in dismissals.

CSV is for working with observations in other tools. Use JSON for a complete backup that Phase can restore. Both formats are unencrypted.

## Delete saved data

**Delete all data** requires explicit confirmation and cannot be undone. It clears the saved diary and session Undo. It does not remove downloaded exports, records on other devices or browsers, or unrelated apps' data.

Restore and deletion ask other open Phase tabs to reload and discard old drafts and Undo. If your browser cannot notify those tabs, close them to clear their old displays. Their old Undo cannot restore removed records.

Deletion also works offline once the app is loaded. Cached application files remain available and contain no health records.

## Offline use and updates

Visit Phase online first and check **Settings > Here, even offline** for confirmation that setup succeeded. After that, the same address can load offline. Installation is optional and its availability varies by browser.

Phase checks for updates when you open it or return to it. Once an update has downloaded, **A fresh version is ready** offers **Restart to update**. Finish or cancel any editing, restore/deletion preview, or save first.

Restart preserves saved records but clears memory-only Undo. Minimizing the app does not apply an update or discard a draft. Other open windows are not automatically restarted. If you close all Phase windows, a downloaded update can activate before the next visit.

A failed update leaves the current offline version available. Clearing site data or browser storage eviction can remove both your diary and the offline files.

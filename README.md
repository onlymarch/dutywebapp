# <img src="assets/favicon.svg" width="40" height="40" alt="" align="absmiddle"> Duty Roster Generator (Duty Fairness Index)

**English** · [한국어](README.ko.md)

A free, single-file web app that builds a month of on-call duty rosters for doctors in seconds and scores each plan with a **Duty Fairness Index (DFI)**.

**Try it now:** https://duty.onlymarch.net/

[![20-second intro: from a messy hand-made roster to a fair plan in seconds](assets/promo-preview.gif)](https://onlymarch.net/app/duty/assets/promo-20s.mp4)

▶ [Watch the 20-second intro in full HD with sound (MP4, 1080p)](https://onlymarch.net/app/duty/assets/promo-20s.mp4) · [Vertical version for Shorts/Reels (1080×1920)](https://onlymarch.net/app/duty/assets/promo-shorts-20s.mp4)

- No install, no sign-up, no server — **your roster never leaves your browser**
- Preferred / available / unavailable dates and weekdays, rest days after duty, monthly limits, weights
- Junior staff are automatically paired with a Regular-level backup
- Interface in English and 한국어 (Japanese, Chinese, French and Spanish are on hold)

![Monthly duty calendar with Duty Fairness Index](assets/screenshot-en.png)

Current version: **v1.45.1** (2026-12-26)

> This is a scheduling aid. Please have the person responsible check the final roster before publishing it.

## How to use

🎬 **Short video guide** (~30 s) (with narration and soft background music; in the app, open it with the **?** button at the top or **▶ Watch the video guide** at the bottom — first-time visitors also see a short welcome bar with the video and sample data, which never returns once closed): [English](https://onlymarch.net/app/duty/assets/guide-en-30s.mp4) · [한국어](https://onlymarch.net/app/duty/assets/guide-ko-30s.mp4)

The screen has three tabs: **① Month & rules**, **② Staff** and **③ Schedule**. The **[▶ Generate schedule]** button is fixed at the bottom of the screen and works from any tab; generating takes you to the Schedule tab, where **[🖨 Print]** and **[📱 Share via QR]** appear next to it. **[Show everything on one page]** at the right of the tab bar brings back the old single long page (the choice is saved in the browser; hidden on phone widths).

In **② Staff** the default view is a **list**: one line per person (name, level, summary of conditions). Tap a person to open the **staff sheet**, where you edit the name and level, pick preferred / available / unavailable dates on a calendar and weekdays below it (weight and monthly max are under *Advanced*). Choose **[Table (quick entry)]** for the classic table described in step 2. On the result calendar, turn on **[↔ Swap]** and tap two days to swap their assignments. In team mode, members who are not chiefs see only the team card, and once the schedule is published it shows **their own call days** directly.

1. **Settings (① Month & rules)** — Pick the target month. Choose the built-in holidays (Korea, United States or none) or type your public holidays and click them on the mini calendar. Use the sliders to set rest days after a duty (0–5) and the target DFI (50–100, in steps of 5). The number of attempts is automatic (see *Attempts* below). Under **Staff per day & levels** (collapsed by default, showing a one-line summary such as "Every day: 1 (all levels)"; expand it to change), choose for each weekday (Mon–Sun) and for public holidays how many people are on duty (1–3) and which levels can fill each slot, and name the slots (e.g. Senior / Junior). Example: weekdays = 1 from Lv1–2 + 1 from Lv3–4, weekends = 1 from any level. The default (1 per day, all levels) works exactly as before.
2. **Staff roster** — Enter name, level, weight, monthly max, preferred dates, preferred weekdays, available dates, unavailable dates and unavailable weekdays. Write dates like `3, 15, 20~22`; ranges accept both `~` and `-`. `-5` means days 1–5 and `25-` means the 25th to the end of the month. If a range ends past the last day (e.g. `15-31` in February), it is cut at the month end. You can also pick dates on a calendar with the 📅 button.
3. **Generate** — A pre-check flags conflicting input before you start. When it finishes, you see how many attempts were made, how long it took, when the best score last improved, and a chart of the best DFI over attempts.
4. **Results** — Compare the top 3 plans by DFI and choose one. Click a name (or a row in the stats table) to highlight that person's days; **drag a name onto another day** to swap the two days (that person's other duty days light up while you drag) (on phones: press and hold, then drag), or use ✎ to pick someone manually. The DFI is recalculated and you can undo. If a change breaks the original rules, that day gets a red outline — hover to see why, and click **Ignore** to clear the mark. Your changes apply only to a working copy: the three plan cards always keep the generated rosters, and clicking a card (including the selected one) brings back that plan as it was generated — with undo if you change your mind.
5. **Print & save** — One-page A4 or Letter print (statistics table by default; DFI summary, highlighted person, an approval box and a QR code can be switched on), a printable HTML file, CSV, or JSON backup. **📅 Calendar file (.ics)** downloads the whole roster or one person's days (optionally with backup duties) as all-day events titled `[Call] Name` / `[Backup] Name` (Korean: `[당직] 이름`). In Google Calendar on a computer, open ⚙ → Settings → **Import & export**, choose the file and pick the calendar to add it to (a separate calendar just for duties makes re-importing easy; the Google Calendar phone app cannot import files). Apple Calendar and Outlook can open the file too. **📱 Share by QR** shows a QR code and link: scanning it with a phone opens a view-only copy of the roster (tap a name to see that person's days; it can be printed and does not touch the viewer's own data).

## Languages

Pick a language from the dropdown at the top of the page: **English · 한국어**. Japanese, Chinese (Simplified), French and Spanish are on hold since v1.34.0; their dictionaries are kept in `i18n-held/`.

- The whole interface switches instantly, including tooltips, dialogs, the print sheet and CSV.
- On first visit the app follows your browser's language (English if it is not Korean). After that, your choice is remembered in this browser.
- Each language also has its own link, e.g. [`?lang=en`](https://duty.onlymarch.net/?lang=en) or [`?lang=ko`](https://duty.onlymarch.net/?lang=ko); the address follows the language you pick, so a shared link opens in the same language.
- Names and other text you type are never translated. Built-in holidays are chosen separately from the language: Korea (default in Korean), United States (default for US browsers) or none (the holiday field starts empty each month).

## For US programs (ACGME)

- **US federal holidays** — Choose *Built-in holidays: United States* (the default for US browsers). The 11 federal holidays are filled in for any year; a holiday on a Saturday is also marked on the Friday before, and one on a Sunday on the Monday after (OPM rule). Click a date to remove any your hospital does not observe.
- **Letter paper** — The print paper size can be A4 or Letter (8.5×11 in); Letter is the default in the US, Canada and other Letter countries, and the choice is remembered.
- **ACGME duty-hour check** — Turn it on under *US resident duty-hour rules (ACGME)* (on by default for US browsers). Levels 2–4 are treated as residents/fellows and checked; Level 1 is treated as attending and not checked. You set the call type (in-house or at-home), hours per in-house call including handoff, regular weekday hours and, for at-home call, the expected hours in the hospital.
  - While generating (in-house call): at most **9 calls in any 28 days** (every third night, 4-week average) and **no call the day after a call** (14 hours off after 24-hour call), including backup calls.
  - Every plan is then checked for **80 hours per week** and **1 day off in 7** (both averaged over every 28-day window in the month), and plans with fewer possible violations are ranked first. A results card lists each resident's worst week, fewest days off and most calls, with problems in red; it is recalculated after manual swaps, and the printout carries a one-line summary.
  - The pre-check flags a call length over 24 + 4 hours and warns when there are not enough residents to staff every call within the every-third-night limit.
  - Optional **New York 405** mode: one full day off in every Sunday–Saturday week (not averaged) and at most 24 + 3 hours.
  - Hours are an estimate from your settings (call day = call hours, post-call day = off duty but not a day off, other weekdays = regular hours, weekends and holidays off). The previous month, moonlighting and actual sign-out times are not included — confirm with your program's duty-hour logs. Rules as published in the ACGME Common Program Requirements, Section VI.F.
- **US wording** — The English interface says *call schedule*, *primary call*, *backup call* and *post-call rest days*.

## Assignment rules

| Item | Description |
|---|---|
| Priority | Preferred dates (0) → preferred weekdays (1) → available dates (2) → any other day (3) |
| Not assigned | Unavailable dates, unavailable weekdays, or when the monthly max is reached |
| Rest days after duty | No duty for *n* days after a duty, set separately for weekday and holiday duties. With 1, someone on duty on the 3rd is available again from the 5th. |
| Staff per day | 1–3 slots per day, set per weekday and for public holidays; each slot accepts the levels you tick. One person never fills two slots on the same day. Rest days, monthly max and preferences apply across all slots. |
| Weight | Share of the workload (default 1.0). Expected duties = for each filled slot, its share split by weight among the people whose level fits that slot (with 1 person/day and all levels: assigned days × own weight ÷ sum of weights). |
| Preferred-date quota | If someone's remaining limit is no more than their remaining preferred dates, they are held back on other days. |
| Level | 1 Expert (rest days don't apply) · 2 Senior · 3 Regular (can be the backup) · 4 Junior + backup (needs a level-3 backup on the same day, added on top of the slots) |

Within the same priority, the person with the fewest duties so far in that category (holiday / Thu–Fri / Mon–Wed) and on that weekday goes first. Ties are broken at random, so every attempt gives a different plan.

## Attempts

You don't set the number of attempts; it depends on the target DFI.

- At least **500** attempts are made. After that, the run stops once **5 different plans** reach the target DFI. A low target finishes near 500 attempts.
- Otherwise it keeps going up to **50,000** attempts. The higher the target, the longer the search. On a typical desktop browser 50,000 attempts take about 1 second (about 50,000 per second).
- If the browser is slow, the run stops after **5 seconds** with the best plans found so far (this takes precedence over the 500 minimum). On slower phones this time limit may end the run before 50,000 attempts.
- When the run ends, the summary shows how many attempts were made and why it stopped (target reached / maximum reached / time limit).

## Duty Fairness Index (DFI)

Scored out of 100. If some days are left unassigned, the total is multiplied by the coverage rate.

| Metric | Points | Calculation |
|---|---|---|
| M1 Workload accuracy | 25 | RMSE between expected and actual duties. 25 − RMSE × 8 |
| M2 Holiday fairness | 25 | SD of holiday duties per person, plus consecutive weekends (calls on one weekend and the next). 25 − SD × 12 − (consecutive weekends ÷ people) × 3 |
| M3 Preference fulfillment | 20 | Preferred dates 8 + preferred weekdays 4 + available dates 4 + avoiding unavailable dates 4. The first three use half the average and half the lowest per-person rate |
| M4 Spacing regularity | 15 | Mean SD of gaps between duties (people with 3+ duties), plus short gaps (2 days or less between calls, call-rest-call). 15 − SD × 3 − (short gaps ÷ people) × 2 |
| M5 Weekday variety | 15 | Mean SD of each person's weekday distribution. 15 − SD × 5 |

v1.35.0 added consecutive weekends, short gaps and per-person preference fulfillment. Averages alone hide one person who keeps losing out, and back-to-back weekends and call-rest-call are tiring patterns (Gilad 2026, doi:10.2196/88340 · Gross 2019, doi:10.1007/s10729-018-9452-8). The same roster may score a few points lower than in earlier versions. The engine now also leans slightly away from these two patterns.

**Fairness across months (v1.36.0)**: planning one month at a time can leave the same person a little worse off every month (Gross 2019). Once a roster is final, press **[📒 Save this month to record]** in step 5 to record each person's calls, holiday calls and preferred dates honored in the profile. When you build a later month, people who were under their fair share over the previous 6 months get more calls (up to 2, holidays up to 1), people who were over get fewer, and people who missed many preferred dates win ties when preferred dates clash. The same adjustment goes into the M1/M2 targets and the *Expected* column. Turn it on or off with **[Use previous months' record]**; **[View record]** shows each person's running difference and lets you delete a month. People are matched by name; delete a month in which someone worked less on purpose (e.g. leave). The record stays in your browser and is included in the JSON backup.

Grades: S ≥ 90, A ≥ 80, B ≥ 70, C < 70. Hover (or tap) the ⓘ marks and metric bars to see how each score is calculated and how to improve it.

**When the score is below target**, a *Likely causes and fixes* list opens under the score. It checks the roster for concrete reasons — a monthly max below someone's fair share, too few available days, Level 4 staff with no free backup, rest days that are too long, weekend exclusions piling holidays onto others, clashing preferred dates, bunched available dates, few duties per person — names the people involved and suggests a fix for each. It also shows an estimated best possible score for the roster (whole-number duty counts and uneven holiday splits make 100 unreachable), so you can tell whether the target itself is too high.

**Statistics by staff**: the *Expected* and *Diff.* headers explain how they are calculated. Differences of ±1 or more are coloured; hover one to see the likely reason for that person (e.g. a low monthly max, many unavailable dates, Level 4, Level 1 filling gaps, preferred dates given priority).

## Team mode

A separate address for chiefs and members working together: **https://duty.onlymarch.net** (live since 2026-12-17), also linked as **[👥 Use as a team]** at the bottom of the public site. It uses the same `index.html`; the **👥 Team** panel appears only when the team server marks the page.

1. The chief signs in with Kakao or Google, agrees to the privacy terms and creates a **group**.
2. In **[Members]**, the chief adds members' names — several at once, separated by commas. Optional `[level,weight,monthly max]` after a name sets work conditions (e.g. `Alex Kim[1,1.2,8], Sam Lee[2], Jo Park`). Names can also be imported from the staff list and reordered by dragging the ⠿ handle.
3. The chief sets per-person **request limits** for day-off and call requests (max days per month) and **weekday limits** (how many weekdays each may pick, 0–7); blank = no limit. The only chief cannot be changed to a member until someone else is made chief.
4. Members can ask to join in two ways:
   - **Invite link** or **invite code** from the chief (2 letters + 2 digits, e.g. `AB12`; dashes, spaces and letter case do not matter): sign in and enter a name. Codes and links work for **48 hours**; the chief can make a new one any time with [Make a new code], and [Copy] copies a ready-to-paste message with the link, code and expiry (making a new code first if it has expired). **[📱 QR code]** shows a large QR code of the join link (scanning it opens the join screen) and can save one image with the group name, QR code, code and expiry. **A name already on the chief's list joins right away, without approval**; other names are added when the chief approves. Ten wrong codes in an hour (per account and per address) lock code entry for an hour.
   - **[🔍 Find a group to join]** without a link: type part of the group name (2+ characters) and pick it. Here the name must already be on the chief's list. Chiefs can hide a group from search in group settings.
   - Either way, a name already taken by another account is refused.
5. The chief **approves** each request (not needed when someone joined with an invite code and a name on the list).
6. The chief **opens a month** for requests (next month by default), with an optional deadline (write it as `2027-01-25` or `2027-1-25`).
7. Members tap the big **[📝 Request days for …]** button; a window with a short guide and calendar lets them pick **day off** (🌙) and **want call** (⭐) dates and weekdays within their limits, add a note and submit. Chosen days show both a color and a 🌙/⭐ mark, and the [Submit] button stays at the bottom of the screen. They can change it until the deadline. When several months are open, each gets its own button showing the deadline and whether they have submitted.
8. Every member can see the **submission status** (who has submitted); only chiefs see the chosen days and notes. Hovering over a date in the request calendar (long-press on a phone) shows **how many** others asked for it off or on call — no names, weekly weekday requests included — so members can avoid clashes early. In **[Request start by level]** the chief sets, per level, from **[n] months before, day [d]** members can start requesting (e.g. 1 month before, day 3 → April requests open March 3; 3 months before, day 5 → January 5; 1–12 months; a day the month lacks becomes its last day; a blank month = no limit; members without a level count as Lv3). Before that date the request button is locked (🔒 Opens …), the calendar is view-only with counts, and the server rejects submissions.

   Members can watch a **member how-to video** (vertical, about 1.5 minutes, Korean) from the team login screen and the member screen: joining, requesting days and viewing the published schedule. On the member screen the header ? button opens it too.
9. The chief marks requests as checked and presses **[Apply requests to roster]**: days off become unavailable dates and weekdays (never scheduled), wanted calls become preferred dates and weekdays (favored, not guaranteed), and level, weight and monthly max from the member list are applied.
10. The chief runs the pre-check, generates and edits as usual, then presses **[Finalize and publish selected plan]**. Publishing again creates a new version.

    Before finalizing, the chief can optionally press **[📢 Preview selected plan]** to show members a draft and collect feedback. Members see **[My calls (draft)]**, [View draft schedule], **[👍 No objection]** and a comment box. A comment can name a date, and personal matters can be sent with **[🔒 Show to chief only]** (other comments are visible to all group members; 50 per person per month, 500 characters each). The chief sees the comments and who has marked no objection, can reply, **preview a revised plan again** (no-objection marks reset for the new draft), or finalize. Finalizing ends the preview and keeps the comments. Comments can be deleted by their author or a chief, and leaving the group deletes that person's comments.
11. Members see only the team card, built around the big request button; rarely used actions (joining another group, leaving, building a schedule yourself) are folded under [Account & more]. Chiefs see a **👉 Next step** line with a button (add names → open a month → send the invite link → wait for submissions → apply and generate → publish).
12. Members open **[View final schedule]** — the shared view with their own name highlighted, plus printing and calendar (.ics) export.

Accounts not used for 90 days are deleted automatically with their requests. If the last chief is removed this way, the most recently active member becomes chief; a group with no members left is deleted.

The server stores only the sign-in ID and nickname, group and display names, monthly requests and notes, the published schedule (same format as a share link) and a roster the chief chooses to save. No email, phone number or photo is collected. Team mode does not load usage stats. See [`server/README.md`](server/README.md) for the server and its installation (in Korean).

## Your data

Without logging in (local mode), and when `index.html` is opened as a file, nothing is sent to a server. Settings and rosters are stored only in your browser (cookies and localStorage) and are never sent anywhere.

**Anonymous usage stats.** On the public site only, the app counts visits and how often features are used, with [GoatCounter](https://www.goatcounter.com/) (no cookies, no personal identifiers). What is sent: the page path and a feature name such as `generate`, `print`, `csv`, `qr-share` or `guide-video`. What is never sent: names, rosters, assignments or settings. Opening a shared link counts as a visit to `?shared` only; the roster after `#` is not sent. Nothing is loaded when you open `index.html` as a local file.

- To move to another device or browser, use **JSON backup** and **JSON restore**.
- **QR / link sharing** puts the roster (names and assignments only) in the part of the link after `#`, which browsers never send to the web server. Anyone who has the QR image or the link can read the names, so share it only with the people who need it.
- Clearing browser data deletes what you saved. Keep important rosters as JSON files.

## Run locally

Download `index.html` and open it in a browser. Nothing to install.

## Files

| File | Contents |
|---|---|
| `index.html` | The whole app (UI, scheduling engine, DFI, storage, printing, translations) |
| `tests/ui-qa.js` | UI test suite (36 categories, 227 checks, including all languages) |
| `tests/team-e2e.js` | Team-mode end-to-end test (starts a dev server; chief and member browsers, 13 checks) |
| `server/` | Team-mode server (Node 22, Express, SQLite, Kakao and Google sign-in, deploy scripts) |
| `sitemap.xml`, `llms.txt` | For search engines and AI assistants: the page in each language (with `hreflang`) and the guide videos; a plain-text summary of the app. `index.html` also carries structured data (app, FAQ, videos) and a collapsed *About & FAQ* section at the bottom. |
| `README.ko.md` | Korean README |
| `assets/` | App icon (`favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`), screenshots, link-preview image, promo videos (20 s, landscape and vertical), GIF preview and short guide videos (~30 s, English, Korean) |
| `promo/` | Source for the promo and guide videos (screen capture, motion graphics, renderer) |
| `.nojekyll` | Tells GitHub Pages to serve files as they are |

## Tests

Run with Playwright (Chromium):

```bash
npm install playwright
```

```bash
npx playwright install chromium
```

```bash
node tests/ui-qa.js
```

The last line should read `총 227건 · 통과 227 · 실패 0` ("227 total · 227 passed · 0 failed"). Tests have been run on Chromium only, not on Safari or iOS.

Team mode has server unit tests and an end-to-end test:

```bash
cd server && npm ci && npm test && cd ..
```

```bash
node tests/team-e2e.js
```

## Feedback

Bug reports and ideas — especially about duty rules in your country or hospital — are welcome as [GitHub issues](https://github.com/onlymarch/dutywebapp/issues).

## License

MIT

Includes [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) v1.4.4 by Kazuhiko Arase (MIT). "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.

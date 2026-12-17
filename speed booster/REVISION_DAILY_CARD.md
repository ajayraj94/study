# Revision · how the daily card is built and shown

This describes the algorithm behind the Revision tab's “today” card, list and counters as it is implemented in `Speed Booster.html`.
Last updated: 6 Dec 2026 (11× fixed-calendar rework).

---

## 1. The schedule: 11 fixed revisions per card

Every question carries:

| field | meaning |
|---|---|
| `track` | `revise` (single schedule; null until started) |
| `step` | index of the **next** revision, `0…11` |
| `anchor` | `YYYY-MM-DD` of the day the card entered the loop |
| `due` | `anchor + steps[step]` — never re-based on the review day |
| `completed` | true after the 11th pass |

Offsets are fixed calendar offsets **from the start day**, so a late review does not push the rest of the schedule. That is what makes “11 revisions inside 180 days” true.

**There is one schedule for every card.** Every card gets the same 11 rounds:

| rounds | offsets (days from start) |
|---|---|
| 11 | 1, 3, 7, 15, 30, 45, 60, 75, 90, 105, 120 |

There is no track chooser. The old `Hard` / `Good` / `Mastered` start options were removed because those words are also **status / difficulty filter tags**, and a card already tagged Mastered from practice has not done 11 revision rounds — the tag must not shorten or replace the schedule. Tags only describe the card; the 11× calendar decides when it comes back.

- Starting a card always sets `track = "revise"`.
- Failing **never moves a date**. The failed date is consumed; the next revision stays on `anchor + offset`. Weak cards are handled separately by their filter tag, not by re-dating the calendar.
- There is no cap on starts: solving 100 questions on one day means those 100 cards share the same anchor and all 100 come back together on each of the 11 fixed dates.
- Imported progress from older files is collapsed to the same single schedule on load.
- Revision state itself is session-scoped (rebuilt per session), so old track choices never linger.

First pass intake is planned at `NEW_PER_DAY = ceil(1173 / 60) = 20` new cards a day, so the last start lands on day 60 and its day-120 revision on day 180.

Source: `<script id="math-srs-engine">` → `TRACKS.revise`, `REVISION_ROUNDS`, `PLAN_FIRST_DAYS`, `NEW_PER_DAY`.

---

## 2. How a day's queue is computed

`M.computeDaily(state, now)` runs the same pure function for the card, the counters and the list:

```
today      = dateKey(now)
day        = state.daily[today]            // reviews[], newQuestions[]
reviewed   = set(day.reviews)
started    = set(day.newQuestions)
done       = size(reviewed ∪ started)

dueAll     = every question with track && due <= today
             sorted by due date, then by id        // overdue first

newQuota   = max(0, NEW_PER_DAY - size(started))   // plan prompt only
newQueue   = first newQuota untracked questions by id,
             skipping anything already done today

queue      = [review for each dueAll] + [new for each newQueue]
mix        = { reviews: |dueAll|, news: |newQueue| }
target     = done + |queue|
```

Rules that matter:

- **The schedule is authoritative.** All due revisions are queued; there is no 50/day cut that silently drops reviews.
- **Old before new.** Reviews come first, earliest due first; new cards follow.
- **Filters never touch the queue.** Status / difficulty / SRS / priority filters are applied later, only to the visual list and popup. No filter state is read by `dueList`, `computeDaily` or `pickCard`.
- **The 20/day new batch is a prompt, not a wall.** Starting a card adds it to `day.newQuestions`, which shrinks `newQuota`, but `startQuestion` accepts any number of starts. Do 100 on a light day and all 100 stay on the same 11 dates.

`M.pickCard(daily)` simply returns `queue[0]`, or `empty` when the queue is done.

---

## 3. What the card shows

`renderTodayCard(daily)` / `renderTop` / `renderQuickStats` map the numbers above directly:

| UI element | value |
|---|---|
| ring number | `done` |
| ring caption | `of <target> today` |
| ring fill | `done / target` (capped at 100%) |
| top bar | `Today <done> / <target>` |
| card title | `N old + M new in today's queue` (or only one side) |
| `Due reviews` cell | `mix.reviews` |
| `New unlocked` cell | `mix.news` |
| `Left today` cell | `|queue|` |
| Today · 11× band cell | `target` · `M new + N old` |
| Tomorrow cell | scheduled due tomorrow + `NEW_PER_DAY` expected new |
| list header | `<done>/<target> today` |

Note the target is **not** a fixed 50: it is `done + remaining`, so a heavy day can read `0/140` and the ring still reaches 100% when the queue is cleared.

Worked example (Revise 11×, fresh state):

| day | queue |
|---|---|
| 1 | 20 new |
| 2 | 20 due (day-1 cohort, `+1`) + 20 new = 40 |
| 3 | 20 due (day-2 cohort, `+1`) + 20 new = 40 |
| 4 | 20 due (day-1 cohort, `+3`) + 20 due (day-3 cohort, `+1`) + 20 new = 60 |
| … | cohorts overlap; the queue peaks at ≈ 140 items/day late in the first pass |

(Offsets are counted from each cohort's own anchor, so day 2 is anchor + 1, day 4 is anchor + 3, and so on.)

---

## 4. State transitions

```
start(id)
  requires: no track yet, daily.newRemaining > 0
  anchor = today
  step   = 0
  due    = anchor + steps[0]
  day.newQuestions.push(id)

pass(id)                       // only when due <= today
  step++
  if step >= 11  -> completed, due = null
  else           -> due = anchor + steps[step]
  day.reviews.push(id)

fail(id)                       // only when due <= today
  step++                       // the date is used up
  if step >= 11 -> due = null, completed stays false
  else          -> due = anchor + steps[step]   // anchor untouched
  day.reviews.push(id)
```

A pass and a fail both consume the same fixed date; neither changes `anchor`. A failed card never becomes `completed` (completion means 11 passes), so after its last fixed date it has `step = 11`, `due = null` and stays visible as a weak card in the filters. Re-dating is deliberately not supported: the calendar is the source of truth.

---

## 5. Tags stay in sync

- Revision decision → app: `zzNotifyMainDecision()` dispatches `zz:fixed-decision` with `{ key, result, completed }`.
  - pass → SRS grade `good` (status Learning)
  - fail → grade `again` (status Weak / Hard)
  - 11th pass (`completed: true`) → status **Mastered**, diff Easy
- App → revision display: the Revision UI and its status filters read `window.SSC_PROGRESS` live, so a tag changed in Mock Sets/By Chapter is visible on the next render.
- The daily queue itself reads only `track/step/anchor/due/completed` — tags are labels, not scheduling inputs.

---

## 6. Validation

- Harness: `speed booster - Copy/_engine_check.js` → 24 checks, `ALL ENGINE CHECKS PASSED`
  (includes “11 steps”, “ends by day 120”, “queue = due + plan new”, “review comes first”).
- 180-day dry run with auto-pass:

```
starts 1173 · passes 12903 · completed 1173 · peak daily queue 140
expected passes 1173 × 11 = 12903
```

Same-day batch and failure behaviour:

```
100 starts on day 1  -> day 2: 100 reviews + 20 new (target 120)
fail all 100 on day 2 -> day 4 (anchor + 3): still 100 reviews
                       due = 2027-01-04, anchor = 2027-01-01 (unchanged)
180 days, 10% of reviews failed:
                       completed 1056 · 117 cards used all 11 dates without 11 passes
```

---

## 7. Where to look in the file

`speed booster/Speed Booster.html`

| area | element |
|---|---|
| engine | `<script id="math-srs-engine">` — `TRACKS`, `dueList`, `computeDaily`, `pickCard`, `startQuestion`, `passReview`, `failReview` |
| UI | `<script id="fixed-srs-ui">` — `renderTodayCard`, `renderTop`, `renderQuickStats`, `renderStudy`, `emptyCardHTML` |
| markup ids | `topLimit`, `ringLimit`, `progressRing`, `heroTitle`, `statDue`, `statNew`, `statLeft`, `liveQuickStats` |
| bridge | `zzNotifyMainDecision` → `zz:fixed-decision` (handler in the app bundle) |
| plan view | `<script id="zz-quant-plan">` — same 11 offsets, 60-day intake, 180-day window |

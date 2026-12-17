# Implementation Plan — Revision tab restructure

## [Overview]

Restructure the existing **Revision page** (the `#fixedSrsOverlay` shadow-DOM view inside `Speed Booster.html`) to match the hand-drawn "Revision tab structure" mockup: drop the ✗-marked blocks, replace the ring/hero card with a compact **At a glance** panel, add an **All flags key** legend plus a **per-question flags popup**, move **Overall progress** below an inline **11× Revision Plan**, and make today's queue a *mix* of new cards and 11× revision ("old") cards driven by the fixed-track due dates.

Scope is deliberately contained to one file and to the Revision layer:

- **In scope:** `Speed Booster.html` only — the `#fixedSrsMarkup` template (styles + markup), `<script id="math-srs-engine">`, `<script id="fixed-srs-ui">`, and `<script id="zz-quant-plan">` (which gains an inline mount mode).
- **Out of scope:** the React main-app bundle (lines 1242–3681), the flags mutator `fl()`/`setMeta` in the main app, the fixed-track step tables, the `speed_booster_fixed_srs_v1` storage schema, and the 3.5 MB `Speed Booster Math.json` fixture.
- The Revision page stays **read-only** for flags. The popup displays flags; writes still happen only in the Speed Booster drawer (`fl()`). The page keeps its existing `zz:fixed-decision` / `zz:study-dock` / `zz:progress-updated` bridges, so `window.SSC_PROGRESS` never gets a second writer.

High-level approach: keep the current module boundaries (engine = pure data, `fixed-srs-ui` = shadow-DOM renderer, `zz-quant-plan` = plan card), add two pure helpers to the engine (`buildQueue`, `upcoming`) plus a `queue` field, add flag-aggregation helpers to the UI layer that reuse the already-present `zzMetaForId` / `zzHasAnyMeta` / `zzMetaHas` readers, and re-arrange the template so the page reads top-to-bottom as: study card → 11× plan → overall progress → live list, with the rail carrying *At a glance* and *All flags key* above today's queue.

### Mockup annotation → change map

| Mockup annotation | Where it lands |
|---|---|
| `Revision format button` (header) | New `#btnFormat` in `.top-actions` (markup 4568–4572), scrolls to the inline plan |
| `All data should be based on "good / hard / mastered" and 11× revision time date` | `zzProgressBucket` (5894) already merges track + flags; *At a glance* and the queue now read from it plus `q.due` |
| `old card will appear according to 11× revision based upcoming days` / `Today → new card (n) + old card (n)` / `Tomorrow → new card + old card (n → expected)` | `computeDaily` (4846) stops blocking new cards while reviews are due; new `queue` interleaves review/new; new `M.upcoming()` feeds a Today/Tomorrow/+Nd strip |
| ✗ on the "Step 1 · Solve first" block (`Not required this block`) | Delete `start-block` markup in `reviewCardHTML` (5524–5535) and `newCardHTML` (5597–5615) |
| ✗ on the "50 new questions ready" card (`Remove this card from here`) | Delete `.dashboard` / `today-panel` (4577–4598); `emptyCardHTML` (5619) becomes a slim `.empty-strip` |
| `Remove this block from here but keep the Revision just below it. Overall progress below.` | `overview-panel` (4599–4622) leaves `.dashboard` and lands in `.study-main-col`, **after** `#planInline` |
| `just below revision plan body add` (Statistic) | Inline 11× plan card (`#planInline` + `window.zzPlanMount`) above the overview panel |
| `At a glance` panel | New rail block rendered by `renderGlance()` into `#glanceGrid` |
| `All flags key` + `tap → All flags icon` + `Pop up window of each Q ... depend on what filter got selected` | `renderFlagsKey()` legend + `.flags-pop` dialog; one `⚑` button per card/chip (`data-flags`) |
| `question card shouldn't have flag` | Remove `zzMainSrsBadgeHTML()` from the cards (5507, 5587, 5779); flags only behind the `⚑` popup |
| Right-side `Question bank` + `Quantitative Aptitude (01-525)` matrices | `renderBank` (6049) grouped by section with global `(from–to)` headers |

---

## [Types]

No TypeScript. The file is vanilla ES5-style JS inside IIFEs, so "types" are the plain-object shapes below. **No persisted shape changes** — everything new is derived at render time, so `localStorage["speed_booster_fixed_srs_v1"]`, `window.SSC_PROGRESS` and the exported backup JSON stay byte-compatible.

### 1. Extended `daily` object — `MathSRS.computeDaily` return value (engine, 4885–4899)

```js
{
  today, day, done, doneIds, reviewed, started,
  dueAll,            // unchanged: [{id, q}] sorted by due date then id
  dueQueue,          // unchanged: number[]
  dueTodayTotal, leftBudget, newCapacity, newRemaining,
  newQueue,          // CHANGED: now filled even when dueAll.length > 0
  queue: [           // NEW — the single ordered card queue
    { type: 'review' | 'new', id: Number }
  ],
  mix: {             // NEW — for the "At a glance" / card-topline counters
    reviews: Number, // count of type:'review' in queue
    news: Number     // count of type:'new' in queue
  }
}
```

Ordering rule for `queue` (deterministic, no randomness): `review, new, review, new, …` while both lists have items; then the remainder of whichever list is left; finally `.slice(0, leftBudget)`. Reviews always occupy index 0 when any review is due, so the existing "due reviews first" copy stays truthful.

### 2. `UpcomingBucket` — new `MathSRS.upcoming(state, horizonDays, now)` return value

```js
{
  horizon: 7,                       // days, default 7
  buckets: [                        // index 0 = today
    { offset: 0, key: 'YYYY-MM-DD', label: 'Today',    count: 12, ids: [] },
    { offset: 1, key: 'YYYY-MM-DD', label: 'Tomorrow', count: 9,  ids: [] },
    { offset: 2, key: 'YYYY-MM-DD', label: 'Feb 8',    count: 7,  ids: [] }
  ],
  total: Number                     // sum of counts
}
```

Only non-completed records that have a track and a `due` key inside the horizon are counted. `label` for `offset >= 2` uses `M.fmtDate(key, false)`.

### 3. `FlagGroup` / `FlagCounts` — UI-layer helpers

```js
// flagGroups() — exactly the array currently inlined in renderBank (6067–6075)
[{ key: 'status'|'diff'|'srsLastGrade'|'prio'|'flag'|'autoTag'|'paceTag',
   label: 'Status',
   values: [ ['weak','Weak','#ef4444'], ... ] }]

// flagCounts() — replaces the inline loops at 6076–6089
{ blank: Number,                                   // records with no meta at all
  byKey: { 'status:weak': 34, 'diff:easy': 105, ... } }
```

### 4. `FlagRow` — normalised row used by the popup, from `flagsForId(id)`

```js
{
  id: Number, key: 'M1-Q1' | null, topic: String, note: String,
  track: 'revise'|'hard'|'good'|'mastered'|null,
  completed: Boolean, dueKey: 'YYYY-MM-DD' | null,
  status: 'learning'|'weak'|'mastered'|null,
  diff: 'easy'|'good'|'hard'|null,        // SRS owned, display only
  prio: 'high'|'med'|'low'|null,
  bookmark: Boolean, doubt: Boolean, due: Boolean,
  autoTag: 'right'|'wrong'|'skipped'|null,
  paceTag: 'slow'|'fast'|null,
  srsReps: Number, srsIntervalDays: Number, srsEase: Number,
  srsNextReviewAt: Number|null, srsLastGrade: 'again'|'hard'|'good'|'easy'|null,
  lastAttemptedAt: Number|null
}
```

### 5. `SectionGroup` — bank grouping, `sectionGroups()`

```js
[{ id: 'quant', name: 'Quantitative Aptitude', from: 1, to: 525, count: 525 }]
```

Derived from the sorted bank keys using each entry's `sectionId` (plus the section name from `window.SSC_SPEED_BOOSTER` / `SSC_TAGS_INDEX` when available), collapsing *consecutive* keys with the same section into one range so the header reads `Quantitative Aptitude (01-525)`. Falls back to a single `All questions (01-1173)` group when `window.SSC_SPEED_BOOSTER.bank` is missing.

### 6. New module-level UI state (inside `fixed-srs-ui`, after line 5299)

```js
var flagsPopupId = null;                  // number | null
var flagCacheRef = null;                  // identity check on window.SSC_PROGRESS
var flagCacheCounts = null;               // cached flagCounts() result
var inlinePlan = null;                    // { render: fn } returned by zzPlanMount
```

---

## [Files]

All work happens in **one file**: `c:\E_Drive\my_work\cgl 2026\StudyMaterial_Uplaod\study\speed booster\Speed Booster.html` (7,156 lines).

### New files

| Path | Purpose |
|---|---|
| `c:\...\speed booster\implementation_plan.md` | This document. |
| `c:\...\speed booster\Speed Booster.revision-restructure.html` | **Safety copy** taken before editing (`Copy-Item`), deleted once the change is verified. The repo root is `study\` (git, branch `main`, last commit `62a2476`), so `git diff` is the second rollback path. |

### Modified regions of `Speed Booster.html`

| Lines (current) | Block | Change |
|---|---|---|
| 3699–4549 | `<template id="fixedSrsMarkup"><style>` | Append the new component CSS just before `</style>` (line 4549): `.glance-grid`, `.glance-cell`, `.glance-bar`, `.flags-key`, `.flags-key-row`, `.flags-key-pill`, `.badge-flags`, `.flags-pop*`, `.bank-group*`, `.empty-strip`, `.plan-panel`, plus a **copy of the `.zzp-*` rules** from 7008–7083 — required because the inline plan mounts inside the shadow root, which the light-DOM `#zz-plan-style` cannot reach. |
| 4552–4573 | `.topbar` | Add `.topbar-stats` pills `#hdrTotal` / `#hdrDue` / `#hdrNew` / `#hdrMastered`; add `#btnFormat` (`⚙ Revision format`) as the first `.top-actions` button. |
| 4576–4649 | `#view-study` | Delete the `.dashboard` wrapper and both its children (4577–4623). New body order inside `.study-main-col`: `#studyPanel` → `#planInline` (new) → `#overviewPanel` (moved verbatim, **all ids preserved**) → `#liveListPanel` (unchanged). `.rail` stays the second grid column. |
| 4651–4669 | `#view-bank` | Markup unchanged; `#bankGrid` becomes a container of `.bank-group` blocks instead of a flat grid (CSS only). |
| 4680–4691 | `#modal` | Unchanged. New sibling `.flags-pop` markup inserted right after it (before `</div></div></template>` at 4692–4693). |
| 4699–4706 | engine constants | Unchanged (`TOTAL_QUESTIONS 1173`, `DAILY_LIMIT 50`, `TIMER_SECONDS 180`, `TRACKS`). |
| 4846–4900 | `computeDaily` | Remove the `dueAll.length === 0` gate at 4876; always build `newQueue`; add `queue` + `mix`. |
| 4902–4907 | `pickCard` | Read `daily.queue` first; keep the old branches as fallback. |
| 5053–5061 | `nextDueDate` | Unchanged; retained for the rail "Next review" note. |
| 5234–5264 | `window.MathSRS` export | Add `buildQueue` and `upcoming`. |
| 5268–5308 | UI module state | Add the four new state variables (Types §6). |
| 5371–5380 | `renderAll` | Call `renderGlance`, `renderFlagsKey`, `renderFlagsPopup`, `renderInlinePlan`; id lookups become null-safe. |
| 5382–5446 | `renderTop` / `renderDashboard` | `renderTop` also feeds the header pills; `renderDashboard` loses the ring/hero writes and hands the *At a glance* numbers to `renderGlance`, while keeping every `#overall*` / `#count*` / `#seg*` write for the moved overview panel. |
| 5475–5557 | `reviewCardHTML` | Drop `start-block` (5524–5535) and `zzMainSrsBadgeHTML()` (5507); add a `⚑ Flags` badge button; card topline shows the queue mix. |
| 5559–5617 | `newCardHTML` | Drop `start-block` + the `Step 2` heading branch (5597–5615) and `zzMainSrsBadgeHTML()` (5587); keep `.track-options` untouched; add the `⚑ Flags` badge. |
| 5619–5661 | `emptyCardHTML` | Replace both `.state-card` variants with one compact `.empty-strip`. |
| 5744–5753 | `zzMainSrsBadgeHTML` | **Delete** (it becomes dead code); its `status · diff · autoTag` join moves into the popup's "Popup" row. |
| 5770–5789 | `focusCompletedHTML` | Drop `zzMainSrsBadgeHTML()` (5779); add `⚑ Flags`. |
| 5791–5817 | `renderStudy` | Pass `daily.mix` into the card builders; pick logic unchanged. |
| 5842–5884 | `renderRail` | Prepend the *At a glance* and *All flags key* blocks (`#glanceGrid`, `#flagsKey`); keep Today / Next up / Fixed tracks. |
| 5951–6047 | `renderLiveList` | Add a `data-flags` button per chip; keep filters/search/scroll intact. |
| 6049–6151 | `renderBank` | Replace the inline `metaGroups`/`metaCounts` with `flagGroups()`/`flagCounts()`; wrap chips in `.bank-group` blocks from `sectionGroups()`; add `data-flags` per chip. |
| 6259–6313 | `handleStudyClick` | Add a `data-flags` branch → `openFlagsPopup`. |
| 6315–6327 | `openQuestionModal` / `closeModal` | Also close the flags popup. |
| 6389–6399 | `switchView` | Reset `flagsPopupId` on view change. |
| 6410–6537 | `bindEvents` | Delegation for `[data-flags]` on `#bankGrid` / `#liveListGrid` (before the `data-question-id` handler), popup close/backdrop, `Escape` order (popup → drawer), `#btnFormat` click. |
| 6539–6545 | `injectIntegrationStyles` | No change (light DOM only). |
| 6713–6729 | boot | Call `renderGlance` / `renderFlagsKey` once after the first `renderAll()`. |
| 7086–7393 | `zz-quant-plan` | `ensure()` split into `cardHTML()` + `bindCard()`; `render(scope)` scoped to a host; new `mount(host)`; expose `window.zzPlanMount`. |
| 7394–7452 | start band | Unchanged (its 📅 button still opens the modal). |

**Files to delete/move:** none. `timetable.js`, `timetable-data.js` and `/_aistudio-iframe.js` are referenced (lines 8, 3686, 3681) but absent from the folder — a pre-existing 404 that must **not** be "fixed" by this change (the Revision page never calls them; `zzShowTimetable` comes from `zz-quant-plan`).


---

## [Functions]

### New — engine (`<script id="math-srs-engine">`)

| Function | Signature | Purpose |
|---|---|---|
| `buildQueue` | `buildQueue(dueQueue, newQueue, limit) → { queue: [{type,id}], mix: {reviews, news} }` | Deterministic interleave described in Types §1. Pure: no `Date` usage, no state mutation. |
| `upcoming` | `upcoming(state, horizonDays?, now?) → UpcomingBucket` | Day-by-day due counts behind the "old card will appear according to 11× revision" strip. Reuses the existing `addDaysKey` (4734), `dateKey` (4718) and `fmtDate` (4750). |

### Modified — engine

| Function | Change |
|---|---|
| `computeDaily(state, now)` (4846) | Always populate `newQueue` (drop the `dueAll.length === 0` condition on 4876); call `buildQueue(dueQueue, newQueue, leftBudget)`; return `queue` and `mix`. `done`, `dueTodayTotal`, `newCapacity`, `newRemaining` keep their current semantics so the rail copy and dashboard counters do not shift. |
| `pickCard(daily)` (4902) | `if (daily.done >= DAILY_LIMIT) return { type:'done', id:null }; if (daily.queue && daily.queue.length) return { type: daily.queue[0].type, id: daily.queue[0].id };` then the legacy fallbacks. |
| `window.MathSRS` (5234–5264) | Add `buildQueue` and `upcoming` to the export object (24 → 26 members). |

### New — UI layer (`<script id="fixed-srs-ui">`)

| Function | Signature | Purpose |
|---|---|---|
| `flagGroups` | `flagGroups() → FlagGroup[]` | Single source of truth for the seven flag groups (moved out of `renderBank` 6067–6075) so legend, filters and popup cannot drift apart. |
| `flagCounts` | `flagCounts() → FlagCounts` | Cached aggregation over 1..`M.TOTAL_QUESTIONS` (moved out of 6076–6089); cache invalidated when `window.SSC_PROGRESS` identity changes. |
| `flagsForId` | `flagsForId(id) → FlagRow` | Merges `state.questions[String(id)]` with `zzMetaForId(id)` (5707) into one read-only row. |
| `sectionGroups` | `sectionGroups() → SectionGroup[]` | Consecutive-run section grouping over `zzBankSortedKeys()` (5685) for the mockup's `Quantitative Aptitude (01-525)` headers. |
| `renderGlance` | `renderGlance(daily) → void` | Renders the *At a glance* grid into `#glanceGrid`: `Done x/50`, `Due now`, `New unlocked`, `Weak`, `Good`, `Hard`, `Mastered`, plus the `upcoming()` Today/Tomorrow/+Nd strip. |
| `renderFlagsKey` | `renderFlagsKey(daily) → void` | Renders *All flags key* into `#flagsKey`: one row per `flagGroups()` entry with colour dot + count pill; a pill click sets `bankMeta[field]=value`, `bankFilter='all'`, `switchView('bank')`. |
| `flagsPopupHTML` | `flagsPopupHTML(id) → string` | Popup body: SRS block (last grade, reps, interval, ease, next review via `M.fmtDate`), then the flag rows. When `bankMeta` is non-empty the matching group renders first and is tagged `.is-filter` (`Pop up window … depend on what filter got selected`); the other groups collapse under a details row. |
| `openFlagsPopup` / `closeFlagsPopup` / `renderFlagsPopup` | `(id: number) → void` | Show/hide `.flags-pop`, wire `✕`, backdrop and `Open in Booster` (reuses `openQuestionInPractice`, 6249). |
| `renderInlinePlan` | `renderInlinePlan() → void` | Lazily mounts `window.zzPlanMount(SHADOW.querySelector('#inlinePlanHost'))` and re-renders it on `zz:progress-updated`. |


### Modified — UI layer

| Function | Change |
|---|---|
| `renderTop` (5382) | Also writes `#hdrTotal`, `#hdrDue`, `#hdrNew`, `#hdrMastered`. |
| `renderDashboard` (5387) | Remove the `#progressRing` / `#doneToday` / `#heroDate` / `#heroTitle` / `#heroSub` / `#statDue` / `#statNew` / `#statLeft` writes (nodes deleted) and the title/sub `if`-chain (5397–5419). Keep `#overallCompleted`, `#overallDue`, `#count*`, `#seg*`; delegate the new panel to `renderGlance`. |
| `renderRail` (5842) | Prepend the two new blocks; keep the four existing blocks byte-identical in content. |
| `reviewCardHTML` / `newCardHTML` / `focusCompletedHTML` | Delete `start-block`; swap `zzMainSrsBadgeHTML()` for `<button type="button" class="badge badge-flags" data-flags="{id}">⚑ Flags</button>`; `card-topline` mini-count becomes `Review {step} of {len} · {mix.news} new + {mix.reviews} due`. |
| `emptyCardHTML` (5619) | Return `.empty-strip` markup (one line of copy + an `Open question bank` `data-view-jump`), reusing the existing message branches 5639–5648 so the empty-state wording is preserved. |
| `renderBank` (6049) | Use `flagGroups` / `flagCounts` / `sectionGroups`; emit `.bank-group` blocks; add `data-flags`; keep the `#bankSummary` text and the `#bankEmpty` toggle. |
| `renderLiveList` (5951) | Add `data-flags` inside each chip's `.qc-right`; everything else unchanged. |
| `handleStudyClick` (6259) | New first branch: `var flagsId = button.getAttribute('data-flags'); if (flagsId) { openFlagsPopup(Number(flagsId)); return; }`. |
| `bindEvents` (6410) | `#bankGrid` / `#liveListGrid` check `[data-flags]` **before** `[data-question-id]`; popup events; `Escape` closes the popup first; `#btnFormat` → `$('#planInline').scrollIntoView({ behavior:'smooth', block:'start' })` with a `showToast` fallback if the host is missing. |
| `switchView` (6389) | `closeFlagsPopup()` on every view change. |
| `openStudy` / `closeStudy` (6547 / 6564) | Call `closeFlagsPopup()` and `renderInlinePlan()` on open. |

### Removed

| Function | Where | Migration |
|---|---|---|
| `zzMainSrsBadgeHTML` (5744–5753) | UI layer | Its `status · diff · autoTag · expired` join moves into `flagsForId` → the popup's "Popup" row: identical string, now only inside the `⚑` dialog. |
| *(none else)* | — | `zzHasAnyMeta` (5713), `zzMetaHas` (5721) and `zzMetaMatch` (5728) are **kept** — legend, popup and filters all rely on them. |

### New — plan script (`<script id="zz-quant-plan">`)

| Function | Signature | Purpose |
|---|---|---|
| `cardHTML` | `cardHTML() → string` | The markup currently inlined in `ensure()` (7191–7226), rewritten with `data-zzp="stats|rounds|weeks|foot|bar|syncText|syncSub|toast"` hooks and **no `id`s**, so two instances (shadow inline + modal) can coexist. |
| `bindCard` | `bindCard(scope) → void` | Attaches close / `Revision →` / `Start today` handlers to a mounted card. |
| `mount` | `mount(host) → { render: fn, scope: Element }` | Builds `cardHTML()` into `host`, calls `bindCard`, returns a scoped renderer. Exposed as `window.zzPlanMount`. |

### Modified — plan script

| Function | Change |
|---|---|
| `ensure` (7186) | Uses `cardHTML()` + `bindCard(root)`; keeps `#zzpClose` / `#zzpOpenRevision` / `#zzpReset` behaviour and the backdrop click. |
| `render` (7257) | Signature `render(scope)` with `var s = scope || root;`; every `root.querySelector('#zzpX')` becomes `s.querySelector('[data-zzp="x"]')`. No numeric changes: `STEPS`, `FIRST_DAYS 60`, `WEEKS 26`, `REVISION_TARGET = TOTAL * 11` stay exactly as at 7091–7096. |
| `flashPlan` (7248) | Accepts a scope so the inline card can toast too. |


---

## [Classes]

The codebase has **no classes** (two IIFE modules plus one shadow-DOM host). Nothing is created or removed; only these module surfaces change:

| Module | Current surface | After |
|---|---|---|
| `window.MathSRS` (5234–5264) | 24 members | + `buildQueue`, `upcoming` (26) |
| `fixed-srs-ui` IIFE (5268–6731) | private; exposes `fixedSrsOpen`, `fixedSrsClose`, `zzBankKeyForId` (6609–6611) | Public surface unchanged; the new flag helpers stay private |
| `zz-quant-plan` IIFE (7086–7393) | `zzShowTimetable`, `zzPlanOpen`, `zzPlanClose`, `zzPlanRender` (7385–7388) | + `zzPlanMount(host)` |

CSS classes added (all namespaced inside the shadow template): `.glance-grid`, `.glance-cell`, `.glance-label`, `.glance-value`, `.glance-up`, `.up-chip`, `.flags-key`, `.flags-key-row`, `.flags-key-pill`, `.badge-flags`, `.flags-pop`, `.flags-pop-head`, `.flags-row`, `.flags-row.is-filter`, `.flags-val`, `.bank-group`, `.bank-group-head`, `.bank-group-grid`, `.empty-strip`, `.plan-panel`, `.plan-panel-head`.

---

## [Dependencies]

**None added.** There is no build step, no framework, no CDN and no network call — the file must keep opening offline:

- KaTeX (local `katex/`) — untouched.
- `html2canvas.min.js` (local) — untouched.
- `MathSRS` global — the only cross-module dependency between engine and UI (already the pattern at 5271).
- `window.SSC_PROGRESS`, `window.SSC_SPEED_BOOSTER.bank`, `window.zzOpenQuestionByKey` — read-only consumers, already used at 5709, 5686 and 6251.
- Version/compat: the inline plan card reuses the existing `.zzp-*` visual language; no new fonts or icon sets (only the `⚑` glyph, consistent with current emoji/text icon usage).


---

## [Testing]

No test runner exists and none should be added (single file, offline, no `package.json`). Validation has three layers.

### 1. Syntax gate (per script block, before touching the browser)

```powershell
$c = Get-Content 'C:\E_Drive\my_work\cgl 2026\StudyMaterial_Uplaod\study\speed booster\Speed Booster.html' -Raw
[regex]::Matches($c,'(?s)<script id="(math-srs-engine|fixed-srs-ui|zz-quant-plan)">(.*?)</script>') | ForEach-Object {
  $name = $_.Groups[1].Value
  Set-Content -LiteralPath "$env:TEMP\$name.js" -Value $_.Groups[2].Value
  node --check "$env:TEMP\$name.js"
}
```

Node v24.15.0 is installed and `node --check` is ES2020-safe for these ES5 bodies.

### 2. Data-layer assertions (DevTools console, Revision page open)

```js
// queue interleaving + mix
const d = MathSRS.computeDaily(MathSRS.createState(), Date.now());
console.assert(d.queue.length <= 50 && d.mix.reviews + d.mix.news === d.queue.length, 'queue mix');
console.assert(d.queue.length === 0 || d.queue[0].type === 'review' || d.mix.reviews === 0, 'reviews first');

// upcoming buckets (7 days, index 0 = today)
const u = MathSRS.upcoming(MathSRS.createState(), 7, Date.now());
console.assert(u.buckets.length === 7 && u.buckets[0].label === 'Today' && u.buckets[1].label === 'Tomorrow', 'buckets');
```

### 3. Manual checklist (open `Speed Booster.html` → 🔁 Revision)

| # | Check |
|---|---|
| 1 | Header shows `1,173 Questions`, `Due`, `New`, `Mastered` pills and a `⚙ Revision format` button that scrolls to the inline plan. |
| 2 | No ring/hero card and no "50 new questions ready" card anywhere on the Revision page. |
| 3 | Study card has **no** "Step 1 · Solve first" block and **no** inline flag/SRS badge — only `⚑ Flags`; the four track buttons still start a track. |
| 4 | With reviews due *and* new questions unlocked, one day's queue contains both (`12 new + 9 due` in the card topline; Next alternates card types). |
| 5 | Rail order = At a glance → All flags key → Today → Next up → Fixed tracks. |
| 6 | At a glance shows `Done x/50`, Due now, New unlocked, Weak/Good/Hard/Mastered and a Today/Tomorrow/+Nd strip matching `MathSRS.upcoming`. |
| 7 | A flag pill in All flags key jumps to Question bank with that filter active and the correct count. |
| 8 | `⚑` on any card/chip opens the popup with SRS + flag rows; with a bank filter active that group is first and marked; `Open in Booster` docks the question on the right; `Escape` closes popup, then drawer. |
| 9 | Question bank renders section headers like `Quantitative Aptitude (01-525)` with global chip numbering; every chip still opens its question. |
| 10 | Page order below the study card: 11× Revision Plan → Overall progress → Live question list; overview numbers match the pre-change build (fixture `Speed Booster Math.json`: mastered 91, weak 34, due 196). |
| 11 | 📅 Plan still opens the modal with the same numbers; the inline card re-renders after any track action. |
| 12 | Reload → progress autosaves; `localStorage["speed_booster_fixed_srs_v1"]` still round-trips (export → import) with no new keys. |
| 13 | No light-DOM leakage: the overlay still traps clicks/keys (6518–6531) and the page behind does not scroll. |
| 14 | Regression: drawer flags (`fl`) still reflect into At a glance and the popup after `zz:progress-updated`. |


---

## [Implementation Order]

1. **Safety copy** — `Copy-Item 'Speed Booster.html' 'Speed Booster.revision-restructure.html'`; confirm `git status` shows the file clean (repo root `study\`, branch `main`).
2. **Engine queue** — edit `computeDaily` (4846), `pickCard` (4902), add `buildQueue` + `upcoming`, extend the `MathSRS` export (5234). Run the syntax gate and the console assertions (Testing §1–2) before any UI work.
3. **Template CSS** — append the new component CSS before `</style>` (4549), including the `.zzp-*` copy needed by the shadow-root plan card.
4. **Template markup** — header pills + `#btnFormat` (4552–4573); delete `.dashboard` (4577–4623) and re-assemble `#view-study` (study panel → `#planInline` → `#overviewPanel` → live list, with `.rail` beside); add `.flags-pop` after `#modal` (4691).
5. **UI state + helpers** — add the four module vars (after 5299) and `flagGroups`, `flagCounts`, `flagsForId`, `sectionGroups`, placed next to the existing `zzMetaForId` / `zzHasAnyMeta` block (5707–5737).
6. **Renderers** — `renderTop`, `renderDashboard` (+ `renderGlance`), `renderRail` (+ `renderFlagsKey`); delete `zzMainSrsBadgeHTML` while adding `flagsPopupHTML` / `openFlagsPopup` / `closeFlagsPopup`.
7. **Cards** — strip `start-block` and the SRS badge from `reviewCardHTML`, `newCardHTML`, `focusCompletedHTML`; repoint `emptyCardHTML` to `.empty-strip`.
8. **Bank + live list** — refactor `renderBank` onto the new helpers with `sectionGroups`; add `data-flags` to both grids.
9. **Events** — `handleStudyClick`, `bindEvents` (delegation order matters: `data-flags` before `data-question-id`), `switchView`, `openStudy` / `closeStudy`, `#btnFormat`.
10. **Plan card** — `cardHTML` / `bindCard` / `mount` in `zz-quant-plan`, scope `render()` on `data-zzp` hooks, expose `zzPlanMount`; wire `renderInlinePlan` into the boot sequence (6713–6729).
11. **Verify** — walk the 14-point checklist, re-run the syntax gate, inspect `git diff --stat`, then delete the safety copy.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Deleting `.dashboard` leaves `renderDashboard` writing to missing nodes | Every `$('#…')` write in `renderDashboard` / `renderTop` becomes a null-guarded local; verify after step 4 and again after step 6. |
| Duplicate `#zzp*` ids when the plan is mounted twice | `cardHTML()` uses `data-zzp` hooks and never emits an `id` (step 10). |
| Shadow DOM cannot see `#zz-plan-style` | The `.zzp-*` rules are duplicated into the template style (step 3). |
| New-card flood when reviews are due | `queue` is capped by `leftBudget` (= `50 − done`) and `newRemaining` is unchanged, so a day can never exceed 50 cards. |
| Accidental flag writes from the Revision page | `flagsForId` is read-only; no `setMeta` / `fl` call is added anywhere in the Revision layer. |


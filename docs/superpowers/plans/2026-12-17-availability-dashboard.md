# Store Availability Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **User rule:** after every task, stop, report what was done and verified, and **ask for authorization before committing and before starting the next task**.

**Goal:** A single Next.js app that shows the store-availability history (bar chart with drill-down, heatmap, incidents, KPIs) plus a tool-calling chatbot with an Anthropic (Claude) → Gemini → OpenAI → Ollama fallback chain, deployed on Vercel.

**Architecture:**
- A build script turns the 201 CSVs into one JSON array of 10-second slots.
- Pure TypeScript functions in `src/lib/data/` compute everything: series, incidents, coverage, summaries and KPIs. The React dashboard (ECharts) and the chatbot's tools both call these same functions.
- The chatbot is the `/api/chat` route in the same app. It uses `generateText` with tools, non-streaming, and tries providers in order.

**Tech Stack:**
- Next.js (App Router, TypeScript) with Tailwind;
- Apache ECharts (`echarts` + `echarts-for-react`);
- Vercel AI SDK (`ai`, `@ai-sdk/google`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `ollama-ai-provider-v2`) and `zod`;
- Vitest;
- `tsx` for the data script.

Use the latest stable versions at install time. Before writing chat code, check the installed AI SDK's API: `tool({ inputSchema })`, `generateText({ tools, stopWhen: stepCountIs(n) })`, and the `steps[].toolCalls/toolResults` shape.

**Spec:** `docs/superpowers/specs/2026-12-17-dashboard-design.md`

## Global Constraints

- **Timezone:** all times are America/Bogota, a fixed UTC−5 with no DST. Never use the machine's local timezone. Convert with `BOGOTA_OFFSET_MS = -5 * 3600_000`.
- **Missing data:** a missing reading is `null`, never `0`. A bucket with zero readings has `value: null` and is rendered as "sin datos".
- **Monitored window:** 06:00–24:00 local. "Expected readings" (for coverage) only count slots in this window, intersected with the hour filter, for every calendar day from 2026-02-01 to 2026-02-11. They are not clipped to the last reading, so Feb 11 counts as incomplete.
- **Incomplete:** `coverage < 0.95`.
- **Granularities:** `'10s' | '1m' | '10m' | '1h' | '1d'`.
- **Drill-down:** `1d → 1h → 10m → 10s`, and `1m → 10s`. `10s` is the leaf.
- **Metrics:** `'peak' | 'avg' | 'min' | 'netChange' | 'largestDrop'`. Defaults are `1d` + `peak`.
- **Incident rule** (spec, "Lista de incidentes"):
  - the value is ≥ 500,000;
  - the 5-minute drop (min of the next 30 readings vs. the current value) is ≤ −20%;
  - that drop is ≤ (median 5-minute drop at the same slot-of-day on the *other* days, needing ≥ 3 of them) − 20 percentage points.
- **Incident end:** the first reading after the minimum with a value ≥ 0.95 × the median value at that slot-of-day on the other days, or the first `null`, or the end of the data.
- **Relapses:** a drop that starts before recovery belongs to the same incident, and the minimum is tracked over the whole incident.
- **Provider order:** Anthropic (Claude) → Gemini → OpenAI → Ollama. A provider is skipped if its env var is missing. Per-attempt timeout is 15 s, and the route's `maxDuration` is 60.
- **Env vars:**
  - `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OLLAMA_BASE_URL`;
  - model overrides `GEMINI_MODEL` (default `gemini-3.5-flash-lite`; `gemini-2.5-flash` is no longer available to new accounts), `ANTHROPIC_MODEL` (`claude-haiku-5-5`), `OPENAI_MODEL` (`gpt-5-mini`; confirm it exists at implementation time) and `OLLAMA_MODEL` (`qwen2.5:7b`).
- **Language:** UI copy is in Spanish (Claude's call). The README is in English.
- **Git:** do not commit `context/*.pdf` or `context/**/*.zip`. CSVs and the generated JSON are committed.

## Review Focus

1. **Server in UTC (Vercel):** day buckets must still start at Bogota midnight. Task 2 runs the suite under `TZ=UTC` and `TZ=Asia/Tokyo`.
2. **Invalid hour filter** (`hourFrom >= hourTo`, or a value outside 0–24): `getSeries` throws `RangeError`. The chat tool turns that into an error message the model can read, and the UI never sends it, because the selects block it.
3. **Range outside the data** (e.g. March 2026): `getSeries` returns `[]`, KPIs return nulls, and the bot says there is no data. Tested in Task 2 and Task 4.
4. **Too many bars:** 10 s over 11 days is about 95k buckets. The UI disables `10s` when the range is longer than 1 day. The chat tool refuses more than 500 buckets with a "use a coarser granularity" error. Tested in Tasks 5 and 8.
5. **All providers fail or none configured:** `/api/chat` returns 503 with the Spanish message `"El asistente no está disponible en este momento. Intenta de nuevo en unos minutos."`, and the chat shows it in the conversation. Tested in Task 8.

---

### Task 1: Scaffold the app and convert the CSVs

**Files:**
- Create (via scaffold): `package.json`, `tsconfig.json`, `next.config.ts`, `src/app/{layout,page}.tsx`, `src/app/globals.css`
- Create: `vitest.config.ts`, `.env.example`, `scripts/build-data.ts`, `src/lib/data/types.ts`, `src/lib/data/dataset.ts`, `src/data/availability.json` (generated)
- Modify: `.gitignore`
- Test: `scripts/build-data.test.ts`, `src/lib/data/dataset.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `interface Dataset { start: number; stepMs: 10000; values: (number|null)[] }`, where `start` is the epoch ms of 2026-02-01T00:00:00-05:00;
  - `type Granularity`, `type Metric` (see Global Constraints).
- Produces (`build-data.ts`):
  - `parseCsv(text: string): Map<number, number>` (epoch ms → value);
  - `buildDataset(maps: Map<number,number>[]): Dataset` (merge, then lay out slots from Feb 1 00:00 local through the last reading, filling `null`).
- Produces (`dataset.ts`):
  - `getDataset(): Dataset` (imports the JSON);
  - constants `SLOTS_PER_DAY = 8640` and `FIRST_DAY = '2026-02-01'`, `LAST_DAY = '2026-02-11'`.

- [ ] **Step 1:** Scaffold with `create-next-app@latest` (TypeScript, Tailwind, App Router, `src/`, npm) in the scratchpad, then move the files into the repo root without overwriting `README.md`, `docs/` or `context/`. Install `vitest`, `tsx`, `echarts`, `echarts-for-react`, `zod`, `ai`, and the four provider packages. Add the scripts `"test": "vitest run"` and `"data": "tsx scripts/build-data.ts"`. Add `context/*.pdf`, `context/**/*.zip` and `.env*.local` to `.gitignore`. In `.env.example`, list every env var from Global Constraints, with no values.
- [ ] **Step 2: Write the failing tests.**
  - `parseCsv` on a two-column inline fixture (`Sun Feb 01 2026 06:11:20 GMT-0500 (hora estándar de Colombia)` → `37`) returns key `Date.parse('2026-02-01T06:11:20-05:00')` with value 37.
  - `getDataset()` over the real data:
    - non-null count is `67141`;
    - the value at `2026-02-01T06:11:20-05:00` is `37`, and at `06:59:40` it is `18647`;
    - the last non-null slot is `2026-02-11T15:00:00-05:00`, with value `5630566`;
    - the value at `2026-02-01T03:00:00-05:00` is `null`.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL (module not found).
- [ ] **Step 4:** Implement `parseCsv` and `buildDataset`. Parse the timestamp with a regex over `"<Dow> <Mon> <DD> <YYYY> <HH:MM:SS> GMT<±HHMM>"`, using `Date.UTC` minus the offset. Files have one header row and one data row; columns 0–3 are metadata. On a duplicate timestamp with a different value, throw. The CLI entry reads `context/store_availability_data/Archivo/*.csv` and writes `src/data/availability.json`. Run `npm run data`.
- [ ] **Step 5:** Run `npm test`. Expected: PASS. Also run `npm run build`. Expected: success.
- [ ] **Step 6:** Report and ask authorization. Commit only on a yes: `chore: scaffold Next.js app and convert CSVs to dataset`.

### Task 2: Time helpers and `getSeries`

**Files:**
- Create: `src/lib/data/time.ts`, `src/lib/data/series.ts`
- Test: `src/lib/data/time.test.ts`, `src/lib/data/series.test.ts`
- Modify: `package.json` (add `"test:tz": "TZ=UTC vitest run && TZ=Asia/Tokyo vitest run"`)

**Interfaces:**
- Consumes: `Dataset`, `getDataset`, `Granularity`, `Metric` (Task 1).
- Produces (`time.ts`):
  - `bogotaMs(date: string, hour = 0): number`;
  - `bogotaParts(ms: number): { date: string; hour: number; minute: number; second: number }`;
  - `dayRange(from: string, to: string): { start: number; end: number }` (end-exclusive, inclusive of `to`);
  - `GRANULARITY_MS: Record<Granularity, number>`;
  - `nextGranularity(g: Granularity): Granularity | null`.
- Produces (`series.ts`):
  - `interface SeriesQuery { start: number; end: number; hourFrom: number; hourTo: number; granularity: Granularity; metric: Metric }`;
  - `interface Bucket { start: number; end: number; value: number|null; peak: number|null; peakAt: number|null; avg: number|null; min: number|null; netChange: number|null; largestDrop: number|null; count: number; expected: number; coverage: number; incomplete: boolean }`;
  - `getSeries(ds: Dataset, q: SeriesQuery): Bucket[]`.

- [ ] **Step 1: Write the failing tests.**
  - `bogotaMs('2026-02-05', 0) === Date.parse('2026-02-05T00:00:00-05:00')`.
  - `nextGranularity('1d') === '1h'` and `nextGranularity('10s') === null`.
  - `getSeries` over `dayRange('2026-02-01','2026-02-11')` with hours 0–24, `1d` and `peak`:
    - returns 11 buckets;
    - the bucket for Feb 5 has `peak 6107574` and `peakAt = Date.parse('2026-02-05T16:01:10-05:00')`;
    - Feb 6 has `peak 6198472`;
    - Feb 8 has `coverage ≈ 0.9343` (to 3 decimals) and `incomplete: true`;
    - Feb 11 has `coverage ≈ 0.4897` and `incomplete: true`;
    - Feb 5 has `incomplete: false`.
  - The Feb 5 17:00 bucket (`1h`, `avg`) has `value ≈ 5935235.0`, `min 5798024`, `peak 6059151` and `count 360`.
  - The Feb 5 03:00 bucket (`1h`) has `value null` and `count 0`.
  - With an hour filter of 12–18 and `1h`, a single day returns exactly 6 buckets.
  - With granularity `10s`, the `value` equals the raw reading.
  - On a small hand-built `Dataset` `[10, 8, null, 5, 9]`:
    - `largestDrop` is `2` (only adjacent non-null pairs count, so 8→5 across the gap is ignored);
    - `netChange` is `-1` (9 − 10).
  - Invalid filters: `hourFrom: 18, hourTo: 12` throws `RangeError`.
  - Out of range: `dayRange('2026-03-01','2026-03-02')` returns `[]`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Bucket edges align to Bogota midnight plus multiples of the granularity.
  - Clip the requested range to `[start of FIRST_DAY, end of LAST_DAY)`.
  - Drop buckets that fall entirely outside the hour filter (for `1d`, keep the day and filter readings inside it).
  - `value` is the field selected by `metric`.
  - `expected` counts slots that are in the bucket and in the monitored window 06:00–24:00 and in the hour filter.
  - `coverage = expected > 0 ? count/expected : (count > 0 ? 1 : 0)`.
  - `incomplete = expected > 0 && coverage < 0.95`.
- [ ] **Step 4:** Run `npm test && npm run test:tz`. Expected: PASS in all three timezones.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: time-bucketed series with metrics and coverage`.

### Task 3: Incident detection

**Files:**
- Create: `src/lib/data/incidents.ts`
- Test: `src/lib/data/incidents.test.ts`

**Interfaces:**
- Consumes: `Dataset`, `SLOTS_PER_DAY`, `getDataset`.
- Produces:
  - `interface Incident { start: number; valueBefore: number; min: number; minAt: number; dropPct: number; recoveredAt: number|null; endReason: 'recovered'|'gap'|'end' }`, where `dropPct` is a negative fraction (−0.722 for −72.2%);
  - `detectIncidents(ds: Dataset): Incident[]` (memoized per dataset object);
  - `getIncidents(ds: Dataset, start: number, end: number): Incident[]`, which returns the incidents whose `start` falls in the range.

- [ ] **Step 1: Write the failing tests.** On the real data, `detectIncidents` returns exactly 3 incidents, in this order (times are `-05:00`):

  | start | valueBefore | min | minAt | dropPct (2 dp) | recoveredAt | endReason |
  |---|---|---|---|---|---|---|
  | 2026-02-05T21:04:30 | 4609523 | 2980349 | 21:12:30 | −0.35 | 21:14:40 | recovered |
  | 2026-02-08T18:27:00 | 4268066 | 2277694 | 18:36:20 | −0.47 | null | gap |
  | 2026-02-10T15:20:40 | 5753576 | 1600223 | 16:17:50 | −0.72 | 16:42:10 | recovered |

  Also assert that no incident starts between 22:55 and 00:10 local time, which confirms the nightly closings are excluded.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the rule from Global Constraints.
  - Precompute `drop5[i]` for every slot (`null` if the value is null or 0, or there is no non-null value in the next 30 slots).
  - "Median at the same slot on other days" uses `i % SLOTS_PER_DAY` and indices `k*SLOTS_PER_DAY + slot` for `k ≠ day`. It returns `null` if fewer than 3 days have a value.
  - Scan forward. When a trigger fires, walk from the trigger, tracking the minimum, until recovery (only checked after the minimum), a null, or the end. Resume scanning after the incident's end.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: detect anomalous drops vs. same time on other days`.

### Task 4: Coverage, day summary, hourly pattern and KPIs

**Files:**
- Create: `src/lib/data/insights.ts`
- Test: `src/lib/data/insights.test.ts`

**Interfaces:**
- Consumes: `getSeries`, `SeriesQuery`, `Bucket`, `dayRange`, `bogotaMs`, `getIncidents`, `Incident`.
- Produces:
  - `getCoverage(ds, start, end): { days: { date: string; readings: number; expected: number; coverage: number; incomplete: boolean }[]; gaps: { start: number; end: number; durationMs: number; overnight: boolean }[] }`. Gaps are null runs of ≥ 60 s inside the data span. `overnight` is true if the gap starts between 00:00 and 01:00 and ends before 06:30.
  - `getDaySummary(ds, date: string): { date; peak; peakAt; avg; min; coverage; incomplete; incidents: Incident[]; peakVsTypicalPct: number }`. Average and minimum are computed over the monitored window. `peakVsTypicalPct` compares the day's peak with the mean daily peak of the complete days, as a fraction.
  - `getHourlyPattern(ds, start, end, metric: Metric): { hour: number; value: number|null; days: number }[]`, with 24 entries. `value` is the mean of each day's hourly `metric` value.
  - `getKpis(ds, q: Omit<SeriesQuery,'granularity'|'metric'>): { maxPeak: { value: number; at: number } | null; avgDailyPeak: number|null; incidentCount: number; coverage: number|null }`.

- [ ] **Step 1: Write the failing tests.**
  - `getCoverage` over the full range:
    - Feb 8 and Feb 11 are `incomplete`;
    - one gap has `start = 2026-02-08T19:00:10-05:00`, `durationMs ≥ 59*60_000` and `overnight: false`;
    - a gap that starts on 2026-02-02 around 00:06 has `overnight: true`.
  - `getDaySummary('2026-02-05')`: `peak 6107574`, one incident, and `incomplete false`.
  - `getHourlyPattern` (`avg`): `value` is `null` for hour 3, and hour 16's value is greater than hour 8's.
  - `getKpis` over the full range, hours 0–24: `maxPeak.value 6198472` at `2026-02-06T16:01:10-05:00` and `incidentCount 3`. Over March, everything is `null` and the count is `0`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement each function on top of `getSeries`/`getIncidents`. Do not re-read raw slots where a `1d`/`1h` series gives the answer.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: coverage, day summary, hourly pattern, KPIs`.

### Task 5: Dashboard shell: state, filters, KPI cards, layout

**Files:**
- Create: `src/components/dashboard/state.ts`, `src/components/dashboard/DashboardProvider.tsx`, `src/components/dashboard/Filters.tsx`, `src/components/dashboard/KpiCards.tsx`, `src/lib/format.ts`
- Modify: `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`
- Test: `src/components/dashboard/state.test.ts`, `src/lib/format.test.ts`

**Interfaces:**
- Consumes: everything in `src/lib/data/`.
- Produces (`state.ts`, a pure reducer):
  - `interface ViewState { from: string; to: string; hourFrom: number; hourTo: number; granularity: Granularity; metric: Metric; trail: { label: string; start: number; end: number; granularity: Granularity }[] }`;
  - `initialState` (Feb 1–11, 0–24, `1d`, `peak`, empty trail);
  - `type Action = { type: 'setFilters'; patch: Partial<Pick<ViewState,'from'|'to'|'hourFrom'|'hourTo'|'granularity'|'metric'>> } | { type: 'drill'; bucket: Bucket } | { type: 'crumb'; index: number } | { type: 'focus'; start: number; end: number; granularity: Granularity }`;
  - `reducer(s, a): ViewState`;
  - `activeQuery(s): SeriesQuery`.
- Produces (`format.ts`):
  - `formatAbbrev(n: number|null): string` (`5212340 → "5.2M"`, `18647 → "18.6k"`, `null → "sin datos"`);
  - `formatBogota(ms, style: 'date'|'time'|'datetime'): string`.
- Produces (context): `useDashboard(): { state: ViewState; dispatch: (a: Action) => void }`.

- [ ] **Step 1: Write the failing tests.**
  - The `drill` action on a `1d` bucket pushes a crumb and sets `granularity` to `'1h'`, and `activeQuery` covers exactly that day. Drilling at `10s` is a no-op.
  - `crumb` with index 0 truncates the trail.
  - `setFilters` clears the trail.
  - Setting a range longer than 1 day with `granularity: '10s'` coerces it to `'1m'`.
  - The `formatAbbrev` cases above.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the reducer and formatters, then the UI:
  - **Filters:** date `from`/`to` selects limited to Feb 1–11; hour `from`/`to` selects where `hourTo > hourFrom` is enforced; granularity, with `10s` disabled for ranges over 1 day; metric selects in Spanish (Pico, Promedio, Mínimo, Cambio neto, Mayor caída).
  - **KPI cards:** the four from the spec, driven by `getKpis(activeQuery)`.
  - **Page layout** (from the spec): filters, KPIs, a main-chart placeholder, heatmap + incidents side by side, and a collapsible right chat panel placeholder. Stack on mobile.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. Then start the dev server and check in the browser that the filters change the KPI values and that there are no console errors.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: dashboard shell with filters and KPI cards`.

### Task 6: Main bar chart with zoom and drill-down

**Files:**
- Create: `src/components/dashboard/chart-options.ts`, `src/components/dashboard/MainChart.tsx`, `src/components/dashboard/Breadcrumb.tsx`
- Modify: `src/app/page.tsx`
- Test: `src/components/dashboard/chart-options.test.ts`

**Interfaces:**
- Consumes: `getSeries`, `Bucket`, `useDashboard`, `formatAbbrev`, `formatBogota`.
- Produces: `buildBarOption(buckets: Bucket[], metric: Metric): EChartsOption` (pure), and `VISIBLE_BARS = 36`.

- [ ] **Step 1: Write the failing tests** for `buildBarOption`.
  - With 11 buckets, there is no `dataZoom`, or its window covers 100%.
  - With 200 buckets, there is a slider plus an inside `dataZoom`, and the initial window spans `VISIBLE_BARS` bars.
  - Null buckets become a grey placeholder bar labeled `"sin datos"`, not a 0 bar.
  - Buckets with `incomplete` have a `decal` pattern.
  - Labels use `formatAbbrev`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - The option builder; placeholder height is the max value × 0.05, with a hatched style.
  - `MainChart`: on click, `dispatch({type:'drill', bucket})`. The tooltip shows peak, average, peak time, readings and coverage %.
  - `Breadcrumb`: `Todos › 5 feb › 17:00`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. In the browser:
  - the default view shows 11 day bars with labels;
  - Feb 8 and Feb 11 are hatched;
  - clicking Feb 5 shows its hours, and the 00–06 hours show "sin datos";
  - drilling to 10 s works, and the breadcrumb goes back;
  - `1m` over 3 days scrolls smoothly.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: main bar chart with zoom and drill-down`.

### Task 7: Heatmap and incidents table

**Files:**
- Create: `src/components/dashboard/Heatmap.tsx`, `src/components/dashboard/IncidentsTable.tsx`
- Modify: `src/components/dashboard/chart-options.ts`, `src/app/page.tsx`
- Test: `src/components/dashboard/chart-options.test.ts` (extend)

**Interfaces:**
- Consumes: `getSeries` (`1h`, `avg`), `getIncidents`, `useDashboard` (`focus` action).
- Produces: `buildHeatmapOption(buckets: Bucket[], days: string[]): EChartsOption`.

- [ ] **Step 1: Write the failing tests.**
  - `buildHeatmapOption` over the full range yields 11 × 24 cells.
  - Cells with `value: null` are rendered grey with a decal pattern and are excluded from the `visualMap` range.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - **Heatmap:** clicking a cell dispatches `focus` on that hour at `10m`. It respects the day and hour filters.
  - **Incidents table:** start, before, minimum and its time, % drop, recovery ("sin datos" when `endReason !== 'recovered'`). Clicking a row dispatches `focus` from 5 min before `start` to `recoveredAt` (or `start` + 60 min) at `10s`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. In the browser:
  - the 3 incidents are listed;
  - clicking Feb 10 jumps the chart to 15:15–16:42 at 10 s;
  - the heatmap shows the overnight gap and the Feb 8 19:00 gap as grey;
  - clicking a cell drills the chart.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: day×hour heatmap and incidents table`.

### Task 8: Chat backend: tools and provider fallback

**Files:**
- Create: `src/lib/chat/providers.ts`, `src/lib/chat/tools.ts`, `src/lib/chat/system-prompt.ts`, `src/lib/chat/answer.ts`, `src/app/api/chat/route.ts`
- Test: `src/lib/chat/providers.test.ts`, `src/lib/chat/tools.test.ts`, `src/lib/chat/answer.test.ts`

**Interfaces:**
- Consumes: `getSeries`, `getIncidents`, `getCoverage`, `getDaySummary`, `getHourlyPattern`, `dayRange`, `getDataset`.
- Produces:
  - `interface ProviderEntry { name: 'gemini'|'anthropic'|'openai'|'ollama'; modelId: string; model: LanguageModel }`;
  - `getProviderChain(env: Record<string,string|undefined>): ProviderEntry[]`;
  - `dataTools`, an object of AI SDK tools `getSeries`, `getIncidents`, `getCoverage`, `getDaySummary` and `getHourlyPattern`, all with zod inputs. Dates are `'YYYY-MM-DD'` and hours are integers 0–24. Each tool wraps a `src/lib/data` call and catches `RangeError` and the bucket cap, returning `{ error: string }`;
  - `interface TraceStep { tool: string; args: unknown; result: string }`, where `result` is JSON truncated to 600 characters;
  - `interface ChatAnswer { text: string; provider: string; model: string; trace: TraceStep[] }`;
  - `answer(messages: { role: 'user'|'assistant'; content: string }[], chain: ProviderEntry[], timeoutMs = 15000): Promise<ChatAnswer>`, which throws `AllProvidersFailedError` (it has an `errors: { provider: string; message: string }[]` field);
  - `POST /api/chat` takes `{ messages }` and returns `ChatAnswer` (200), or `{ error }` with 503 and the exact message from Review Focus 5.

- [ ] **Step 1: Write the failing tests.**
  - `getProviderChain({ ANTHROPIC_API_KEY: 'x', OLLAMA_BASE_URL: 'http://localhost:11434' })` returns names `['anthropic','ollama']`, in order. `GEMINI_MODEL` overrides the Gemini model id.
  - The `getSeries` tool with `granularity '10s'` over 2 days returns `{ error }` mentioning a coarser granularity (cap 500 buckets). With hours 18→12 it returns `{ error }`.
  - `answer`, using the AI SDK mock models (`MockLanguageModelV2`/current equivalent from `ai/test`):
    - the first model throws and the second returns text, so `provider` is the second;
    - a model that never resolves times out after `timeoutMs` (use 50 ms in the test) and falls through;
    - all fail → `AllProvidersFailedError` with one error per provider;
    - an empty chain → `AllProvidersFailedError`;
    - a mock that calls `getIncidents` yields a `trace` entry with `tool: 'getIncidents'`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - `answer` calls `generateText({ model, system, messages, tools: dataTools, stopWhen: stepCountIs(6), abortSignal: AbortSignal.timeout(timeoutMs) })` per provider, and builds `trace` from `steps`.
  - **The system prompt must say:**
    - answer in the user's language;
    - every number must come from a tool result, never computed or guessed;
    - all times are Bogota;
    - data covers 2026-02-01 06:11 → 2026-02-11 15:00, with no data 00:06–06:11 each night;
    - there are recurring nightly closing steps at ~23:00, ~23:30 and ~23:57, which are scheduled and are not incidents;
    - causes are not in the data, so offer evidence (instant vs. gradual, recovery, the same hour on other days) labeled as hypotheses;
    - politely decline questions unrelated to this data.
  - The route sets `export const maxDuration = 60`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. With a real `GOOGLE_GENERATIVE_AI_API_KEY` in `.env.local`, `curl -s localhost:3000/api/chat -H 'content-type: application/json' -d '{"messages":[{"role":"user","content":"¿Cuál fue la peor caída?"}]}'` returns text mentioning 10 feb, provider `gemini`, and a `getIncidents` trace. With the key blanked and only `OLLAMA_BASE_URL` set, it answers via `ollama`.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: chat API with data tools and provider fallback`.

### Task 9: Chat panel UI

**Files:**
- Create: `src/components/chat/ChatPanel.tsx`, `src/components/chat/MessageBubble.tsx`, `src/components/chat/Trace.tsx`, `src/components/chat/suggestions.ts`
- Modify: `src/app/page.tsx`

**Interfaces:**
- Consumes: `POST /api/chat`, `ChatAnswer`, `TraceStep`.
- Produces: `SUGGESTIONS: string[]`, exactly:
  1. "¿Cuál fue la peor caída y cuánto tardó en recuperarse?"
  2. "Compara el pico del 5 y el 10 de febrero"
  3. "¿A qué hora suele subir y bajar la disponibilidad?"
  4. "Resume el 8 de febrero"
  5. "¿Qué días o franjas no tienen datos completos?"

- [ ] **Step 1:** Implement the panel.
  - Conversation state, kept client-side; the full history is sent each turn.
  - Suggestion buttons are shown while the conversation is empty.
  - A "Pensando…" indicator.
  - On error, the 503 message is shown as an assistant bubble.
  - Under each answer, a collapsed `<details>` labeled "Cómo lo calculé", listing each trace step (tool, args, result) and a footer like "Respondido por gemini · gemini-3.5-flash-lite · 2 consultas".
  - Answers are rendered as plain text with line breaks (no markdown library).
- [ ] **Step 2:** In the browser, verify each suggestion produces an answer with a trace, and that the panel opens and closes on desktop and is full-screen on mobile width. Then stop the dev server with no keys configured and confirm the 503 message renders.
- [ ] **Step 3:** Report and ask authorization. Commit only on a yes: `feat: chat panel with suggestions and calculation trace`.

### Task 10 (stretch, only if time allows): "Ver en el gráfico"

**Files:**
- Modify: `src/lib/chat/answer.ts`, `src/components/chat/MessageBubble.tsx`, `src/components/dashboard/DashboardProvider.tsx`
- Test: `src/lib/chat/answer.test.ts` (extend)

**Interfaces:**
- Produces: `ChatAnswer.view?: { start: number; end: number; granularity: Granularity; metric?: Metric }`, derived from the last `getSeries`/`getDaySummary`/`getIncidents` call in the trace.

- [ ] **Step 1: Write the failing test.** A trace whose last call is `getSeries` with dates 2026-02-10 to 2026-02-10 and `1h` yields `view` covering that day at `1h`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement, then run again. Expected: PASS.
- [ ] **Step 3:** Add the button, which dispatches `focus`. Verify in the browser.
- [ ] **Step 4:** Report and ask authorization. Commit only on a yes: `feat: open chatbot answers in the chart`.

### Task 10b (optional): Light / dark theme toggle

Frontend task: use Playwright and the frontend-design skill. Not started; decided after the first deployment test.

**Files:**
- Create: `src/components/ThemeToggle.tsx`, `src/lib/theme.ts`
- Modify: `src/app/globals.css` (a dark value for every colour token), `src/app/layout.tsx` (a small inline script that sets the theme before the first paint, so there is no flash), `src/components/dashboard/chart-theme.ts` and the two option builders (the ECharts colours are hard-coded hex values today), `src/components/dashboard/DashboardShell.tsx` (place the toggle in the header, next to the Asistente button)
- Test: `src/lib/theme.test.ts`

**Decisions to confirm before starting:**
- A two-state toggle (light / dark). The first visit follows the system setting; once the person picks one, that choice is remembered in `localStorage` (wrapped in try/catch).
- The hatched "no data" and "incomplete" patterns, the heatmap scale and the coral accents each need a dark variant that keeps the same meaning.

**Interfaces:**
- Produces (`theme.ts`): `type Theme = 'light' | 'dark'`; `palette(theme: Theme)` returning the colours the charts use (ink, slate, line, canvas, surface, coral, coral deep, heat scale); `contrast(foreground: string, background: string): number` (WCAG ratio).

- [ ] **Step 1: Write the failing test.** Every text/background pair in `palette('light')` and `palette('dark')` has `contrast(...) >= 4.5` (3 for large text), the two palettes use different surfaces, and `palette` returns a complete object for both themes.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement the palette and tokens, then run again. Expected: PASS.
- [ ] **Step 3:** Wire the toggle and make the ECharts options take the palette. A theme change must repaint the three charts without losing the drill-down or the zoom window.
- [ ] **Step 4:** Verify in the browser: both themes on desktop and mobile, no flash on reload with a dark preference (`emulateMedia`), keyboard focus visible in both, the toggle has an accessible name, and every view (KPIs, bars, heatmap, incidents, chat) is legible.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: light and dark theme`.

### Task 10c (optional): 12-hour / 24-hour time format

Frontend task: use Playwright and the frontend-design skill. Not started; decided after the first deployment test.

**Files:**
- Create: `src/components/dashboard/TimeFormatContext.tsx` (a small context holding the preference)
- Modify: `src/lib/format.ts` (a `format` argument on `formatBogota`), `src/components/dashboard/chart-options.ts` and `heatmap-options.ts` (axis labels, tooltips, window label), `Filters.tsx` (the hour selects and the new pill), `KpiCards.tsx`, `IncidentsList.tsx`, `incident-view.ts`, `src/lib/chat/system-prompt.ts` and `src/app/api/chat/route.ts` (so the assistant also writes times in the chosen format)
- Test: `src/lib/format.test.ts` (extend), `src/components/dashboard/chart-options.test.ts` (extend)

**Decisions to confirm before starting:**
- It is a display preference, not a data filter: changing it must **not** clear the drill-down trail or the zoom window, so it does not go through the `setFilters` action.
- It sits in the filter row as one more pill ("Formato de hora": 24 h / 12 h) and is remembered in `localStorage`.
- 12-hour times are written `4:01 pm` and `12:00 am`. The "until 24:00" option of the hour filter needs a clear name in 12-hour mode (`Fin del día`), because it would otherwise look the same as the start.
- The chatbot receives the preference with each request and is told to write times that way; the tool results keep their 24-hour `YYYY-MM-DD HH:MM:SS` stamps.

**Interfaces:**
- Produces: `type TimeFormat = '24h' | '12h'`; `formatBogota(ms, style, format: TimeFormat = '24h')`; `formatHour(hour: number, format: TimeFormat): string` for the hour selects and the heatmap columns.

- [ ] **Step 1: Write the failing tests.** In 12-hour format: 00:00 is `12:00 am`, 12:00 is `12:00 pm`, 16:01:10 is `4:01 pm` (`4:01:10 pm` with seconds), 23:59 is `11:59 pm`, and `formatHour(24, '12h')` is `Fin del día`. In 24-hour format nothing changes. The bar chart axis labels and the window label follow the format.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement, then run again. Expected: PASS.
- [ ] **Step 3:** Add the context and the pill, pass the format to every place that shows a time, and add it to the chat request.
- [ ] **Step 4:** Verify in the browser: switch to 12 hours and check the filters, KPI cards, bar axis and tooltips, heatmap columns, incident list and a chatbot answer; the drill-down and zoom stay where they were; the choice survives a reload.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: 12-hour and 24-hour time format`.

### Task 10d (optional): The question box wraps long text

Frontend task: use Playwright and the frontend-design skill. Not started.

Today the question box is a single-line `<input>`: a long question scrolls sideways and the start of it disappears. (The bubble that shows a question after it is sent already wraps; this task is about the box where it is typed.)

**Files:**
- Modify: `src/components/chat/ChatPanel.tsx` (swap the `<input>` for a `<textarea>` that grows with its content)
- Create: `src/components/chat/keys.ts` (the pure rule for which key press sends)
- Test: `src/components/chat/keys.test.ts`

**Decisions to confirm before starting:**
- Enter sends and Shift+Enter adds a new line, as in most chats.
- The box grows up to about 6 lines and then scrolls inside itself, so it never pushes the conversation off the screen. After sending it goes back to one line.
- With more than one line the pill shape becomes a rounded rectangle (a full pill looks wrong on a tall box), and the send button stays aligned with the last line.
- The 1,000-character limit stays.

**Interfaces:**
- Produces (`keys.ts`): `isSendKey(event: { key: string; shiftKey: boolean; isComposing: boolean }): boolean`.

- [ ] **Step 1: Write the failing test.** `isSendKey` is true for a plain Enter; false for Shift+Enter; false for any other key; false while an input method is composing text (so Enter that confirms an accented character or a composed word does not send the message).
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement `isSendKey`, then run again. Expected: PASS.
- [ ] **Step 3:** Replace the input with the growing textarea: wrap long lines, auto-grow to the cap, reset after sending, keep the accessible name "Escribe tu pregunta", and keep the focus behaviour when the panel opens.
- [ ] **Step 4:** Verify in the browser: a long question wraps onto several lines instead of scrolling sideways; the box stops growing at the cap and scrolls inside; Shift+Enter adds a line and Enter sends; the box shrinks back after sending; it also works at mobile width and with a pasted multi-line text.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `feat: question box wraps long text`.

### Task 11: Deploy and finish the README

**Files:**
- Modify: `README.md` (sections 5 "How I used AI tools" and 6 "Running locally", plus a live link at the top)

- [ ] **Step 1:** Run `npm test && npm run test:tz && npm run build`. Expected: all pass.
- [ ] **Step 2:** Ask the user how to deploy: through the Vercel dashboard (import the GitHub repo) or through the `vercel` CLI with their login. Pushing to GitHub needs their explicit OK. The user sets the env vars in Vercel; never paste keys into chat or files.
- [ ] **Step 3:** On the deployed URL, verify that the dashboard loads, the 3 incidents appear, and a suggested question is answered by Gemini.
- [ ] **Step 4:** Finish the README:
  - **Running locally:** `npm install`, `cp .env.example .env.local`, `npm run data` (optional, since the JSON is committed), `npm run dev`, `npm test`.
  - **How I used AI tools:** the Claude Code brainstorming, plan and implementation workflow, and where AI was and wasn't trusted.
  - The deployed link.
- [ ] **Step 5:** Report and ask authorization. Commit only on a yes: `docs: deployment and usage`.

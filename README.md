# Rappi Store Availability Dashboard

An AI-powered web app built for the Rappi Makers 2026 (Intern) technical test. It has two parts:

1. **Visualization dashboard:** shows the historical availability of stores on the platform.
2. **Semantic chatbot:** answers questions about the same data shown in the dashboard.

> **Status:** design phase. The dashboard design is decided. The chatbot, tech stack and deployment are still open, and this README is updated as each decision is made.

---

## 1. Understanding the data first

Before designing any chart, I inspected all 201 CSV files to learn what they actually contain. It turned out to be different from what the brief suggests at first.

The brief describes a log of online/offline status changes. The files instead hold one aggregated time series:

| Field | Value |
|---|---|
| Metric | `synthetic_monitoring_visible_stores`: total number of stores visible on the platform, as measured by a synthetic monitor |
| Resolution | one reading every 10 seconds |
| Period | 2026-02-01 06:11 → 2026-02-11 15:00 (Colombia time, GMT-5) |
| Readings | 67,141 after deduplicating overlapping files (overlaps never had conflicting values) |
| Format | each CSV is a single wide row covering ~1 hour (one column per timestamp) |

Each store going online or offline moves this number up or down. The data is therefore the net effect of all status changes, not the individual events. There is **no per-store, per-city or per-vertical breakdown**, so the dashboard is built entirely around time.

What the data shows:

- **A strong daily cycle:** close to 0 visible stores around 06:00, a peak of ~5–6.2M in the afternoon, and a decline at night.
- **A systematic overnight gap:** almost every night there are no readings between ~00:06 and ~06:11. There are a few shorter gaps as well (most of the 19:00 hour on Feb 8, plus several 2–9 minute gaps), and Feb 11 ends at 15:00.
- **Stepped nightly closings:** every night the count drops in steps at ~23:00 (−20 to −24%), ~23:30 (−21 to −27%) and ~23:57 (−72 to −75%, down to ~0). They happen every day, so they are scheduled closings, not incidents.
- **Three genuine sudden drops:** Feb 10 at 15:20 (−72%, recovered after ~81 minutes), Feb 8 at 18:27 (−47%, followed by missing data) and Feb 5 at 21:04 (−35%).

**What we cannot claim:** which country or countries the count covers, what exactly counts as a "store" (values reach millions), and why the overnight readings are missing. The dashboard shows missing data as *no data*, never as zero stores.

## 2. Dashboard design decisions

### Main bar chart with drill-down

The first idea was a single line chart over 11 days. It would look like 11 nearly identical "mountains" and hide the differences between days, which is exactly what an operations team cares about. So the main view is a **bar chart that the user controls**:

- **Filters:** date range, hour range (e.g. only 12:00–18:00, applied to every view), **granularity** (10 s, 1 min, 10 min, 1 h, 1 day) and **metric**. A bar can represent:
  - **Peak:** the highest count in the interval;
  - **Average**;
  - **Minimum**;
  - **Net change:** last reading minus first, i.e. stores that came online minus stores that went offline;
  - **Largest drop:** the steepest fall between two consecutive readings, which is the best signal for incidents.
- **Defaults:** one bar per day, showing the daily peak. Each bar has its value printed on top (e.g. `5.2M`).
- **Click to drill down:** day → hours → 10-minute blocks → raw 10-second readings. A breadcrumb (`All › Feb 5 › 17:00`) leads back up.
- **Readable at any granularity:** the chart shows ~30–40 bars at a time and scrolls horizontally. A mini overview strip below shows the whole range and the visible window. 10-second granularity over 11 days means ~67k bars, so these controls are needed.
- **Honest gaps:** intervals with no data are drawn as empty "no data" slots, not zeros. Incomplete days or hours (Feb 11, Feb 8 at 19:00) are visually flagged, with their coverage % in the tooltip, so nobody concludes "Feb 11 was a bad day".

### Day × hour heatmap

The heatmap has 11 rows (days) and 24 columns (hours), and the color is the average number of visible stores. It shows the daily pattern, the overnight gaps and any abnormal hour in a single glance. Clicking a cell opens that hour in the main chart.

### Incident list

The incident list is a table of **sudden drops**, detected automatically:

- **Rule:** a fall of **≥ 20% within 5 minutes**, from a level of at least 500k stores, that is **also at least 20 percentage points worse than the median drop at the same time of day on the other days**.
- **Why the second condition:** the first version of the rule (only "≥ 20% in 5 minutes") flagged 31 drops, and 28 of them were the scheduled nightly closings. Comparing each drop with what normally happens at that time of day removes them without hard-coding any schedule, and leaves exactly the 3 real incidents.
- **Recovery:** the first reading that gets back to 95% of the *typical* level for that time of day (the median across the other days), not of the pre-drop level. Otherwise an evening drop would never count as recovered, because the series declines naturally at night. If a gap comes first, the table shows "no data".
- **Relapses:** a new drop that starts before the previous one recovered is part of the same incident. For example, Feb 10 15:20–16:42 is one incident, not three.
- **Columns:** start time, value before, lowest value and when it happened, % drop, and time to recovery.
- **Click a row:** the main chart jumps to that moment at 10-second resolution.

The incidents are computed once and shared with the chatbot, so the chart and the bot never disagree.

### Considered and left out

- **Weekday vs. weekend comparison:** only 3 of the 11 days fall on a weekend, which is too small a sample to support a conclusion.
- **Overlaid daily curves with a "normal day" band:** useful, but it largely overlaps with the heatmap. It is kept as an optional extra if time allows.
- **CSV export:** easy to build, but it doesn't help anyone understand the data.

## 3. Chatbot

### Who it is for

The chatbot is designed for someone in operations. It answers questions about:
- **Drops:** when, how big, and how long until recovery.
- **Comparisons:** between days or time windows.
- **Patterns:** when availability ramps up or declines, and the typical peak hour.
- **Specific values and rankings.**
- **Data quality:** gaps and incomplete days.
- **One-paragraph summaries of a day.**

**Why a drop happened:** the data does not contain causes, and the bot says so instead of inventing one. What it can offer is evidence, clearly labeled as hypotheses:
- whether the drop was instantaneous (1–2 readings) or gradual;
- whether it recovered or was followed by missing data;
- whether something similar happens at the same hour on other days.

### How it answers: LLM + deterministic tools

| Approach | Why (not) |
|---|---|
| **LLM calling query tools** ✅ | Numbers are computed by code, so they are always exact and traceable. It uses the same functions as the dashboard. |
| LLM writing SQL | Flexible, but it can produce wrong-yet-plausible queries, and every query would have to handle gaps correctly. |
| Data summary in the prompt | The LLM would do the arithmetic, which LLMs get wrong, and it can't reach 10-second detail. |
| RAG with embeddings | Text similarity search doesn't compute. "Which day had the highest peak?" needs a calculation, not a lookup. |

The brief asks for a *semantic* chatbot. Here, the semantic part is the LLM understanding the question and choosing the right tool and parameters. These are the tools:
- `getSeries`: any range, hour window, granularity and metric;
- `getIncidents`;
- `getCoverage`;
- `getDaySummary`;
- `getHourlyPattern`.

**Trust features:**
- **"How I calculated this":** every answer has a collapsible section showing the tools called, their parameters, their results, and which model answered.
- **Suggested questions:** shown when the chat opens.
- **Stretch goal:** a "Show in chart" button that applies the answer's filters to the dashboard.

### Provider fallback chain

**Anthropic (Claude) → Gemini → OpenAI → Ollama.**
- A provider is only tried if its key or URL is configured.
- The next one is used when the current one fails (error, rate limit, or timeout) before it starts answering.
- Models are configurable through environment variables.
- Ollama is a **local-only** fallback: the deployed server cannot reach a model running on my machine, but it is useful for development without spending API quota.

## 4. Tech stack and deployment

**Next.js (TypeScript) + Vercel AI SDK + Apache ECharts, deployed on Vercel as a single app.**

- **One codebase, one deployment:** the dashboard is the React UI, and the chatbot is an API route (`/api/chat`) in the same Next.js app. The two components from the brief are functional components behind one URL, not two services.
- **Vercel AI SDK:** gives one interface, including tool calling, for Google, Anthropic, OpenAI and Ollama. That turns the fallback chain into a simple loop instead of four separate integrations.
- **ECharts:** provides the features the design needs out of the box:
  - a zoom/scroll overview strip (`dataZoom`);
  - a heatmap;
  - click events for drill-down;
  - smooth rendering of tens of thousands of bars.
- **Data:** no database. A build script converts the 201 CSVs once into a compact JSON file (start timestamp + one value per 10 s, `null` for gaps). The browser and the server use that same file and the same TypeScript calculation code, so the dashboard and the chatbot can never disagree.
- **Timezone:** all times are handled explicitly in America/Bogota (GMT-5), because Vercel servers run in UTC.

Alternatives considered:
- **FastAPI + pandas + React on Railway:** two languages, two deployments, and duplicated calculation logic.
- **Streamlit:** fastest to start, but click-to-drill-down, horizontal scrolling and letting the chatbot drive the chart are awkward, and the result looks generic.

## 5. How I used AI tools

- **Claude Code (Anthropic):** used as a design partner before writing any code. It parsed and profiled the 201 CSV files (time coverage, gaps, duplicates, drop distribution), and it ran a structured brainstorming session in which it asked questions and proposed options. I made the product decisions: the metric selector, selectable granularity, click-to-drill-down, and which extra views to include. The design record lives in [`docs/superpowers/specs/2026-12-17-dashboard-design.md`](docs/superpowers/specs/2026-12-17-dashboard-design.md).

*More to be added as the build progresses.*

## 6. Running locally

*To be added.*

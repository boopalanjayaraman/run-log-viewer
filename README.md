# Run log viewer

A small local web app that opens the logs of harness runs and shows, for every model call, what was sent, what
came back, how many tokens it used and what it cost: to analyse and troubleshoot runs from the raw data.

```
python3 viewer.py [FOLDER]        # opens http://127.0.0.1:8765/ in the browser
```

Python 3.10 or later, nothing to install. Without a folder, the page asks for one. The harness repo
(`ple-harness`) must sit next to this folder: the viewer reads run logs with its reader.

## What it reads

- **Run logs** (`<run_id>.runlog.jsonl`, and the earlier `<run_id>.trace.jsonl`): the run log contract (PRD-9). The
  format and its reader live in the harness, in `ple-harness/v6/runlog/` (`FORMAT.md`, `reader.py`), beside the
  writer; the viewer has no copy of the format and no parser of its own. `run_log_source.py` loads that reader and
  turns what it reads into the viewer's `Run`.
- **Older runs**, in part (`kit_reader.py`): the competition kit's trial folders (the kit's `trajectory.json` for tool
  calls, the grade, `result.json` for times), and the harness's per-call counts log (`models.jsonl`) when there is
  one. What they do not hold is labelled "not logged", never filled in.
- **What a dev run leaves next to its log** (run log format 3): the plan records in the log itself, the copy of
  working memory (`<run_id>.memory.db`, `.state.json`, `.summary.md`) and the copy of the scripts' folder
  (`<run_id>.work/`, with `LEFT_OUT.txt`). `memory.db` is opened read-only, with a second guard (an SQLite
  authorizer) that refuses anything but reading.
- **A single file**, picked or dropped on the page: a run log, a kit `trajectory.json` or a `models.jsonl`.

## Pages

The screens follow the Claude Design in `design/`.

- **Runs:** every run in the folder with date, run id, task, harness, score, cost, calls, tokens in, time, status and
  what its log holds; search, filter by version, task, date, score and cost; sort by any column; pick two to compare;
  open a single file. **Setup** chooses the folder.
- **Run · Overview:** score and its parts, calls, tokens (cached), out (thinking), cost (checked against the run's own
  cost report to the cent), time; charts over the run (conversation size by role with folds marked, cumulative cost,
  cached share); where the money went; the ten most expensive calls; folds; what the log holds; settings and limits.
- **Run · Calls:** the call list (filter by purpose or message text, by role, by folds, cache drops, retries, size;
  sort) beside one call's detail: numbers, what the request is made of, the request rebuilt from stored messages and
  checked against the hash of what was sent, repeats of the previous call folded into one line, every message clipped
  until opened (+20, +200 lines, full view), the reply, the tool calls with what each returned, the raw records.
- **Run · Tool calls:** by tool, documents and pages read (and how often), every tool call with inputs and sizes.
- **Run · Flags:** where the money went, big conversations, large tool results, repeated reads, no progress, cache
  drops, folds, limits hit; each with its numbers and links to its calls; thresholds can be set.
- **Run · Compare:** two calls (messages lined up, changes highlighted down to the words in a changed line, the shared
  opening, the numbers); two runs side by side; free compare of any two pasted texts.
- **Run · Plan:** the plan's snapshots (plan step, send-back, each round, run end) with the plan check's result, the
  approach, the items as a checklist with each item's steps, inputs, outputs, criteria and its calls, tokens and cost;
  "what changed" between two snapshots. Runs before format 3 show the plan at run end from memory, and say so.
- **Run · Memory:** Tables (every table and view with row counts; a browser with paging, sort, a filter per column,
  search, JSON cells opened; a read-only SELECT box), Documents (each input file with its extraction and precedence;
  a document's pages with find, its tables with formulas marked, a drawing's geometry by layer with a plot, the
  records citing it), Records (by kind with quote checks; a record's versions and its source page with the quote
  highlighted, or the closest line when the quote is not found), Activity (actions and errors).
- **Run · Files:** the run folder as a tree; Markdown, text, JSON and code shown, workbooks as sheets (formulas on a
  toggle), a zip's members opened in place, anything else downloaded byte for byte; left-out files listed.
- **Missing data:** a run without these copies (a submission, an older run) opens; each new page says what is missing.
- **Full view** (own tab): one message or result with line numbers, search, go to line, copy and save.
- **Export:** a call or run as original records (`.jsonl`), the request in chat format (`.json`) or readable
  Markdown (`.md`); the call list and flags as tables (`.tsv`). **Run header:** the log file and its first and last
  records. **Settings:** theme, clip lines, fold repeats, flag thresholds (kept in the browser).

## Rules

- **Local only:** it listens on 127.0.0.1 and reads files; nothing is uploaded or sent anywhere, and the page loads
  nothing from the internet (system fonts, no external scripts).
- **Read-only:** it never changes a log file. A dropped file is read into memory (through a temporary copy, deleted at
  once, because the harness reader reads from a path).
- **Dev runs only:** never part of a competition entry.
- **No guessing:** every flag states the numbers it rests on and links to the calls behind it; data a log does not
  hold is labelled "not logged".

## Files

| file | holds |
|---|---|
| `viewer.py` | the one command: starts the server and opens the page |
| `server.py` | the local web server: routes only |
| `run_finder.py` | finds runs in the folder, lists them, loads one when opened |
| `run_log_source.py` | loads the harness's run log reader; a run log as a `Run` |
| `kit_reader.py` | older runs: kit trial folders, trajectories and counts logs |
| `run_view.py`, `call_view.py`, `log_file.py`, `export.py` | what the run page, the call page, the run header panel and exports show |
| `run_data.py`, `plan_view.py`, `plan_items.py` | what a run left next to its log; the plan's snapshots and each item's calls |
| `memory_db.py`, `memory_documents.py`, `memory_records.py` | working memory, read-only: tables and queries, documents, records |
| `run_files.py`, `xlsx_reader.py` | the run folder: tree, previews, downloads; workbooks read with the standard library |
| `summary.py`, `folds.py`, `coverage.py`, `reads.py`, `flags.py`, `compare.py`, `messages.py` | totals and charts, folds, what a log holds, documents read, flags, comparisons, message text |
| `entities/` | the data types, one per file |
| `static/` | the page: plain HTML, CSS and JavaScript modules, one per screen |
| `tests/` | offline tests on synthetic logs, written with the harness's own writer: `python3 -m unittest discover -s tests -t .` |

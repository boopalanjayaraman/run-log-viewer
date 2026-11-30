# Run log viewer

A small local web app that opens the logs of harness runs and shows, for every model call, what was sent, what
came back, how many tokens it used and what it cost: to analyse and troubleshoot runs from the raw data.

```
python3 viewer.py FOLDER [FOLDER ...]        # opens http://127.0.0.1:8765/ in the browser
```

Python 3.10 or later, nothing to install. It searches the folders for runs, so point it at the folders that hold
run output (for example a harness's `runs/` folder and the kit's `runs/` folder).

## What it reads

- **Trace files** (`<run_id>.trace.jsonl`): the full record of a run, defined in [FORMAT.md](FORMAT.md). Any
  harness or app that writes this format can be viewed.
- **Older runs**, in part: the competition kit's trial folders (tool calls and the grade) and per-call counts logs
  (`models.jsonl`). What they do not hold is shown as missing, never filled in.
- **A single file**, picked or dropped on the run list page.

## Pages

- **Runs:** every run found, with date, task, harness version, score, cost, calls and status; search, filter by task,
  version and date, sort by any column; pick two to compare.
- **Run:** totals by role (calls, tokens in and cached share, out and thinking, cost, time), the score and its parts,
  cost by token type, charts over the run (conversation size, cumulative cost, cached share, with marks where the
  conversation was cut or summarised and where files were written), flags, the call list, the tool calls and the
  documents they read.
- **Call:** exactly what was sent (rebuilt from the stored messages and checked against the hash of what was sent),
  each message with its size, repeats of the previous call folded into one line, long content clipped until opened
  (more in steps, or full with line numbers and search), the reply, and the tool calls with what each returned.
- **Compare:** two runs side by side; two calls with their messages lined up and the changes highlighted, the shared
  opening (the part a cache can reuse) and the numbers; free compare of any two pasted texts.
- **Copy and export:** copy any message, result, request, reply or table; export a call or a whole run.

## Rules

- **Local only:** it listens on 127.0.0.1 and reads files; nothing is uploaded or sent anywhere, and the page loads
  nothing from the internet.
- **Read-only:** it never changes a log file.
- **Dev runs only:** never part of a competition entry.
- **No guessing:** every flag states the numbers it rests on and links to the calls behind it.

## Files

| file | holds |
|---|---|
| `viewer.py` | the one command: starts the server and opens the page |
| `server.py` | the local web server and its JSON API |
| `run_finder.py` | finds runs in the folders, lists and loads them |
| `trace_reader.py`, `counts_reader.py`, `kit_reader.py` | the readers, one per kind of log |
| `summary.py`, `reads.py`, `flags.py`, `compare.py`, `messages.py` | totals and charts, documents read, flags, comparisons, message text |
| `entities/` | the data types, one per file |
| `static/` | the page (plain HTML, CSS and JavaScript) |
| `tests/` | offline tests on synthetic logs: `python3 -m unittest discover -s tests -t .` |

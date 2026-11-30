"""RunFinder: finds the runs in the folders given, lists them, and loads one when it is opened.

Decisions:
  - A run is a kit trial folder (its own logs and grade read together) or a trace file outside any trial folder.
  - Runs are read when first listed or opened and then kept in memory; the folders are scanned again on each
    listing, so new runs appear without a restart. A run is read again when its file changes.
  - Read-only: files are opened for reading only.
"""

import os

from counts_reader import read_counts
from entities import Run, RunHeader, RunRow
from kit_reader import is_trial, read_trial
from trace_reader import read_trace

SKIP = {".git", ".venv", "node_modules", "__pycache__"}


class RunFinder:

  def __init__(self, folders: list[str]):
    self.folders = folders
    self.paths: dict[str, str] = {}          # run id -> its file or folder
    self.loaded: dict[str, tuple[float, Run]] = {}   # path -> (time read, run)
    self.added: dict[str, Run] = {}          # runs opened from a single file sent by the page

  def rows(self) -> list[RunRow]:
    """Every run in the folders (and every file opened directly), newest first."""
    # 1. Find the runs.
    runs = [self.load(path) for path in self.scan()] + list(self.added.values())

    # 2. One row each.
    self.paths = {run.header.run_id: run.header.path for run in runs}
    rows = [row_of(run) for run in runs]
    return sorted(rows, key=lambda r: r.started, reverse=True)

  def run(self, run_id: str) -> Run | None:
    if run_id in self.added:
      return self.added[run_id]
    if run_id not in self.paths:
      self.rows()
    path = self.paths.get(run_id)
    return self.load(path) if path else None

  def add_file(self, name: str, text: str) -> Run:
    """A log file sent from the page: a trace, or else a counts log."""
    if '"record"' in text[:2000]:
      run = read_trace(text, name)
    else:
      run = Run(RunHeader(run_id="file:" + name, source="counts log", path=name), calls=read_counts(text))
      run.missing += ["requests and replies: not logged (counts log only)", "tool calls: not logged"]
    run.header.run_id = run.header.run_id or "file:" + name
    self.added[run.header.run_id] = run
    return run

  # ------------------------------------------------------------------------------------------ helpers
  def scan(self) -> list[str]:
    """Trial folders, and trace files outside them."""
    found = []
    for folder in self.folders:
      for top, dirs, files in os.walk(folder):
        # A trial folder is read whole; nothing below it is scanned.
        if is_trial(top):
          found.append(top)
          dirs[:] = []
          continue
        dirs[:] = [d for d in dirs if d not in SKIP]
        found += [os.path.join(top, f) for f in files if f.endswith(".trace.jsonl")]
    return found

  def load(self, path: str) -> Run:
    """Reads a run, or gives the copy already read if its file has not changed since."""
    changed = os.path.getmtime(path)
    if path in self.loaded and self.loaded[path][0] == changed:
      return self.loaded[path][1]
    if os.path.isdir(path):
      run = read_trial(path)
    else:
      with open(path, encoding="utf8") as f:
        run = read_trace(f.read(), path)
    self.loaded[path] = (changed, run)
    return run


def row_of(run: Run) -> RunRow:
  costs = [c.cost_usd for c in run.calls if c.cost_usd is not None]
  # A trace ends with a run_end record; older logs never have one, so their status is whether they were graded.
  if run.header.source == "trace":
    status = run.header.outcome or "no run_end record"
  else:
    status = "graded" if run.grade and run.grade.score is not None else "not graded"
  if not run.calls:
    status += ", no model calls logged"
  return RunRow(run_id=run.header.run_id, source=run.header.source, path=run.header.path,
                started=run.header.started, task=run.header.task, harness=run.header.harness or "not logged",
                score=run.grade.score if run.grade else None, cost_usd=round(sum(costs), 6) if costs else None,
                calls=len(run.calls), status=status)

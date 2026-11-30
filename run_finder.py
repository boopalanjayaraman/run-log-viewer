"""RunFinder: finds the runs in the folder given, lists them, and loads one when it is opened.

Decisions:
  - A run is a kit trial folder (its own logs and grade read together) or a run log file outside any trial folder.
  - Runs are read when first listed or opened and then kept in memory; the folder is scanned again on each listing,
    so new runs appear without a restart. A run is read again when its file changes.
  - A file that cannot be read is listed apart with its error; it never stops the listing.
  - Read-only: files are opened for reading only. The folder can be changed from the page; that changes only what
    is scanned, in memory.
"""

import datetime
import os

from entities import Run, RunList, RunRow, UnreadableFile
from kit_reader import is_trial, read_dropped_file, read_trial
from run_log_source import is_run_log, read_run_log, read_run_log_text
from summary import wall_seconds

SKIP = {".git", ".venv", "node_modules", "__pycache__"}


class RunFinder:

  def __init__(self, folders: list[str]):
    self.folders = folders
    self.paths: dict[str, str] = {}                  # run id -> its file or folder
    self.loaded: dict[str, tuple[float, Run]] = {}   # path -> (time read, run)
    self.added: dict[str, Run] = {}                  # runs opened from a single file sent by the page

  def set_folder(self, folder: str) -> None:
    """Scan this folder from now on (the page's "Change folder")."""
    if not os.path.isdir(folder):
      raise ValueError(f"not a folder: {folder}")
    self.folders = [os.path.abspath(folder)]
    self.paths = {}

  def listing(self) -> RunList:
    """Every run in the folders (and every file opened directly), newest first, and the files that failed."""
    # 1. Find the runs and read each (from memory when unchanged); a run is found again by the path scanned (its
    #    trial folder, or its file), so it is always read the same way.
    runs, unreadable, paths = [], [], {}
    for path in self.scan():
      try:
        run = self.load(path)
      except Exception as exc:  # pylint: disable=broad-except
        unreadable.append(UnreadableFile(path=path, error=f"{type(exc).__name__}: {exc}"))
        continue
      runs.append(run)
      paths[run.header.run_id] = path
    runs += list(self.added.values())

    # 2. One row each.
    self.paths = paths
    rows = sorted((row_of(run) for run in runs), key=lambda r: r.started, reverse=True)
    now = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    return RunList(folders=self.folders, scanned_at=now, rows=rows, unreadable=unreadable)

  def run(self, run_id: str) -> Run | None:
    if run_id in self.added:
      return self.added[run_id]
    if run_id not in self.paths:
      self.listing()
    path = self.paths.get(run_id)
    return self.load(path) if path else None

  def add_file(self, name: str, text: str) -> Run:
    """A log file sent from the page, kept in memory only: a run log (its records have "record"), else an older
    log (a kit trajectory or a counts log)."""
    if '"record"' in text[:2000]:
      run = read_run_log_text(name, text)
    else:
      run = read_dropped_file(name, text)
    self.added[run.header.run_id] = run
    return run

  # ------------------------------------------------------------------------------------------ helpers
  def scan(self) -> list[str]:
    """Trial folders, and run log files outside them."""
    found = []
    for folder in self.folders:
      for top, dirs, files in os.walk(folder):
        # A trial folder is read whole; nothing below it is scanned.
        if is_trial(top):
          found.append(top)
          dirs[:] = []
          continue
        dirs[:] = sorted(d for d in dirs if d not in SKIP)
        found += [os.path.join(top, f) for f in sorted(files) if is_run_log(f)]
    return found

  def load(self, path: str) -> Run:
    """Reads a run, or gives the copy already read if its file has not changed since."""
    changed = os.path.getmtime(path)
    if path in self.loaded and self.loaded[path][0] == changed:
      return self.loaded[path][1]
    run = read_trial(path) if os.path.isdir(path) else read_run_log(path)
    self.loaded[path] = (changed, run)
    return run


def row_of(run: Run) -> RunRow:
  """A run's row in the list."""
  # 1. The numbers, None where not logged.
  costs = [c.cost_usd for c in run.calls if c.cost_usd is not None]
  tokens = sum(c.input_tokens for c in run.calls) if run.calls else None

  # 2. Status: a run log without its last record was cut short; otherwise, whether it was graded.
  if run.header.source.startswith("run log") and not run.has_run_end:
    status = "cut short"
  elif run.grade and run.grade.score is not None:
    status = "graded"
  else:
    status = "not graded"

  return RunRow(run_id=run.header.run_id, source=run.header.source, path=run.header.path,
                started=run.header.started, task=run.header.task, harness=run.header.harness or "not logged",
                score=run.grade.score if run.grade else None, cost_usd=round(sum(costs), 6) if costs else None,
                calls=len(run.calls), input_tokens=tokens, seconds=wall_seconds(run), status=status,
                coverage=coverage_of(run))


def coverage_of(run: Run) -> str:
  """What the run's log holds, in a few words."""
  if run.header.source.startswith("run log"):
    return "full" if run.header.content_logged else "numbers only"
  if run.calls and run.tools:
    return "kit trajectory + call numbers"
  if run.calls:
    return "call numbers only"
  return "kit trajectory"

"""What a dev run leaves next to its log (Run log contract): the copy of working memory (<run id>.memory.db,
.state.json, .summary.md) and the copy of the scripts' folder (<run id>.work/). Where each is, and what is missing.
"""

import datetime
import os

from entities import Run, RunDataInfo
from memory_db import count
from run_files import left_out


def log_folder(run: Run) -> str:
  """The folder holding the run log ("" for a run read without one)."""
  if not run.header.source.startswith("run log") or run.raw_text is not None:
    return ""
  return os.path.dirname(os.path.abspath(run.header.path))


def memory_path(run: Run) -> str:
  """The memory copy next to the log ("" when there is none)."""
  folder = log_folder(run)
  path = os.path.join(folder, f"{run.header.run_id}.memory.db") if folder else ""
  return path if path and os.path.isfile(path) else ""


def work_folder(run: Run) -> str:
  """The scripts' folder copy next to the log ("" when there is none)."""
  folder = log_folder(run)
  path = os.path.join(folder, f"{run.header.run_id}.work") if folder else ""
  return path if path and os.path.isdir(path) else ""


def run_data_info(run: Run) -> RunDataInfo:
  """Where the run's data is, the counts for the tabs, and what is missing and why."""
  # 1. The files.
  memory, work = memory_path(run), work_folder(run)
  info = RunDataInfo(run_folder=run.run_folder, memory_path=memory, work_folder=work,
                     memory_bytes=os.path.getsize(memory) if memory else None,
                     memory_copied_at=file_time(memory) if memory else "", left_out=left_out(work))

  # 2. The counts, read from memory.
  if memory:
    info.counts = {
        "tables": count(memory, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('table', 'view') "
                        "AND name NOT LIKE 'sqlite_%'"),
        "documents": count(memory, "SELECT COUNT(*) AS n FROM documents"),
        "records": count(memory, "SELECT COUNT(*) AS n FROM records WHERE current = 1"),
        "activity": count(memory, "SELECT (SELECT COUNT(*) FROM actions) + (SELECT COUNT(*) FROM errors) AS n"),
        "plan items": count(memory, "SELECT COUNT(*) AS n FROM plan_items"),
    }

  # 3. The plan records in the log (format 3): their count, and the latest one's items.
  if run.plans:
    info.counts["plan records"] = len(run.plans)
    info.counts["plan items"] = len(run.plans[-1].items) or sum(run.plans[-1].counts.values())

  # 4. What is missing, and why.
  why = why_missing(run)
  if not memory:
    info.missing.append(f"the memory copy (memory.db, state.json, summary.md): {why}")
  if not work:
    info.missing.append(f"the scripts' folder copy (<run id>.work/): {why}")
  return info


def why_missing(run: Run) -> str:
  """Why a run has no copies next to its log, as far as its log says."""
  if not run.header.source.startswith("run log"):
    return "an older run, from before this logging"
  if run.raw_text is not None:
    return "a log file opened on its own: the files next to it were not opened"
  if not run.header.content_logged:
    return "a run without the content switch (a submission build), where copying is switched off"
  return "not next to this run's log (the harness that wrote it did not copy it)"


def file_time(path: str) -> str:
  stamp = os.path.getmtime(path)
  return datetime.datetime.fromtimestamp(stamp).astimezone().isoformat(timespec="seconds")

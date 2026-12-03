"""Reads a run log (the run log contract, PRD-9) with the harness's own reader, into the viewer's Run.

Decisions:
  - The format and its reader live in the harness (ple-harness/v6/runlog), beside the writer, because the
    competition image keeps only the entry folder. The viewer has no copy of the format and no parser of its own;
    it finds the reader at one place, RUNLOG_FOLDER below.
  - The runlog package is loaded from its folder under its own name, without putting the harness folder on the
    import path, so the harness's other modules (its entities, models ...) can never shadow the viewer's.
  - The harness reader reads from a path only, so a file dropped on the page is copied to a temporary file, read,
    and the copy deleted at once. Log files themselves are only ever opened for reading.
  - Files written by tools are not in the format yet, so they are shown as not logged, never guessed from tool names.
"""

import importlib
import importlib.util
import os
import sys
import tempfile
from types import ModuleType
from typing import Any

from entities import Call, CostCheck, Grade, PlanSnapshot, Run, RunHeader, ToolUse
from messages import run_chars_per_token
from plan_items import plan_item

VIEWER_FOLDER = os.path.dirname(os.path.abspath(__file__))
# Where the run log contract lives: the harness repo next to this one.
RUNLOG_FOLDER = os.path.normpath(os.path.join(VIEWER_FOLDER, "..", "ple-harness", "v6", "runlog"))
# A run log's file name ends with one of these (version 2; version 1, the earlier v6 trace).
LOG_ENDINGS = (".runlog.jsonl", ".trace.jsonl")


def load_reader() -> ModuleType:
  """The harness's run log reader (runlog/reader.py), loaded once."""
  # 1. Already loaded.
  if "runlog.reader" in sys.modules:
    return sys.modules["runlog.reader"]

  # 2. The package, from its folder, under the name "runlog".
  init = os.path.join(RUNLOG_FOLDER, "__init__.py")
  if not os.path.isfile(init):
    raise RuntimeError(f"the run log reader was not found at {RUNLOG_FOLDER} (the harness repo, ple-harness, is "
                       "expected next to this folder)")
  spec = importlib.util.spec_from_file_location("runlog", init, submodule_search_locations=[RUNLOG_FOLDER])
  package = importlib.util.module_from_spec(spec)
  sys.modules["runlog"] = package
  spec.loader.exec_module(package)

  # 3. Its reader module.
  return importlib.import_module("runlog.reader")


def is_run_log(name: str) -> bool:
  return name.endswith(LOG_ENDINGS)


def read_run_log(path: str) -> Run:
  """A run log file on disk, as a Run; its folder is where the run left its other files."""
  contents = load_reader().read_log(path)
  run = to_run(contents, path)
  run.files_read.append(path)
  run.run_folder = os.path.dirname(os.path.abspath(path))
  return run


def read_run_log_text(name: str, text: str) -> Run:
  """A run log sent from the page (dropped or picked), as a Run: read through a temporary copy (see Decisions)."""
  # 1. A temporary copy, read, then deleted.
  with tempfile.TemporaryDirectory() as folder:
    copy = os.path.join(folder, "dropped.jsonl")
    with open(copy, "w", encoding="utf8") as f:
      f.write(text)
    contents = load_reader().read_log(copy)

  # 2. The run, holding the text for exports (there is no file to read again).
  run = to_run(contents, name)
  run.raw_text = text
  return run


def to_run(contents: Any, path: str) -> Run:
  """The harness reader's RunLogContents as the viewer's Run."""
  # 1. The header, from run_start and run_end.
  version = contents.format_version or 1
  header = RunHeader(run_id=contents.run_id or "file:" + path, source=f"run log v{version}", path=path)
  if contents.start:
    header.task = contents.start.task or ""
    header.harness = contents.start.harness or ""
    header.model = contents.start.model or ""
    header.started = contents.start.time or ""
    header.settings = contents.start.settings or {}
    header.limits = contents.start.limits or {}
  if contents.end:
    header.outcome = contents.end.outcome or ""
    header.ended = contents.end.time or ""
  run = Run(header, messages=contents.messages, tool_lists=contents.tool_lists, has_run_end=contents.end is not None)

  # 2. The model calls, with the cuts made to each request (context_build records) as fold notes.
  cuts = cut_notes(contents.builds)
  seq_by_call_id = {}
  for record in contents.calls:
    run.calls.append(to_call(record, cuts.get(record.call_id, "")))
    seq_by_call_id[record.call_id] = record.seq

  # 3. Content is there when the run start says so (version 2), or when any call lists its messages (version 1).
  if contents.start and version >= 2:
    header.content_logged = bool(contents.start.content_logged)
  else:
    header.content_logged = any(call.message_ids for call in run.calls)

  # 4. The tool calls, linked to the model call that asked for them.
  for record in contents.tools:
    seq = seq_by_call_id.get(record.call_id)
    run.tools.append(to_tool_use(record, len(run.tools) + 1, seq, header.content_logged))

  # 5. The grade, and the run's own cost report (the run_end totals) to check the viewer's total against.
  if contents.graded:
    run.grade = Grade(score=contents.graded.score, parts=dict(contents.graded.parts or {}), source="graded record")
  if contents.end and contents.end.cost_usd is not None:
    run.cost_report = CostCheck(report_usd=contents.end.cost_usd, source="run_end record")

  # 6. The plan records (format 3), as snapshots.
  run.plans = [plan_snapshot(record) for record in getattr(contents, "plans", [])]

  # 7. What the log does not hold, and this run's characters per token (for message sizes).
  run.missing += missing_from(contents, header, version)
  run.chars_per_token = run_chars_per_token(run)
  return run


def to_call(record: Any, fold_note: str) -> Call:
  """One model_call record as a Call; a request or reply not logged stays None."""
  label = f"{record.purpose} {record.role}".lower()
  return Call(
      seq=record.seq, role=record.role or "", purpose=record.purpose or "", call_id=record.call_id,
      start_time=record.start_time or None, end_time=record.end_time or None, duration_s=record.duration_s,
      input_tokens=record.input_tokens or 0, cached_tokens=record.cached_tokens or 0,
      output_tokens=record.output_tokens or 0, thinking_tokens=record.thinking_tokens, cost_usd=record.cost_usd,
      retries=record.retries, outcome=record.outcome or "", fold_before=fold_note,
      step_kind=getattr(record, "step_kind", "") or "", plan_item=getattr(record, "plan_item", "") or "",
      round=getattr(record, "round", None) if version_has_stretch(record) else None,
      is_summary="fold" in label or "summary" in label,
      message_ids=list(record.message_ids) if record.message_ids else None, tools_id=record.tools_id or "",
      request_sha256=record.request_sha256 or "", reply=record.reply or None, raw_usage=record.raw_usage or None)


def version_has_stretch(record: Any) -> bool:
  """Whether a model call names its stretch (format 3 writes step_kind on every call)."""
  return bool(getattr(record, "step_kind", ""))


def plan_snapshot(record: Any) -> PlanSnapshot:
  """A plan record as a snapshot: the check, the approach and the items (dev runs), the counts (always)."""
  problems = list(record.problems or [])
  if not problems and record.problem_count:
    problems = [f"{record.problem_count} problems (their wording is not logged in a run without content)"]
  items = [plan_item(item) for item in record.items or []]
  return PlanSnapshot(event=record.event or "", source="plan record", check_passed=record.check_passed,
                      check_problems=problems, approach=record.approach or None, items=items,
                      counts=dict(record.counts or {}))


def to_tool_use(record: Any, index: int, call_seq: int | None, content_logged: bool) -> ToolUse:
  """One tool_call record as a ToolUse; files written are not in the format, so wrote_file stays None.

  Inputs are logged whenever content is (empty inputs, {}, included); without content they are not logged."""
  full, returned = record.result_chars, record.returned_chars
  return ToolUse(
      index=index, name=record.tool or "", arguments=record.inputs if content_logged else None, call_seq=call_seq,
      duration_s=record.duration_s, outcome=record.outcome or "", result_chars=full, returned_chars=returned,
      clipped=(returned < full) if full is not None and returned is not None else None,
      message_id=record.returned_message_id or "", artifact_path=record.artifact_path or "")


def cut_notes(builds: list) -> dict[str, str]:
  """Per model call id: a note of what was cut from its request, and why (empty builds give no note)."""
  notes = {}
  for build in builds:
    if not build.cuts:
      continue
    # One line per cut: kind, target, size and reason, as logged.
    parts = [f"{cut.kind} {cut.target} ({cut.chars:,} chars): {cut.reason}" for cut in build.cuts]
    notes[build.call_id] = "; ".join(parts)
  return notes


def missing_from(contents: Any, header: RunHeader, version: int) -> list[str]:
  """What a run log does not hold, in words."""
  missing = []
  if not header.content_logged:
    missing.append("requests, replies and messages: not logged (a run without the content switch)")
  if contents.end is None:
    missing.append("no run_end record: the run was cut short or is still running")
  elif contents.end.cost_usd is None:
    missing.append("run totals: not in this log's run_end record (format version 1)")
  if contents.unreadable_lines:
    missing.append(f"{contents.unreadable_lines} line(s) could not be read")
  if version < 2:
    missing.append("notes of cuts before each call: not kept when reading format version 1")
  missing.append("files written by tools: not logged (not in the run log format yet)")
  return missing

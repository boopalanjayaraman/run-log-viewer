"""What the run page shows, numbers only: the header, totals, charts, folds, flags and lists. No message content is
sent here; it is loaded when a call is opened."""

import dataclasses
from typing import Any

from coverage import log_holdings
from entities import Run, RunPage, ToolUse
from flags import DEFAULTS, find_flags
from folds import fold_rows
from reads import documents_read
from summary import cost_by_token_type, cost_check, series, totals, wall_seconds

# Call fields left out of the run page: content, loaded only when a call is opened.
CONTENT_FIELDS = ("message_ids", "reply", "raw_usage")


def run_page(run: Run, limits: dict[str, float]) -> RunPage:
  """The run page's data, with the flags computed at the sizes given (the defaults for any not given)."""
  # 1. Totals and charts.
  overall, roles = totals(run)
  flag_limits = {**DEFAULTS, **limits}

  # 2. Each call's numbers, and whether its request was logged.
  calls = []
  for call in run.calls:
    numbers: dict[str, Any] = {k: v for k, v in dataclasses.asdict(call).items() if k not in CONTENT_FIELDS}
    numbers["request_logged"] = call.message_ids is not None
    calls.append(numbers)

  # 3. Tool calls without their result text.
  tools = [dataclasses.replace(t, result_text=None) for t in run.tools]

  return RunPage(header=run.header, grade=run.grade, totals=overall, roles=roles, cost_split=cost_by_token_type(run),
                 cost_check=cost_check(run), has_run_end=run.has_run_end, missing=run.missing,
                 holdings=log_holdings(run), series=series(run), folds=fold_rows(run), calls=calls,
                 tools=tools, documents=documents_read(run), flags=find_flags(run, flag_limits),
                 flag_limits=flag_limits, wall_seconds=wall_seconds(run),
                 files_written_logged=files_written_logged(run.tools), chars_per_token=run.chars_per_token)


def files_written_logged(tools: list[ToolUse]) -> bool:
  return bool(tools) and all(t.wrote_file is not None for t in tools)

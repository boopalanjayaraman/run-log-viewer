"""Run: everything read about one run."""

from dataclasses import dataclass, field
from typing import Any

from .call import Call
from .cost_check import CostCheck
from .grade import Grade
from .run_header import RunHeader
from .tool_use import ToolUse


@dataclass
class Run:
  header: RunHeader
  calls: list[Call] = field(default_factory=list)
  tools: list[ToolUse] = field(default_factory=list)
  messages: dict[str, dict[str, Any]] = field(default_factory=dict)      # message id -> message
  tool_lists: dict[str, list[Any]] = field(default_factory=dict)         # tools id -> tool definitions
  grade: Grade | None = None
  cost_report: CostCheck | None = None    # the run's own cost report, to check the totals against
  has_run_end: bool = False               # whether the log has its last record
  files_read: list[str] = field(default_factory=list)                    # every file this run was read from
  raw_text: str | None = None             # a dropped file's text (files on disk are read again when needed)
  missing: list[str] = field(default_factory=list)                       # what the logs do not hold

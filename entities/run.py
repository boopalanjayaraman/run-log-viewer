"""Run: everything read about one run."""

from dataclasses import dataclass, field
from typing import Any

from .call import Call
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
  lines: dict[str, str] = field(default_factory=dict)                    # call id -> its record, as written
  grade: Grade | None = None
  missing: list[str] = field(default_factory=list)                       # what the logs do not hold

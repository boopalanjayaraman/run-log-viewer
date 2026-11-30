"""CallDetail: one call in full: what was sent (rebuilt and checked), what came back, its tool calls."""

from dataclasses import dataclass, field
from typing import Any

from .call import Call
from .message_view import MessageView
from .size_check import SizeCheck
from .tool_use import ToolUse


@dataclass
class CallDetail:
  call: Call
  missing: list[str] = field(default_factory=list)
  messages: list[MessageView] | None = None           # None: the request was not logged
  request_matches_sent: bool | None = None            # None: no hash logged to check against
  tools_offered: list[dict[str, Any]] = field(default_factory=list)
  size: SizeCheck | None = None
  tool_uses: list[ToolUse] = field(default_factory=list)
  returned_texts: dict[int, str] = field(default_factory=dict)   # tool call index -> what the model got back

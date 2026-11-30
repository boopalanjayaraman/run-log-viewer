"""ToolUse: one tool call the model made, with its inputs and result sizes."""

from dataclasses import dataclass
from typing import Any


@dataclass
class ToolUse:
  index: int                         # its number in the run, from 1
  name: str
  arguments: Any
  call_seq: int | None = None        # the model call that asked for it (None: not logged)
  start_time: str | None = None
  duration_s: float | None = None
  result_chars: int | None = None    # the full result's size
  returned_chars: int | None = None  # what the model got back (None: not logged)
  clipped: bool | None = None
  message_id: str = ""               # the stored message holding what the model got back
  result_text: str | None = None     # the result itself, when a log holds it outside the messages (kit trajectory)
  wrote_file: str = ""

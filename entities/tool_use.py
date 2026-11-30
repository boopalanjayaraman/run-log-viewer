"""ToolUse: one tool call the model made, with its inputs and result sizes."""

from dataclasses import dataclass
from typing import Any


@dataclass
class ToolUse:
  index: int                         # its number in the run, from 1
  name: str
  arguments: Any                     # the inputs (None: not logged)
  call_seq: int | None = None        # the model call that asked for it (None: not logged)
  step: int | None = None            # the kit trajectory's step number (older runs only)
  start_time: str | None = None
  duration_s: float | None = None
  outcome: str = ""                  # "ok" or "error" ("" when not logged)
  result_chars: int | None = None    # the full result's size
  returned_chars: int | None = None  # what the model got back (None: not logged)
  clipped: bool | None = None        # whether less was returned than the full result (None: not logged)
  message_id: str = ""               # the stored message holding what the model got back
  result_text: str | None = None     # the result itself, when a log holds it outside the messages (kit trajectory)
  artifact_path: str = ""            # where the harness saved the full result ("" when not saved)
  wrote_file: str | None = None      # the file it wrote; None: files written are not logged

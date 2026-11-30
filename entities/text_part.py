"""TextPart: one piece of a call's content in full (a message, the reply, a tool result, the tools offered), for the
full view."""

from dataclasses import dataclass
from typing import Any


@dataclass
class TextPart:
  title: str                      # e.g. "Tool result · read_document · msg 37"
  text: str                       # as plain text
  original: Any                   # as stored (a message, the reply, the tool list); None when there is no record
  sent_chars: int                 # what was sent to (or returned from) the model
  full_chars: int | None          # a tool result's full size, when larger than what was sent (None otherwise)
  note: str = ""                  # e.g. "the full result is not in the log"

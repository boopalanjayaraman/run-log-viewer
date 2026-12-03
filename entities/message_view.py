"""MessageView: one message of a request, as the call page shows it."""

from dataclasses import dataclass
from typing import Any


@dataclass
class MessageView:
  index: int                      # its place in the request, from 1
  message_id: str
  role: str                       # system, user, assistant, tool
  title: str                      # e.g. "Instructions", "tool call: read_document", "tool result: read_document"
  text: str                       # its content as plain text
  original: dict[str, Any]        # the message exactly as stored
  thinking: str                   # the thinking text an assistant message carries back ("" when none)
  chars: int                      # text and thinking
  approx_tokens: int              # chars / the run's characters per token, always shown with "≈"
  same_as_call: int | None        # the previous call also sent it (its seq), or None
  full_chars: int | None          # a tool result: the full result's size, when larger than what was sent

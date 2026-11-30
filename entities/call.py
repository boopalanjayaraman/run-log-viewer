"""Call: one model call, as logged. Fields a log does not hold stay None and are shown as missing."""

from dataclasses import dataclass, field
from typing import Any


@dataclass
class Call:
  seq: int                                  # the call's number in the run, from 1
  role: str = ""                            # the role or phase making the call
  purpose: str = ""                         # why it was made
  call_id: str | None = None
  start_time: str | None = None
  end_time: str | None = None
  duration_s: float | None = None
  input_tokens: int = 0                     # cached ones included
  cached_tokens: int = 0
  output_tokens: int = 0                    # thinking included
  thinking_tokens: int | None = None
  cost_usd: float | None = None
  retries: int | None = None
  outcome: str = ""
  fold_before: str = ""                     # a note when the conversation was cut or summarised before this call
  is_summary: bool = False                  # the call itself summarised older steps
  message_ids: list[str] | None = None      # the messages sent (None: the request was not logged)
  tools_id: str = ""
  request_sha256: str = ""
  request_settings: dict[str, Any] = field(default_factory=dict)
  reply: dict[str, Any] | None = None       # text, tool_calls, finish_reason (None: not logged)
  raw_usage: dict[str, Any] | None = None

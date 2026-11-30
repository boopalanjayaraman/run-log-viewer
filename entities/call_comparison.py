"""CallComparison: two calls side by side: numbers, shared opening, messages lined up."""

from dataclasses import dataclass, field

from .call_numbers import CallNumbers
from .message_pair import MessagePair


@dataclass
class CallComparison:
  a: CallNumbers
  b: CallNumbers
  missing: str = ""                                   # "" when both requests were logged
  shared_opening_chars: int = 0                       # of the two requests' exact text
  shared_opening_tokens_approx: int = 0
  first_difference: int | None = None                 # the first message that differs (None: identical)
  tools_same: bool | None = None                      # the same tools offered (None: not logged)
  messages: list[MessagePair] = field(default_factory=list)

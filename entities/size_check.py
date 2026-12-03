"""SizeCheck: a request's message sizes against the logged input tokens, and what the request is made of."""

from dataclasses import dataclass


@dataclass
class SizeCheck:
  chars: int                      # messages (thinking included) and tools offered, characters
  approx_tokens: int              # chars / chars_per_token
  chars_per_token: float          # the run's own ratio (4 when the run gives none)
  thinking_chars: int             # thinking text sent back, within chars
  logged_input_tokens: int
  instructions_chars: int         # system messages
  tools_chars: int                # the tool definitions offered
  unchanged_chars: int            # other messages also sent by the previous call
  new_chars: int                  # messages new in this call
  previous_seq: int | None        # the previous call with a logged request

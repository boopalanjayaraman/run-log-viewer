"""CallNumbers: one call's numbers, for comparing two calls."""

from dataclasses import dataclass


@dataclass
class CallNumbers:
  run_id: str
  seq: int
  purpose: str
  input_tokens: int
  cached_tokens: int
  cached_share: float | None
  output_tokens: int
  cost_usd: float | None
  duration_s: float | None

"""ChartPoint: one call's values for the charts over the run."""

from dataclasses import dataclass


@dataclass
class ChartPoint:
  seq: int
  role: str
  input_tokens: int
  cost_usd: float | None
  cost_cum: float                 # the run's cost up to and including this call
  cached_share: float | None      # cached / input (None when there was no input)
  fold: bool                      # the conversation was cut or summarised before this call, or the call summarised
  is_summary: bool
  files_written: list[str] | None # None: files written are not logged

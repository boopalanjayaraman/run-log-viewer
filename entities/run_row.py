"""RunRow: one run in the run list."""

from dataclasses import dataclass


@dataclass
class RunRow:
  run_id: str
  source: str
  path: str
  started: str
  task: str
  harness: str
  score: float | None
  cost_usd: float | None          # None: no cost logged
  calls: int
  input_tokens: int | None        # None: no model calls logged
  seconds: float | None           # start to end (None: not logged)
  status: str                     # "graded", "not graded" or "cut short"
  coverage: str                   # what the log holds: "full", "numbers only", "kit trajectory + call numbers" ...

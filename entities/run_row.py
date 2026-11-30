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
  cost_usd: float | None
  calls: int
  status: str

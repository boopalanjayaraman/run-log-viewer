"""CostCheck: the run's own cost report, and whether the viewer's total matches it to the cent."""

from dataclasses import dataclass


@dataclass
class CostCheck:
  report_usd: float               # the cost the run reported
  source: str                     # where that report was read ("run_end record", or a summary.json path)
  logged_usd: float = 0.0         # the sum of the calls' costs, as the viewer shows it
  matches: bool = False           # equal to the cent

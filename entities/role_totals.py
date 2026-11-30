"""RoleTotals: the totals of a run's calls, for one role or for the whole run."""

from dataclasses import dataclass


@dataclass
class RoleTotals:
  role: str
  calls: int = 0              # calls answered
  refused: int = 0            # calls with no answer (cost or time limit, rejection)
  input_tokens: int = 0
  cached_tokens: int = 0
  output_tokens: int = 0
  thinking_tokens: int = 0
  cost_usd: float = 0.0
  seconds: float = 0.0

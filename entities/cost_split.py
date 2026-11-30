"""CostSplit: a run's cost by token type, from the prices in its run header."""

from dataclasses import dataclass


@dataclass
class CostSplit:
  uncached_input_usd: float
  cached_input_usd: float
  output_usd: float               # thinking included

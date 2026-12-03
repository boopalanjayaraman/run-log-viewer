"""RunPage: what the run page shows: header, totals, charts, flags and lists (numbers only, no content)."""

from dataclasses import dataclass
from typing import Any

from .chart_point import ChartPoint
from .cost_check import CostCheck
from .cost_split import CostSplit
from .document_read import DocumentRead
from .flag import Flag
from .fold_row import FoldRow
from .grade import Grade
from .log_holding import LogHolding
from .role_totals import RoleTotals
from .run_header import RunHeader
from .tool_use import ToolUse


@dataclass
class RunPage:
  header: RunHeader
  grade: Grade | None
  totals: RoleTotals
  roles: list[RoleTotals]
  cost_split: CostSplit | None
  cost_check: CostCheck | None
  has_run_end: bool
  missing: list[str]
  holdings: list[LogHolding]
  series: list[ChartPoint]
  folds: list[FoldRow]
  calls: list[dict[str, Any]]     # each call's numbers (the Call fields without request and reply)
  tools: list[ToolUse]            # sizes and inputs, without result text
  documents: list[DocumentRead]
  flags: list[Flag]
  flag_limits: dict[str, float]
  wall_seconds: float | None      # start to end (None: not logged)
  files_written_logged: bool = False
  chars_per_token: float | None = None    # this run's characters per logged input token (None: no content logged)

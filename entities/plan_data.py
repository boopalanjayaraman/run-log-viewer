"""PlanData: the Plan page: the plan's snapshots, oldest first, and what is not logged."""

from dataclasses import dataclass, field

from .plan_snapshot import PlanSnapshot


@dataclass
class PlanData:
  snapshots: list[PlanSnapshot] = field(default_factory=list)
  item_calls_logged: bool = False         # whether model calls name the plan item they worked on
  item_calls: dict[str, list[int]] = field(default_factory=dict)   # plan item id -> the calls (seq) of its stretches
  missing: list[str] = field(default_factory=list)

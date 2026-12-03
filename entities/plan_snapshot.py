"""PlanSnapshot: the plan as it stood at one point of the run."""

from dataclasses import dataclass, field

from .plan_item import PlanItem


@dataclass
class PlanSnapshot:
  event: str                              # "plan step", "send-back", "round N", "run end"
  source: str                             # where it was read: "plan record", or "memory.db at run end"
  check_passed: bool | None = None        # None: the plan check's result is not logged
  check_problems: list[str] = field(default_factory=list)
  approach: str | None = None             # None: no approach recorded
  counts: dict[str, int] = field(default_factory=dict)   # items by "kind status" (a run without content: only these)
  items: list[PlanItem] = field(default_factory=list)

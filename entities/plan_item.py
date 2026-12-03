"""PlanItem: one item of the plan, as a snapshot holds it."""

from dataclasses import dataclass, field


@dataclass
class PlanItem:
  id: str
  kind: str                               # plan (the approach), work, review, fix
  goal: str
  status: str                             # pending, in progress, done, blocked
  priority: int | None = None
  round: int | None = None
  work_item: str = ""
  serves: list[str] = field(default_factory=list)
  steps: list[str] = field(default_factory=list)
  inputs: list[str] = field(default_factory=list)
  outputs: list[str] = field(default_factory=list)
  depends_on: list[str] = field(default_factory=list)
  criteria: list[str] = field(default_factory=list)
  note: str = ""

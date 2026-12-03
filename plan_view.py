"""The plan the model made, as snapshots, and the calls each plan item took.

Decisions:
  - The snapshots are the run log's plan records (format 3: after the plan step, a send-back, each round, the run's
    end), with the plan check's result. A log without them (an older format) shows one snapshot, the plan at run end
    from the memory copy's plan_items, and says the rest is not logged.
  - An item's calls are the model calls whose stretch names it (format 3); they are not guessed for older runs.
  - The approach is the plan item of kind "plan" (its text); a plan without one has no approach recorded.
"""

from entities import PlanData, PlanSnapshot, Run
from memory_db import select
from plan_items import plan_item


def plan_data(run: Run, memory: str) -> PlanData:
  """The plan's snapshots, each item's calls, and what is not logged."""
  data = PlanData()

  # 1. Each item's calls, from the stretch every model call names (format 3).
  data.item_calls_logged = any(call.step_kind for call in run.calls)
  for call in run.calls:
    if call.plan_item:
      data.item_calls.setdefault(call.plan_item, []).append(call.seq)
  if not data.item_calls_logged:
    data.missing.append("which model calls worked on each item: not logged (model calls name their plan item from "
                        "run log format 3)")

  # 2. The snapshots: the log's plan records.
  if run.plans:
    data.snapshots = run.plans
    if not run.header.content_logged:
      data.missing.append("the approach, the check's problems and the items: not logged in a run without content "
                          "(counts only)")
    return data

  # 3. Without plan records: the plan at run end, from memory.
  data.missing.append("the plan at each step (plan step, send-back, each round) and the plan check's result: not in "
                      "this run log (plan records are written from run log format 3)")
  if not memory:
    data.missing.append("the plan at run end: no memory copy next to this run's log")
    return data
  snapshot = PlanSnapshot(event="run end", source="memory.db at run end")
  for row in select(memory, "SELECT * FROM plan_items ORDER BY seq"):
    item = plan_item(row)
    if item.kind == "plan":
      snapshot.approach = item.goal
    else:
      snapshot.items.append(item)
  data.snapshots.append(snapshot)
  return data

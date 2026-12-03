"""A plan item, as the viewer shows it, from either place it is stored: a plan record's item (the harness's own item,
every field, lists as lists) or a row of memory.db's plan_items (list fields as JSON text)."""

import json
from typing import Any

from entities import PlanItem


def as_list(value: Any) -> list[str]:
  """A list field as a list of texts: JSON text parsed; a step given as an object shown as its JSON."""
  if isinstance(value, str):
    try:
      value = json.loads(value) if value else []
    except ValueError:
      value = [value]
  if not isinstance(value, list):
    return []
  return [v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) for v in value]


def plan_item(fields: dict[str, Any]) -> PlanItem:
  """A plan item from a plan record's item ("item_id") or a plan_items row ("id")."""
  return PlanItem(id=fields.get("item_id") or fields.get("id") or "", kind=fields.get("kind") or "",
                  goal=fields.get("text") or "", status=fields.get("status") or "", priority=fields.get("priority"),
                  round=fields.get("round"), work_item=fields.get("work_item") or "",
                  serves=as_list(fields.get("serves")), steps=as_list(fields.get("steps")), inputs=as_list(fields.get("inputs")),
                  outputs=as_list(fields.get("outputs")), depends_on=as_list(fields.get("depends_on")),
                  criteria=as_list(fields.get("criteria")), note=fields.get("note") or "")

"""A run's totals by role, its per-call series for the charts, and its cost by token type."""

from typing import Any

from entities import RoleTotals, Run

NO_ANSWER = ("budget", "time_up", "rejected", "too_long")


def totals(run: Run) -> tuple[RoleTotals, list[RoleTotals]]:
  """The whole run's totals, and each role's, in the order roles first appear."""
  overall, by_role = RoleTotals("all"), {}
  for call in run.calls:
    for t in (overall, by_role.setdefault(call.role, RoleTotals(call.role))):
      # A call refused for a limit has no tokens; it is counted apart.
      if call.outcome in NO_ANSWER:
        t.refused += 1
      else:
        t.calls += 1
      t.input_tokens += call.input_tokens
      t.cached_tokens += call.cached_tokens
      t.output_tokens += call.output_tokens
      t.thinking_tokens += call.thinking_tokens or 0
      t.cost_usd += call.cost_usd or 0.0
      t.seconds += call.duration_s or 0.0
  return overall, list(by_role.values())


def cost_by_token_type(run: Run) -> dict[str, float] | None:
  """Dollars for uncached input, cached input and output, when the run logged its prices (None otherwise)."""
  prices = run.header.settings.get("prices") or {}
  if not prices:
    return None
  uncached = sum(c.input_tokens - c.cached_tokens for c in run.calls)
  cached = sum(c.cached_tokens for c in run.calls)
  output = sum(c.output_tokens for c in run.calls)
  return {"uncached input": uncached * prices.get("input", 0) / 1e6,
          "cached input": cached * prices.get("cached", 0) / 1e6,
          "output": output * prices.get("output", 0) / 1e6}


def series(run: Run) -> list[dict[str, Any]]:
  """Per call: conversation size, cumulative cost, cached share, and markers for folds and files written."""
  written = {}
  for tool in run.tools:
    if tool.wrote_file and tool.call_seq is not None:
      written.setdefault(tool.call_seq, []).append(tool.wrote_file)
  points, spent = [], 0.0
  for call in run.calls:
    spent += call.cost_usd or 0.0
    points.append({"seq": call.seq, "input_tokens": call.input_tokens, "cost_cum": round(spent, 6),
                   "cached_share": call.cached_tokens / call.input_tokens if call.input_tokens else None,
                   "fold": bool(call.fold_before or call.is_summary), "files_written": written.get(call.seq, [])})
  return points

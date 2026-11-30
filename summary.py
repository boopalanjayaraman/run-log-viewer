"""A run's totals by role, its per-call series for the charts, its cost by token type, its time, and the check of its
total against its own cost report."""

import datetime

from entities import ChartPoint, CostCheck, CostSplit, RoleTotals, Run


def answered(outcome: str) -> bool:
  """A call that got an answer. Any other logged outcome (a cost or time limit, a rejection) is counted apart."""
  return outcome in ("ok", "")


def totals(run: Run) -> tuple[RoleTotals, list[RoleTotals]]:
  """The whole run's totals, and each role's, in the order roles first appear."""
  overall, by_role = RoleTotals("all"), {}
  for call in run.calls:
    for t in (overall, by_role.setdefault(call.role, RoleTotals(call.role))):
      # A call with no answer is counted apart; its tokens and cost (if any) still count.
      if answered(call.outcome):
        t.calls += 1
      else:
        t.refused += 1
      t.input_tokens += call.input_tokens
      t.cached_tokens += call.cached_tokens
      t.output_tokens += call.output_tokens
      t.thinking_tokens += call.thinking_tokens or 0
      t.cost_usd += call.cost_usd or 0.0
      t.seconds += call.duration_s or 0.0
  return overall, list(by_role.values())


def cost_by_token_type(run: Run) -> CostSplit | None:
  """Dollars for uncached input, cached input and output, when the run logged its prices (None otherwise).

  Prices are US dollars per million tokens, in the run header's settings under "prices" (input, cached, output)."""
  prices = run.header.settings.get("prices") or {}
  if not prices:
    return None
  uncached = sum(c.input_tokens - c.cached_tokens for c in run.calls)
  cached = sum(c.cached_tokens for c in run.calls)
  output = sum(c.output_tokens for c in run.calls)
  return CostSplit(uncached_input_usd=uncached * prices.get("input", 0) / 1e6,
                   cached_input_usd=cached * prices.get("cached", 0) / 1e6,
                   output_usd=output * prices.get("output", 0) / 1e6)


def series(run: Run) -> list[ChartPoint]:
  """Per call: conversation size, cumulative cost, cached share, and the fold mark."""
  # Files written are not logged by any format the viewer reads yet: the chart says so instead of marking none.
  files_logged = any(t.wrote_file is not None for t in run.tools)
  written: dict[int, list[str]] = {}
  for tool in run.tools:
    if tool.wrote_file and tool.call_seq is not None:
      written.setdefault(tool.call_seq, []).append(tool.wrote_file)

  points, spent = [], 0.0
  for call in run.calls:
    spent += call.cost_usd or 0.0
    share = call.cached_tokens / call.input_tokens if call.input_tokens else None
    points.append(ChartPoint(seq=call.seq, role=call.role, input_tokens=call.input_tokens, cost_usd=call.cost_usd,
                             cost_cum=round(spent, 6), cached_share=share,
                             fold=bool(call.fold_before or call.is_summary), is_summary=call.is_summary,
                             files_written=written.get(call.seq, []) if files_logged else None))
  return points


def wall_seconds(run: Run) -> float | None:
  """Seconds from the run's start to its end (or its last call's end), when both are logged."""
  end = run.header.ended or (run.calls[-1].end_time if run.calls else "") or ""
  start, finish = parse_time(run.header.started), parse_time(end)
  if start is None or finish is None:
    return None
  return (finish - start).total_seconds()


def parse_time(text: str | None) -> datetime.datetime | None:
  """An ISO 8601 time with its date (a time of day alone, as older logs write, gives None)."""
  if not text or len(text) < 10:
    return None
  try:
    return datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))
  except ValueError:
    return None


def cost_check(run: Run) -> CostCheck | None:
  """The run's cost report against the sum of its calls' costs, to the cent (None when there is no report)."""
  if run.cost_report is None:
    return None
  logged = sum(c.cost_usd or 0.0 for c in run.calls)
  report = run.cost_report
  return CostCheck(report_usd=report.report_usd, source=report.source, logged_usd=round(logged, 6),
                   matches=round(logged, 2) == round(report.report_usd, 2))

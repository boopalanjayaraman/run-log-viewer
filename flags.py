"""Automatic findings, computed from the logged data only. Each states its numbers and links to the calls or tool
calls behind it; none guesses a cause. Where the logs lack the data a flag needs, it says so."""

from typing import Any

from entities import Flag, Run
from messages import message_text
from reads import documents_read
from summary import NO_ANSWER, cost_by_token_type, totals

DEFAULTS = {"big_call_tokens": 100_000, "big_result_chars": 20_000, "no_progress_calls": 20, "cache_drop_points": 30}


def find_flags(run: Run, limits: dict[str, Any]) -> list[Flag]:
  limits = {**DEFAULTS, **{k: v for k, v in limits.items() if v is not None}}
  flags: list[Flag] = []
  flags += where_the_money_went(run)
  flags += big_conversations(run, limits["big_call_tokens"])
  flags += large_tool_results(run, limits["big_result_chars"])
  flags += repeated_reads(run)
  flags += no_progress(run, limits["no_progress_calls"])
  flags += cache_drops(run, limits["cache_drop_points"])
  flags += folds(run)
  flags += limits_hit(run)
  return flags


def where_the_money_went(run: Run) -> list[Flag]:
  overall, roles = totals(run)
  if not overall.cost_usd:
    return [Flag("where the money went", "no cost logged")]
  # 1. Share by role.
  shares = ", ".join(f"{r.role} ${r.cost_usd:.2f} ({100 * r.cost_usd / overall.cost_usd:.0f}%)" for r in roles)
  flags = [Flag("where the money went", f"by role: {shares}")]
  # 2. Share by token type, when prices were logged.
  split = cost_by_token_type(run)
  if split:
    flags.append(Flag("where the money went", "by token type: " + ", ".join(f"{k} ${v:.2f}" for k, v in split.items())))
  else:
    flags.append(Flag("where the money went", "by token type: prices not logged"))
  # 3. The ten most expensive calls.
  top = sorted(run.calls, key=lambda c: -(c.cost_usd or 0))[:10]
  flags.append(Flag("where the money went", "ten most expensive calls: " +
                    ", ".join(f"#{c.seq} ${c.cost_usd or 0:.3f}" for c in top), calls=[c.seq for c in top]))
  return flags


def big_conversations(run: Run, at_least: int) -> list[Flag]:
  flags = []
  for call in run.calls:
    if call.input_tokens < at_least:
      continue
    # What made it big: its three largest messages, when the request was logged.
    if call.message_ids is None:
      parts = "messages not logged"
    else:
      sizes = sorted(((len(message_text(run.messages.get(m, {}))), n, run.messages.get(m, {}).get("role", "?"))
                      for n, m in enumerate(call.message_ids, 1)), reverse=True)[:3]
      parts = "largest messages: " + ", ".join(f"#{n} {role} {chars:,} chars" for chars, n, role in sizes)
    flags.append(Flag("big conversation", f"call #{call.seq}: {call.input_tokens:,} tokens in; {parts}",
                      calls=[call.seq]))
  return flags


def large_tool_results(run: Run, at_least: int) -> list[Flag]:
  flags = []
  for tool in sorted(run.tools, key=lambda t: -(t.result_chars or 0)):
    if (tool.result_chars or 0) < at_least:
      break
    returned = "not logged" if tool.returned_chars is None else f"{tool.returned_chars:,} chars"
    flags.append(Flag("large tool result", f"tool call {tool.index} ({tool.name}): result {tool.result_chars:,} chars, "
                      f"returned to the model: {returned}; inputs: {str(tool.arguments)[:160]}",
                      calls=[tool.call_seq] if tool.call_seq else [], tools=[tool.index]))
  return flags


def repeated_reads(run: Run) -> list[Flag]:
  return [Flag("repeated read", f"{r['document']}{' pages ' + r['pages'] if r['pages'] else ''}: read {r['times']} times",
               tools=r["tools"]) for r in documents_read(run) if r["times"] > 1]


def no_progress(run: Run, at_least: int) -> list[Flag]:
  # Needs the link from tool calls to model calls, and the files written (trace logs only).
  if not run.tools or any(t.call_seq is None for t in run.tools):
    return [Flag("no progress", "not available: the log does not link tool calls to model calls")]
  wrote = {t.call_seq for t in run.tools if t.wrote_file}
  flags, stretch = [], []
  for call in run.calls + [None]:
    # A stretch of calls with no file written ends at a call that wrote one (or at the end).
    if call is not None and call.seq not in wrote:
      stretch.append(call.seq)
      continue
    if len(stretch) >= at_least:
      flags.append(Flag("no progress", f"calls #{stretch[0]}–#{stretch[-1]}: {len(stretch)} calls with no file "
                        "written by a write tool (files written by commands are not logged)", calls=stretch))
    stretch = []
  return flags


def cache_drops(run: Run, at_least_points: float) -> list[Flag]:
  flags, previous = [], None
  for call in run.calls:
    if not call.input_tokens:
      continue
    share = 100 * call.cached_tokens / call.input_tokens
    if previous and previous[1] - share >= at_least_points:
      # What changed just before: the first message that differs from the previous call's request.
      before, now = previous[0].message_ids, call.message_ids
      if before is None or now is None:
        change = "requests not logged"
      else:
        first = next((n for n, (a, b) in enumerate(zip(before, now)) if a != b), min(len(before), len(now)))
        change = f"the requests are identical up to message #{first} of {len(now)}"
      flags.append(Flag("cache drop", f"call #{call.seq}: cached share {share:.0f}%, down from {previous[1]:.0f}% at "
                        f"call #{previous[0].seq}; {change}", calls=[previous[0].seq, call.seq]))
    previous = (call, share)
  return flags


def folds(run: Run) -> list[Flag]:
  summaries = [c for c in run.calls if c.is_summary and c.outcome not in NO_ANSWER]   # refused ones wrote nothing
  cuts = [c for c in run.calls if c.fold_before]
  if not summaries and not cuts:
    return []
  flags = []
  if summaries:
    # How long the summaries were, and how much input fell from the step before each to the step after it.
    steps = [c for c in run.calls if not c.is_summary]
    drops = []
    for s in summaries:
      before = [c for c in steps if c.seq < s.seq]
      after = [c for c in steps if c.seq > s.seq]
      if before and after:
        drops.append(before[-1].input_tokens - after[0].input_tokens)
    out = [s.output_tokens for s in summaries]
    fell = (f"input from the step before to the step after fell by {sum(drops) / len(drops):,.0f} tokens on average"
            if drops else "input before and after: not available")
    flags.append(Flag("folds", f"{len(summaries)} summary calls; summaries {min(out):,}–{max(out):,} tokens "
                      f"(average {sum(out) / len(out):,.0f}); {fell}", calls=[s.seq for s in summaries]))
  if cuts:
    flags.append(Flag("folds", f"{len(cuts)} calls made after the conversation was cut: " +
                      "; ".join(f"#{c.seq} {c.fold_before}" for c in cuts[:10]), calls=[c.seq for c in cuts]))
  return flags


def limits_hit(run: Run) -> list[Flag]:
  refused = [c for c in run.calls if c.outcome in NO_ANSWER]
  if not refused:
    return []
  return [Flag("limit hit", "; ".join(f"call #{c.seq} ({c.role}): {c.outcome}" for c in refused),
               calls=[c.seq for c in refused])]

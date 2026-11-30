"""Automatic findings, computed from the logged data only. Each states its numbers and links to the calls or tool
calls behind it; none guesses a cause. Where the log lacks the data a flag needs, the flag says "not logged"."""

import statistics
from typing import Any

from entities import Flag, Run
from folds import fold_rows
from messages import message_text
from reads import documents_read
from summary import answered, cost_by_token_type, totals

# The sizes the flags use; each can be set on the page (Settings, or the Flags tab).
DEFAULTS = {"big_call_tokens": 100_000, "big_result_chars": 20_000, "cache_drop_points": 30, "no_progress_calls": 6}


def find_flags(run: Run, limits: dict[str, Any]) -> list[Flag]:
  """Every flag, in the order the Flags tab lists them."""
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
  """Share of cost by role and by token type, and the ten most expensive calls."""
  overall, roles = totals(run)
  if not overall.cost_usd:
    return [Flag("where the money went", "Where the money went", "no cost logged", not_logged=True)]

  # 1. Share by role.
  shares = ", ".join(f"{r.role or 'no role'} ${r.cost_usd:.2f} ({100 * r.cost_usd / overall.cost_usd:.0f}%)"
                     for r in roles)

  # 2. Share by token type, when prices were logged.
  split = cost_by_token_type(run)
  if split:
    by_type = (f"uncached input ${split.uncached_input_usd:.2f}, cached input ${split.cached_input_usd:.2f}, "
               f"output ${split.output_usd:.2f}")
  else:
    by_type = "prices not logged"

  # 3. The ten most expensive calls.
  top = sorted(run.calls, key=lambda c: -(c.cost_usd or 0))[:10]
  return [Flag("where the money went", f"${overall.cost_usd:.2f} over {len(run.calls)} calls",
               f"by role: {shares}", detail=f"by token type: {by_type}", calls=[c.seq for c in top])]


def big_conversations(run: Run, at_least: int) -> list[Flag]:
  """Calls with at least this many tokens in, and what made the largest one big."""
  big = [c for c in run.calls if c.input_tokens >= at_least]
  if not big:
    return []

  # 1. The numbers: how many, the largest, the median, their cost.
  largest = max(big, key=lambda c: c.input_tokens)
  cost = sum(c.cost_usd or 0 for c in big)
  overall = sum(c.cost_usd or 0 for c in run.calls)
  share = f" ({100 * cost / overall:.0f}% of run)" if overall else ""
  text = (f"largest #{largest.seq} {largest.input_tokens:,} · median of the {len(big)}: "
          f"{statistics.median(c.input_tokens for c in big):,.0f} · their cost ${cost:.2f}{share}")

  # 2. What made the largest big: its largest messages, when its request was logged.
  if largest.message_ids is None:
    detail = f"what makes #{largest.seq} big: not logged (its request was not logged)"
  else:
    sizes = []
    for n, message_id in enumerate(largest.message_ids, 1):
      message = run.messages.get(message_id, {})
      sizes.append((len(message_text(message)), n, message.get("role", "?")))
    sizes.sort(reverse=True)
    detail = f"largest messages in #{largest.seq}: " + ", ".join(
        f"msg {n} {role} {chars:,} chars" for chars, n, role in sizes[:3])
  return [Flag("big conversations", f"{len(big)} calls with {at_least:,} tokens in or more", text, detail=detail,
               calls=[c.seq for c in big])]


def large_tool_results(run: Run, at_least: int) -> list[Flag]:
  """Tool results at least this many characters in full, with the tool and inputs that produced them."""
  flags = []
  for tool in sorted(run.tools, key=lambda t: -(t.result_chars or 0)):
    if (tool.result_chars or 0) < at_least:
      break
    returned = "not logged" if tool.returned_chars is None else f"{tool.returned_chars:,} chars"
    inputs = "not logged" if tool.arguments is None else str(tool.arguments)[:200]
    asked_by = f" · asked for in call #{tool.call_seq}" if tool.call_seq else ""
    flags.append(Flag("large tool results", f"{tool.name} returned {tool.result_chars:,} chars in full",
                      f"tool call {tool.index} · full {tool.result_chars:,} chars · returned to the model: "
                      f"{returned}{asked_by}", detail=f"inputs: {inputs}",
                      calls=[tool.call_seq] if tool.call_seq else [], tools=[tool.index]))
  return flags


def repeated_reads(run: Run) -> list[Flag]:
  """The same document and pages read more than once."""
  flags = []
  for read in documents_read(run):
    if read.times < 2:
      continue
    pages = f" pages {read.pages}" if read.pages else ""
    returned = "not logged" if read.returned_chars is None else f"{read.returned_chars:,} chars"
    flags.append(Flag("repeated reads", f"{read.document}{pages} read {read.times} times",
                      f"{read.times} reads · returned each time (average): {returned}", calls=read.calls,
                      tools=read.tools))
  return flags


def no_progress(run: Run, at_least: int) -> list[Flag]:
  """Stretches of calls with no file written. Needs files written and the link from tool calls to model calls."""
  # 1. Without the data, say so.
  if not run.tools or any(t.wrote_file is None for t in run.tools):
    return [Flag("no progress", "No progress: not logged",
                 "files written by tools are not in this log, so stretches without progress cannot be found",
                 not_logged=True)]
  if any(t.call_seq is None for t in run.tools):
    return [Flag("no progress", "No progress: not logged",
                 "this log does not link tool calls to model calls", not_logged=True)]

  # 2. A stretch of calls with no file written ends at a call that wrote one (or at the end).
  wrote = {t.call_seq for t in run.tools if t.wrote_file}
  flags, stretch = [], []
  for call in run.calls + [None]:
    if call is not None and call.seq not in wrote:
      stretch.append(call.seq)
      continue
    if len(stretch) >= at_least:
      flags.append(Flag("no progress", f"{len(stretch)} calls in a row with no file written",
                        f"calls #{stretch[0]}–#{stretch[-1]}", calls=stretch))
    stretch = []
  return flags


def cache_drops(run: Run, at_least_points: float) -> list[Flag]:
  """Calls whose cached share fell by at least this many points from the call before, and what changed just before."""
  flags, previous = [], None
  for call in run.calls:
    if not call.input_tokens:
      continue
    share = 100 * call.cached_tokens / call.input_tokens
    if previous and previous[1] - share >= at_least_points:
      # What changed: the first message that differs from the previous call's request.
      before, now = previous[0].message_ids, call.message_ids
      if before is None or now is None:
        change = "what changed: not logged (requests not logged)"
      else:
        first = next((n for n, (a, b) in enumerate(zip(before, now), 1) if a != b), min(len(before), len(now)) + 1)
        change = f"the two requests are identical up to message {first - 1} of {len(now)}"
      flags.append(Flag("cache drops", f"Cached share fell to {share:.0f}% at call #{call.seq}",
                        f"from {previous[1]:.0f}% at call #{previous[0].seq} · {change}",
                        calls=[previous[0].seq, call.seq]))
    previous = (call, share)
  return flags


def folds(run: Run) -> list[Flag]:
  """How often folds happened, how much they removed, and how long the summaries were."""
  rows = fold_rows(run)
  flags = []

  # 1. Summary calls: their length, and the fall in input from the step before to the step after.
  summaries = [r for r in rows if r.kind == "summary"]
  if summaries:
    out = [r.summary_tokens or 0 for r in summaries]
    drops = [r.before_tokens - r.after_tokens for r in summaries
             if r.before_tokens is not None and r.after_tokens is not None]
    fell = (f"input from the step before to the step after fell by {sum(drops) / len(drops):,.0f} tokens on average"
            if drops else "input before and after: not available")
    flags.append(Flag("folds", f"{len(summaries)} summaries of older steps",
                      f"summaries {min(out):,}–{max(out):,} tokens out (average {sum(out) / len(out):,.0f}) · {fell}",
                      calls=[r.seq for r in summaries]))

  # 2. Cuts made to requests.
  cuts = [r for r in rows if r.kind == "cut"]
  if cuts:
    flags.append(Flag("folds", f"{len(cuts)} calls made after parts of the conversation were cut",
                      "; ".join(f"#{r.seq}: {r.note}" for r in cuts[:10]) + (" …" if len(cuts) > 10 else ""),
                      calls=[r.seq for r in cuts]))
  return flags


def limits_hit(run: Run) -> list[Flag]:
  """Calls with no answer, with the outcome as logged (a cost or time limit, a rejection)."""
  refused = [c for c in run.calls if not answered(c.outcome)]
  if not refused:
    return []
  return [Flag("limits hit", f"{len(refused)} calls got no answer",
               "; ".join(f"call #{c.seq} ({c.role}): {c.outcome}" for c in refused),
               calls=[c.seq for c in refused])]

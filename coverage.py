"""What a run's log holds: each kind of data the viewer can show, and how much of it this log has."""

from entities import LogHolding, Run
from messages import message_thinking


def log_holdings(run: Run) -> list[LogHolding]:
  """The "what this log holds" list, from the data read (never from what the format could hold)."""
  calls, tools = run.calls, run.tools
  holdings = []

  # 1. Model calls and their content.
  holdings.append(count_of("Model calls, numbers per call", len(calls), len(calls), "calls"))
  holdings.append(count_of("Requests (messages, tools offered)", sum(c.message_ids is not None for c in calls),
                           len(calls), "calls"))
  holdings.append(count_of("Replies and tool calls requested", sum(c.reply is not None for c in calls),
                           len(calls), "calls"))
  sent_back = sum(1 for m in run.messages.values() if message_thinking(m))
  if sent_back:
    holdings.append(LogHolding("Thinking text", f"sent back in {sent_back:,} assistant messages", True))
  else:
    holdings.append(LogHolding("Thinking text", "count only, text not logged", False))

  # 2. Tool calls.
  holdings.append(count_of("Tool calls with inputs", sum(t.arguments is not None for t in tools), len(tools),
                           "tool calls"))
  holdings.append(count_of("Tool results, full size and returned",
                           sum(t.result_chars is not None and t.returned_chars is not None for t in tools),
                           len(tools), "tool calls"))
  holdings.append(count_of("Which call asked for each tool call", sum(t.call_seq is not None for t in tools),
                           len(tools), "tool calls"))
  holdings.append(count_of("Files written by tools", sum(t.wrote_file is not None for t in tools), len(tools),
                           "tool calls"))

  # 3. The run as a whole.
  holdings.append(LogHolding("Run footer (run_end)", "present" if run.has_run_end else "not logged", run.has_run_end))
  graded = run.grade is not None and run.grade.score is not None
  holdings.append(LogHolding("Score", "present" if graded else "not graded", graded))
  return holdings


def count_of(what: str, have: int, total: int, unit: str) -> LogHolding:
  """"all N", "x of N" or "not logged"."""
  if total and have == total:
    return LogHolding(what, f"all {total:,} {unit}", True)
  if have:
    return LogHolding(what, f"{have:,} of {total:,} {unit}", True)
  return LogHolding(what, "not logged", False)

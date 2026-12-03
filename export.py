"""A call or a run made into a file: the original records exactly as logged, the request in chat format, or readable
Markdown.

Decisions:
  - "Original" is the log's own lines, unchanged: for a call, its record and every record it points to (messages,
    tool list, context build, tool calls); for a run, the whole file. Only run logs have them; older runs do not.
  - "Chat" is {"request": {"model", "messages", "tools"}, "reply"}: the request exactly as rebuilt, ready to send
    again. Whole runs are not offered in chat format (each call repeats the conversation, so it can be gigabytes).
  - Markdown fences are made longer than any run of backticks in the text, so content can never break out of them.
"""

import hashlib
import json
import re

from call_view import call_detail, find_call
from entities import Call, ExportFile, Run
from flags import find_flags
from messages import request_messages, request_text
from summary import totals


def log_lines(run: Run) -> list[str] | None:
  """The run log's lines as written (None for runs read from a kit folder, which have no single log)."""
  if run.raw_text is not None:
    return run.raw_text.splitlines()
  if not run.header.source.startswith("run log"):
    return None
  with open(run.header.path, encoding="utf8") as f:
    return f.read().splitlines()


def export_call(run: Run, seq: int, file_format: str) -> ExportFile:
  call = find_call(run, seq)
  if file_format == "original":
    return call_original(run, call)
  if file_format == "chat":
    return call_chat(run, call)
  return ExportFile(f"call-{seq:04d}.md", call_markdown(run, call))


def export_run(run: Run, file_format: str) -> ExportFile:
  if file_format == "original":
    lines = log_lines(run)
    if lines is None:
      raise ValueError("this run was read from a kit folder: it has no single log file to export as is")
    name = run.header.path.replace("\\", "/").split("/")[-1]
    return ExportFile(name, "\n".join(lines) + "\n")
  return ExportFile(f"run-{run.header.run_id[:8]}.md", run_markdown(run))


def call_original(run: Run, call: Call) -> ExportFile:
  """The call's record and the records it points to, as written, in file order."""
  # 1. The ids it points to.
  lines = log_lines(run)
  if lines is None:
    raise ValueError("this run was read from a kit folder: it has no original call records")
  message_ids = set(call.message_ids or [])
  message_ids |= {t.message_id for t in run.tools if t.call_seq == call.seq and t.message_id}

  # 2. The lines that are about this call.
  kept = []
  for line in lines:
    try:
      record = json.loads(line)
    except ValueError:
      continue
    if belongs_to_call(record, call, message_ids):
      kept.append(line)
  return ExportFile(f"call-{call.seq:04d}.jsonl", "\n".join(kept) + "\n")


def belongs_to_call(record: dict, call: Call, message_ids: set[str]) -> bool:
  """A record of the call itself, its tool calls or request build, a message it used, or its tool list."""
  kind = record.get("record")
  if kind in ("model_call", "call", "tool_call", "tool", "context_build"):
    return record.get("call_id") == call.call_id
  if kind == "message":
    return record.get("message_id") in message_ids
  if kind == "tools":
    return bool(call.tools_id) and record.get("tools_id") == call.tools_id
  return False


def call_chat(run: Run, call: Call) -> ExportFile:
  """The request in chat format, rebuilt and checked against what was sent, and the reply."""
  messages = request_messages(run, call)
  if messages is None:
    raise ValueError("the request of this call was not logged")
  matches = None
  if call.request_sha256:
    digest = hashlib.sha256(request_text(messages).encode("utf-8", "surrogatepass")).hexdigest()
    matches = digest == call.request_sha256
  request = {"model": run.header.model, "messages": messages, "tools": run.tool_lists.get(call.tools_id, [])}
  text = json.dumps({"request": request, "reply": call.reply}, indent=2, ensure_ascii=False)
  return ExportFile(f"call-{call.seq:04d}-request.json", text + "\n", matches_sent=matches)


def fence(text: str) -> str:
  """A code fence longer than any run of backticks in the text."""
  longest = max((len(m) for m in re.findall(r"`+", text)), default=0)
  return "`" * max(3, longest + 1)


def block(text: str) -> str:
  mark = fence(text)
  return f"{mark}\n{text}\n{mark}"


def call_markdown(run: Run, call: Call) -> str:
  """One call as readable text: numbers, each message, tools offered, the reply and the tool calls."""
  detail = call_detail(run, call.seq)
  share = f"{100 * call.cached_tokens / call.input_tokens:.0f}%" if call.input_tokens else "–"
  out = [f"# Call #{call.seq}: {call.purpose}", "",
         f"Run `{run.header.run_id}` · task {run.header.task or 'not logged'} · role {call.role} · "
         f"outcome {call.outcome or 'not logged'}", "",
         "| tokens in | cached | out | thinking | cost | time |", "|---|---|---|---|---|---|",
         f"| {call.input_tokens:,} | {call.cached_tokens:,} ({share}) | {call.output_tokens:,} | "
         f"{call.thinking_tokens if call.thinking_tokens is not None else 'not logged'} | "
         f"{'$%.4f' % call.cost_usd if call.cost_usd is not None else 'not logged'} | "
         f"{'%.1f s' % call.duration_s if call.duration_s is not None else 'not logged'} |", ""]

  # 1. The request.
  if detail.messages is None:
    out += ["## Request", "", "Not logged.", ""]
  else:
    checked = {True: " (rebuilt; matches what was sent)", False: " (rebuilt; DIFFERS from what was sent)",
               None: ""}[detail.request_matches_sent]
    out += [f"## Request: {len(detail.messages)} messages{checked}", ""]
    for m in detail.messages:
      full = f", full result {m.full_chars:,} chars" if m.full_chars else ""
      out += [f"### {m.index} · {m.title} · {m.chars:,} chars (≈{m.approx_tokens:,} tokens{full})", ""]
      if m.thinking:
        out += ["Thinking sent back:", "", block(m.thinking), "", "Text:", ""]
      out += [block(m.text), ""]
    if detail.tools_offered:
      out += [f"### Tools offered ({len(detail.tools_offered)})", "", block(json.dumps(detail.tools_offered, indent=2)), ""]

  # 2. The reply.
  out += ["## Reply", ""]
  if call.reply is None:
    out += ["Not logged.", ""]
  else:
    out += [block(call.reply.get("text") or "(no text)"), ""]
    for tool_call in call.reply.get("tool_calls") or []:
      out += [f"- tool call `{tool_call.get('name')}`: " + json.dumps(tool_call.get("arguments"), ensure_ascii=False)]
    out += [f"", f"finish reason: {call.reply.get('finish_reason') or 'not logged'}", ""]

  # 3. The tool calls it asked for.
  if detail.tool_uses:
    out += ["## Tool calls run", ""]
    for tool in detail.tool_uses:
      returned = "not logged" if tool.returned_chars is None else f"{tool.returned_chars:,}"
      out += [f"- {tool.index} `{tool.name}` · full {tool.result_chars:,} chars · returned {returned} chars · "
              f"inputs {json.dumps(tool.arguments, ensure_ascii=False)}"]
  return "\n".join(out) + "\n"


def run_markdown(run: Run) -> str:
  """A run as readable text: header, totals by role, every call's numbers, and the flags."""
  overall, roles = totals(run)
  score = run.grade.score if run.grade and run.grade.score is not None else "not graded"
  out = [f"# Run {run.header.run_id}", "",
         f"Task {run.header.task or 'not logged'} · harness {run.header.harness or 'not logged'} · "
         f"model {run.header.model or 'not logged'} · started {run.header.started or 'not logged'} · score {score}", ""]
  if run.missing:
    out += ["Not in this log: " + "; ".join(run.missing), ""]

  # 1. Totals by role.
  out += ["## Totals by role", "", "| role | calls | refused | tokens in | cached | out | thinking | cost | time (s) |",
          "|---|---|---|---|---|---|---|---|---|"]
  for t in roles + [overall]:
    out.append(f"| {t.role} | {t.calls} | {t.refused} | {t.input_tokens:,} | {t.cached_tokens:,} | "
               f"{t.output_tokens:,} | {t.thinking_tokens:,} | ${t.cost_usd:.4f} | {t.seconds:.1f} |")

  # 2. The calls.
  out += ["", "## Calls", "", "| # | role | purpose | tokens in | cached | out | cost | time (s) | outcome |",
          "|---|---|---|---|---|---|---|---|---|"]
  for c in run.calls:
    cost = f"${c.cost_usd:.4f}" if c.cost_usd is not None else "not logged"
    seconds = f"{c.duration_s:.1f}" if c.duration_s is not None else "not logged"
    purpose = c.purpose.replace("|", "\\|")
    out.append(f"| {c.seq} | {c.role} | {purpose} | {c.input_tokens:,} | {c.cached_tokens:,} | {c.output_tokens:,} | "
               f"{cost} | {seconds} | {c.outcome} |")

  # 3. The flags.
  out += ["", "## Flags", ""]
  for flag in find_flags(run, {}):
    calls = " · calls " + ", ".join(f"#{s}" for s in flag.calls[:30]) if flag.calls else ""
    out.append(f"- **{flag.kind}: {flag.title}**: {flag.text}{'; ' + flag.detail if flag.detail else ''}{calls}")
  return "\n".join(out) + "\n"

"""Reads a trace file (FORMAT.md, version 1) into a Run."""

import json

from entities import Call, Run, RunHeader, ToolUse


def read_trace(text: str, path: str) -> Run:
  """Reads every record of a trace; a line that cannot be read is counted and reported as missing."""
  run = Run(RunHeader(run_id="", source="trace", path=path))
  unreadable, ended = 0, False

  for line in text.splitlines():
    # 1. One record per line; a half-written last line (a run cut short) is skipped.
    try:
      record = json.loads(line)
    except ValueError:
      unreadable += 1
      continue
    kind = record.get("record")
    run.header.run_id = run.header.run_id or record.get("run_id", "")

    # 2. Each kind of record goes to its place.
    if kind == "run_start":
      read_header(run.header, record)
    elif kind == "message":
      run.messages[record["message_id"]] = record["message"]
    elif kind == "tools":
      run.tool_lists[record["tools_id"]] = record["tools"]
    elif kind == "call":
      run.calls.append(read_call(record))
      run.lines[record["call_id"]] = line
    elif kind == "tool":
      run.tools.append(read_tool(record, len(run.tools) + 1))
    elif kind == "run_end":
      run.header.outcome, ended = record.get("outcome", ""), True

  # 3. What the file does not hold.
  if unreadable:
    run.missing.append(f"{unreadable} line(s) could not be read")
  if not ended:
    run.missing.append("no run_end record: the run was cut short or is still running")
  return run


def read_header(header: RunHeader, record: dict) -> None:
  header.task = record.get("task", "")
  header.harness = record.get("harness", "")
  header.model = record.get("gen_ai.request.model", "")
  header.started = record.get("time", "")
  header.settings = record.get("settings") or {}
  header.limits = record.get("limits") or {}


def read_call(record: dict) -> Call:
  request = record.get("request") or {}
  settings = {k: v for k, v in request.items() if k not in ("message_ids", "tools_id", "sha256")}
  return Call(
      seq=record["seq"], role=record.get("role", ""), purpose=record.get("purpose", ""),
      call_id=record["call_id"], start_time=record.get("start_time"), end_time=record.get("end_time"),
      duration_s=record.get("duration_s"), input_tokens=record.get("gen_ai.usage.input_tokens") or 0,
      cached_tokens=record.get("cached_input_tokens") or 0, output_tokens=record.get("gen_ai.usage.output_tokens") or 0,
      thinking_tokens=record.get("thinking_tokens"), cost_usd=record.get("cost_usd"), retries=record.get("retries"),
      outcome=record.get("outcome", ""), fold_before=record.get("fold_before") or "",
      is_summary=is_summary_label(record.get("purpose", "") + " " + record.get("role", "")),
      message_ids=request.get("message_ids"), tools_id=request.get("tools_id", ""),
      request_sha256=request.get("sha256", ""), request_settings=settings, reply=record.get("reply"),
      raw_usage=record.get("raw_usage"))


def read_tool(record: dict, index: int) -> ToolUse:
  return ToolUse(
      index=index, name=record.get("name", ""), arguments=record.get("arguments"), call_seq=record.get("call_seq"),
      start_time=record.get("start_time"), duration_s=record.get("duration_s"),
      result_chars=record.get("result_chars"), returned_chars=record.get("returned_chars"),
      clipped=record.get("clipped"), message_id=record.get("message_id", ""), wrote_file=record.get("wrote_file", ""))


def is_summary_label(text: str) -> bool:
  """A call that summarised older steps, by its label (FORMAT.md: "fold" or "summary")."""
  text = text.lower()
  return "fold" in text or "summary" in text

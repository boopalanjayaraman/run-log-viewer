"""One call in full, for the call page and the full view: what was sent (rebuilt and checked), what came back, its
tool calls; and a search over the calls' content.

Content is read here only, when a call is opened, so a large run's list and charts load quickly.
"""

import hashlib
import json

from entities import Call, CallDetail, MessageView, Run, SizeCheck, TextPart
from messages import (CHARS_PER_TOKEN, approx_tokens, message_text, message_thinking, message_titles, request_messages,
                      request_text)


def find_call(run: Run, seq: int) -> Call:
  return next(c for c in run.calls if c.seq == seq)


def previous_logged(run: Run, call: Call) -> Call | None:
  """The call before this one whose request was logged (to fold repeats and measure what is new)."""
  before = [c for c in run.calls if c.seq < call.seq and c.message_ids is not None]
  return before[-1] if before else None


def call_detail(run: Run, seq: int) -> CallDetail:
  """One call: its numbers, its request rebuilt and checked, its reply and tool calls."""
  call = find_call(run, seq)
  detail = CallDetail(call=call)

  # 1. The tool calls it asked for, with what each returned to the model.
  detail.tool_uses = [t for t in run.tools if t.call_seq == call.seq]
  for tool in detail.tool_uses:
    if tool.message_id in run.messages:
      detail.returned_texts[tool.index] = message_text(run.messages[tool.message_id])
  if call.reply is None:
    detail.missing.append("the reply was not logged")

  # 2. The request, rebuilt from the stored messages and checked against the hash of what was sent.
  messages = request_messages(run, call)
  if messages is None:
    detail.missing.append("the request was not logged")
    return detail
  if call.request_sha256:
    sent = hashlib.sha256(request_text(messages).encode("utf-8", "surrogatepass")).hexdigest()
    detail.request_matches_sent = sent == call.request_sha256
  detail.tools_offered = run.tool_lists.get(call.tools_id, [])

  # 3. Each message with its size; repeats of the previous call are marked; tool results show their full size.
  previous = previous_logged(run, call)
  repeated = set(previous.message_ids) if previous else set()
  full_size = full_sizes(run)
  titles = message_titles(messages)
  detail.messages = []
  for n, (message_id, message) in enumerate(zip(call.message_ids, messages), 1):
    text, thinking = message_text(message), message_thinking(message)
    full = full_size.get(message_id)
    chars = len(text) + len(thinking)
    detail.messages.append(MessageView(
        index=n, message_id=message_id, role=message.get("role", ""), title=titles[n - 1], text=text,
        original=message, thinking=thinking, chars=chars, approx_tokens=approx_tokens(chars, run.chars_per_token),
        same_as_call=previous.seq if message_id in repeated else None,
        full_chars=full if full is not None and full > len(text) else None))

  # 4. What the request is made of, and its size against the logged input tokens.
  detail.size = size_check(call, detail.messages, detail.tools_offered, previous, run.chars_per_token)
  return detail


def full_sizes(run: Run) -> dict[str, int]:
  """Per stored tool-result message: the full size of the result it came from."""
  return {t.message_id: t.result_chars for t in run.tools if t.message_id and t.result_chars is not None}


def size_check(call: Call, messages: list[MessageView], tools: list, previous: Call | None,
               chars_per_token: float | None) -> SizeCheck:
  """Instructions, tools offered, history unchanged from the previous call, and what is new; in characters (thinking
  text sent back included), and in tokens at the run's own characters per token."""
  instructions = sum(m.chars for m in messages if m.role == "system")
  unchanged = sum(m.chars for m in messages if m.role != "system" and m.same_as_call is not None)
  new = sum(m.chars for m in messages if m.role != "system" and m.same_as_call is None)
  tools_chars = len(json.dumps(tools)) if tools else 0
  chars = instructions + unchanged + new + tools_chars
  ratio = chars_per_token or CHARS_PER_TOKEN
  return SizeCheck(chars=chars, approx_tokens=approx_tokens(chars, ratio), chars_per_token=ratio,
                   thinking_chars=sum(len(m.thinking) for m in messages), logged_input_tokens=call.input_tokens,
                   instructions_chars=instructions, tools_chars=tools_chars, unchanged_chars=unchanged,
                   new_chars=new, previous_seq=previous.seq if previous else None)


def text_part(run: Run, seq: int | None, part: str) -> TextPart:
  """One piece of content in full: "message:N" (of call seq), "reply", "tools" (offered), or "tool:N" (a tool call)."""
  # 1. A tool call's result: what the model got back, or the kit trajectory's copy.
  if part.startswith("tool:"):
    tool = run.tools[int(part.split(":")[1]) - 1]
    if tool.message_id in run.messages:
      message = run.messages[tool.message_id]
      text = message_text(message)
      bigger = tool.result_chars if tool.result_chars and tool.result_chars > len(text) else None
      note = "the full result is not in the log" + (f" (saved by the harness at {tool.artifact_path})"
                                                     if tool.artifact_path else "") if bigger else ""
      return TextPart(f"Tool result · {tool.name} · tool call {tool.index}", text, message, len(text), bigger, note)
    text = tool.result_text or ""
    return TextPart(f"Tool result · {tool.name} · tool call {tool.index}", text, None, len(text), None,
                    "the kit trajectory's copy of the result (it can be cut); what the model saw: not logged")

  # 2. A part of a call.
  call = find_call(run, seq)
  if part == "reply":
    reply = call.reply or {}
    text = reply.get("text") or ""
    for tool_call in reply.get("tool_calls") or []:
      text += f"\n[tool call {tool_call.get('name')}] {json.dumps(tool_call.get('arguments'))}"
    return TextPart(f"Reply · call #{seq}", text.lstrip("\n"), call.reply, len(text), None)
  if part == "tools":
    tools = run.tool_lists.get(call.tools_id, [])
    text = json.dumps(tools, indent=2)
    return TextPart(f"Tools offered · call #{seq}", text, tools, len(text), None)

  # 3. A message of the request.
  index = int(part.split(":")[1])
  message_id = call.message_ids[index - 1]
  message = run.messages.get(message_id, {})
  text = message_text(message)
  title = message_titles(request_messages(run, call))[index - 1]
  full = full_sizes(run).get(message_id)
  bigger = full if full is not None and full > len(text) else None
  return TextPart(f"{title} · call #{seq} · msg {index}", text, message, len(text), bigger,
                  "the full result is not in the log" if bigger else "")


def search_calls(run: Run, query: str) -> list[int]:
  """The calls whose messages or reply contain the text (any case)."""
  # 1. The stored messages that contain it, each looked at once.
  wanted = query.lower()
  hits = {i for i, m in run.messages.items() if wanted in message_text(m).lower()}

  # 2. The calls that sent one of them, or whose reply has it.
  found = []
  for call in run.calls:
    in_request = any(i in hits for i in call.message_ids or [])
    in_reply = call.reply is not None and wanted in json.dumps(call.reply).lower()
    if in_request or in_reply:
      found.append(call.seq)
  return found

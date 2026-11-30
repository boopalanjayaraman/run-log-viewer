"""Messages as text, their titles and sizes, and a call's request rebuilt from the stored messages."""

import json
from typing import Any

CHARS_PER_TOKEN = 4   # an approximation, always shown with "≈"; the logged token counts are the real numbers


def message_text(message: dict[str, Any]) -> str:
  """A message's content as plain text: its text parts, then any tool calls it asks for."""
  # 1. The content: a string, or a list of parts (text and images).
  content = message.get("content")
  if isinstance(content, list):
    parts = [p.get("text", "") if p.get("type") == "text" else f"[{p.get('type')}]" for p in content]
    text = "\n".join(parts)
  else:
    text = content or ""

  # 2. The tool calls, one line each (chat format keeps name and arguments under "function").
  for call in message.get("tool_calls") or []:
    name, arguments = tool_call_name_and_arguments(call)
    text += f"\n[tool call {name}] {arguments}"
  return text.lstrip("\n")


def tool_call_name_and_arguments(call: dict[str, Any]) -> tuple[str, str]:
  """A requested tool call's name and arguments, from the chat format or the reply format."""
  function = call.get("function") or call
  arguments = function.get("arguments")
  if not isinstance(arguments, str):
    arguments = json.dumps(arguments)
  return function.get("name", ""), arguments


def message_titles(messages: list[dict[str, Any]]) -> list[str]:
  """A short title per message: "Instructions", "user", "tool call: name", "tool result: name"."""
  # The tool asked for by each tool call id, to name the results.
  names = {}
  titles = []
  for message in messages:
    role = message.get("role", "")
    calls = message.get("tool_calls") or []
    for call in calls:
      names[call.get("id")] = tool_call_name_and_arguments(call)[0]
    if role == "system":
      titles.append("Instructions")
    elif role == "tool":
      titles.append(f"tool result: {names.get(message.get('tool_call_id'), message.get('name', ''))}".rstrip(": "))
    elif calls:
      titles.append("tool call: " + ", ".join(tool_call_name_and_arguments(c)[0] for c in calls))
    else:
      titles.append(role)
  return titles


def approx_tokens(chars: int) -> int:
  return round(chars / CHARS_PER_TOKEN)


def request_messages(run: Any, call: Any) -> list[dict[str, Any]] | None:
  """The messages a call sent, rebuilt from the stored ones (None when the request was not logged)."""
  if call.message_ids is None:
    return None
  return [run.messages.get(i, {"role": "missing", "content": f"[message {i} not in the log]"}) for i in call.message_ids]


def request_text(messages: list[dict[str, Any]]) -> str:
  """The exact text of a request's messages, as hashed by the writer (request_sha256: json.dumps, Python defaults)."""
  return json.dumps(messages)

"""Messages as text, and their sizes."""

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

  # 2. The tool calls, one line each.
  for call in message.get("tool_calls") or []:
    function = call.get("function") or {}
    text += f"\n[tool call {function.get('name')}] {function.get('arguments')}"
  return text


def approx_tokens(chars: int) -> int:
  return round(chars / CHARS_PER_TOKEN)


def request_messages(run: Any, call: Any) -> list[dict[str, Any]] | None:
  """The messages a call sent, rebuilt from the stored ones (None when the request was not logged)."""
  if call.message_ids is None:
    return None
  return [run.messages.get(i, {"role": "missing", "content": f"[message {i} not in the log]"}) for i in call.message_ids]


def request_text(messages: list[dict[str, Any]]) -> str:
  """The exact text of a request's messages, as hashed by the writer (FORMAT.md, request.sha256)."""
  return json.dumps(messages)

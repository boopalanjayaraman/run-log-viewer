"""Messages as text, their titles and sizes, and a call's request rebuilt from the stored messages."""

import json
from typing import Any

# Characters per token when a run gives no ratio of its own (no content logged). Sizes are always shown with "≈";
# the logged token counts are the real numbers.
CHARS_PER_TOKEN = 4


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


def message_thinking(message: dict[str, Any]) -> str:
  """The model's thinking text an assistant message carries back to the model ("" when it has none)."""
  return message.get("reasoning_content") or ""


def approx_tokens(chars: int, chars_per_token: float | None = None) -> int:
  return round(chars / (chars_per_token or CHARS_PER_TOKEN))


def run_chars_per_token(run: Any) -> float | None:
  """This run's characters per logged input token, over the calls whose request was logged.

  Decision: tokenizers differ by model (Gemini on this gateway packs about 3 characters per token, not 4), so the
  run's own ratio is used to show each message's size. Characters counted: message text, the thinking text sent back
  (it is billed as input), and the tool list offered. None when no request was logged."""
  # 1. Characters and logged tokens over the calls with a logged request.
  chars, tokens = 0, 0
  for call in run.calls:
    if call.message_ids is None or not call.input_tokens:
      continue
    for message_id in call.message_ids:
      message = run.messages.get(message_id, {})
      chars += len(message_text(message)) + len(message_thinking(message))
    tools = run.tool_lists.get(call.tools_id)
    chars += len(json.dumps(tools)) if tools else 0
    tokens += call.input_tokens

  # 2. Their ratio.
  return chars / tokens if tokens else None


def request_messages(run: Any, call: Any) -> list[dict[str, Any]] | None:
  """The messages a call sent, rebuilt from the stored ones (None when the request was not logged)."""
  if call.message_ids is None:
    return None
  return [run.messages.get(i, {"role": "missing", "content": f"[message {i} not in the log]"}) for i in call.message_ids]


def request_text(messages: list[dict[str, Any]]) -> str:
  """The exact text of a request's messages, as hashed by the writer (request_sha256: json.dumps, Python defaults)."""
  return json.dumps(messages)

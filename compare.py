"""Differences between two texts, and between two calls' requests."""

import difflib
import os
from typing import Any

from entities import Call, Run, TextDiff
from messages import approx_tokens, message_text, request_messages, request_text


def diff_texts(left: str, right: str) -> TextDiff:
  """Line-by-line differences, and how much of the two texts is identical from the start."""
  # 1. The shared opening: the part a model's cache can reuse.
  shared = len(os.path.commonprefix([left, right]))

  # 2. The lines, lined up: same, changed (a pair), removed (left only), added (right only).
  a, b = left.splitlines(), right.splitlines()
  lines = []
  for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
    if op == "equal":
      lines += [["same", x, x] for x in a[i1:i2]]
    elif op == "replace":
      left_part, right_part = a[i1:i2], b[j1:j2]
      for n in range(max(len(left_part), len(right_part))):
        lines.append(["changed", left_part[n] if n < len(left_part) else "", right_part[n] if n < len(right_part) else ""])
    elif op == "delete":
      lines += [["removed", x, ""] for x in a[i1:i2]]
    else:
      lines += [["added", "", x] for x in b[j1:j2]]
  return TextDiff(shared_opening_chars=shared, lines=lines)


def compare_calls(run_a: Run, call_a: Call, run_b: Run, call_b: Call) -> dict[str, Any]:
  """Two calls side by side: their messages lined up one to one, the shared opening, and the numbers."""
  # 1. The numbers, with the difference.
  def numbers(call: Call) -> dict[str, Any]:
    share = call.cached_tokens / call.input_tokens if call.input_tokens else None
    return {"input_tokens": call.input_tokens, "cached_share": share, "output_tokens": call.output_tokens,
            "cost_usd": call.cost_usd, "duration_s": call.duration_s}
  result: dict[str, Any] = {"a": numbers(call_a), "b": numbers(call_b)}

  # 2. The requests, when both were logged.
  messages_a, messages_b = request_messages(run_a, call_a), request_messages(run_b, call_b)
  if messages_a is None or messages_b is None:
    result["missing"] = "a request was not logged"
    return result
  shared = len(os.path.commonprefix([request_text(messages_a), request_text(messages_b)]))
  result["shared_opening_chars"] = shared
  result["shared_opening_tokens_approx"] = approx_tokens(shared)

  # 3. Messages one to one: identical ones folded, changed ones diffed.
  pairs = []
  for n in range(max(len(messages_a), len(messages_b))):
    left = messages_a[n] if n < len(messages_a) else None
    right = messages_b[n] if n < len(messages_b) else None
    row = {"index": n + 1, "role_a": (left or {}).get("role"), "role_b": (right or {}).get("role")}
    if left == right:
      row.update(state="same", chars=len(message_text(left)))
    else:
      row.update(state="changed" if left and right else ("added" if right else "removed"),
                 diff=diff_texts(message_text(left or {}), message_text(right or {})).__dict__)
    pairs.append(row)
  result["messages"] = pairs
  return result

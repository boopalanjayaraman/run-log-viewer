"""Differences between two texts (lines, with word-level highlights inside changed lines), and between two calls'
requests.

Decisions:
  - Lines are lined up first; inside each changed pair the words are compared, because prompt lines are often very
    long and a whole-line highlight hides what changed.
  - Word comparison is quadratic at worst, so for a pair of lines longer than WORD_DIFF_MAX_TOKENS words each, only
    the shared start and shared end are kept unhighlighted and the middle is highlighted as one piece.
"""

import difflib
import os
import re

from entities import Call, CallComparison, CallNumbers, DiffLine, MessagePair, Run, TextDiff
from messages import (approx_tokens, message_text, message_thinking, message_titles, request_messages,
                      request_text)

WORD = re.compile(r"\w+|\s+|[^\w\s]")
WORD_DIFF_MAX_TOKENS = 4000


def diff_texts(left: str, right: str) -> TextDiff:
  """Line-by-line differences, and how much of the two texts is identical from the start."""
  # 1. The shared opening: the part a model's cache can reuse.
  shared = len(os.path.commonprefix([left, right]))

  # 2. The lines, lined up: same, changed (a pair), removed (left only), added (right only).
  a, b = left.splitlines(), right.splitlines()
  lines = []
  for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
    if op == "equal":
      lines += [DiffLine("same", x, x) for x in a[i1:i2]]
    elif op == "delete":
      lines += [DiffLine("removed", x, "") for x in a[i1:i2]]
    elif op == "insert":
      lines += [DiffLine("added", "", x) for x in b[j1:j2]]
    else:
      # A replaced block: paired line by line; lines without a partner are removed or added.
      left_part, right_part = a[i1:i2], b[j1:j2]
      for n in range(max(len(left_part), len(right_part))):
        if n >= len(right_part):
          lines.append(DiffLine("removed", left_part[n], ""))
        elif n >= len(left_part):
          lines.append(DiffLine("added", "", right_part[n]))
        else:
          lines.append(changed_line(left_part[n], right_part[n]))
  return TextDiff(shared_opening_chars=shared, lines=lines)


def changed_line(left: str, right: str) -> DiffLine:
  """A changed pair of lines, with each side split into unchanged and changed pieces."""
  a, b = WORD.findall(left), WORD.findall(right)

  # 1. Very long lines: shared start and end only (see Decisions).
  if len(a) > WORD_DIFF_MAX_TOKENS and len(b) > WORD_DIFF_MAX_TOKENS:
    start = len(os.path.commonprefix([left, right]))
    end = len(os.path.commonprefix([left[start:][::-1], right[start:][::-1]]))
    return DiffLine("changed", left, right, left_parts=three_pieces(left, start, end),
                    right_parts=three_pieces(right, start, end))

  # 2. Word by word.
  left_parts, right_parts = [], []
  for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
    if op == "equal":
      add_piece(left_parts, False, "".join(a[i1:i2]))
      add_piece(right_parts, False, "".join(b[j1:j2]))
    else:
      add_piece(left_parts, True, "".join(a[i1:i2]))
      add_piece(right_parts, True, "".join(b[j1:j2]))
  return DiffLine("changed", left, right, left_parts=left_parts, right_parts=right_parts)


def three_pieces(text: str, start: int, end: int) -> list[list]:
  """A text as its shared start, its changed middle and its shared end."""
  pieces: list[list] = []
  add_piece(pieces, False, text[:start])
  add_piece(pieces, True, text[start:len(text) - end])
  add_piece(pieces, False, text[len(text) - end:])
  return pieces


def add_piece(pieces: list[list], changed: bool, text: str) -> None:
  """Adds [changed, text], joined to the last piece when it has the same state; empty text is skipped."""
  if not text:
    return
  if pieces and pieces[-1][0] == changed:
    pieces[-1][1] += text
  else:
    pieces.append([changed, text])


def comparable_text(message: dict) -> str:
  """A message's text, with the thinking it carries back first, so a change in either shows."""
  thinking = message_thinking(message)
  text = message_text(message)
  return f"[thinking]\n{thinking}\n[text]\n{text}" if thinking else text


def numbers_of(run: Run, call: Call) -> CallNumbers:
  share = call.cached_tokens / call.input_tokens if call.input_tokens else None
  return CallNumbers(run_id=run.header.run_id, seq=call.seq, purpose=call.purpose, input_tokens=call.input_tokens,
                     cached_tokens=call.cached_tokens, cached_share=share, output_tokens=call.output_tokens,
                     cost_usd=call.cost_usd, duration_s=call.duration_s)


def compare_calls(run_a: Run, call_a: Call, run_b: Run, call_b: Call) -> CallComparison:
  """Two calls side by side: their messages lined up one to one, the shared opening, and the numbers."""
  # 1. The numbers.
  result = CallComparison(a=numbers_of(run_a, call_a), b=numbers_of(run_b, call_b))

  # 2. The requests, when both were logged.
  messages_a, messages_b = request_messages(run_a, call_a), request_messages(run_b, call_b)
  if messages_a is None or messages_b is None:
    result.missing = "a request was not logged, so only the numbers can be compared"
    return result
  shared = len(os.path.commonprefix([request_text(messages_a), request_text(messages_b)]))
  result.shared_opening_chars = shared
  result.shared_opening_tokens_approx = approx_tokens(shared, run_b.chars_per_token)
  result.tools_same = run_a.tool_lists.get(call_a.tools_id) == run_b.tool_lists.get(call_b.tools_id)

  # 3. Messages one to one: identical ones marked same, the others diffed.
  titles_a, titles_b = message_titles(messages_a), message_titles(messages_b)
  for n in range(max(len(messages_a), len(messages_b))):
    left = messages_a[n] if n < len(messages_a) else None
    right = messages_b[n] if n < len(messages_b) else None
    text_a, text_b = comparable_text(left or {}), comparable_text(right or {})
    pair = MessagePair(index=n + 1, state="same", role_a=(left or {}).get("role"), role_b=(right or {}).get("role"),
                       title_a=titles_a[n] if left else "", title_b=titles_b[n] if right else "",
                       chars=max(len(text_a), len(text_b)), diff=None)
    if left != right:
      pair.state = "changed" if left and right else ("added" if right else "removed")
      pair.diff = diff_texts(text_a, text_b)
      if result.first_difference is None:
        result.first_difference = n + 1
    result.messages.append(pair)
  return result

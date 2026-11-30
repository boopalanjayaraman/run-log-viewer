"""MessagePair: the two calls' messages at one place in their requests, lined up."""

from dataclasses import dataclass

from .text_diff import TextDiff


@dataclass
class MessagePair:
  index: int                      # place in the request, from 1
  state: str                      # "same", "changed", "added" (right only) or "removed" (left only)
  role_a: str | None
  role_b: str | None
  title_a: str
  title_b: str
  chars: int                      # the larger side's size
  diff: TextDiff | None           # None when the two are the same

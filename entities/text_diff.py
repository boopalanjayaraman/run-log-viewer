"""TextDiff: the differences between two texts, line by line."""

from dataclasses import dataclass, field


@dataclass
class TextDiff:
  shared_opening_chars: int                         # characters identical from the start
  lines: list[list[str]] = field(default_factory=list)   # [op, left line, right line]; op: same, changed, added, removed

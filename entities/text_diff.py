"""TextDiff: the differences between two texts, line by line."""

from dataclasses import dataclass, field

from .diff_line import DiffLine


@dataclass
class TextDiff:
  shared_opening_chars: int                              # characters identical from the start
  lines: list[DiffLine] = field(default_factory=list)

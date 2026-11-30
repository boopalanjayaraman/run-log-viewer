"""DiffLine: one line of a two-text comparison; a changed line also carries its word-level differences."""

from dataclasses import dataclass, field


@dataclass
class DiffLine:
  state: str                      # "same", "changed", "added" (right only) or "removed" (left only)
  left: str
  right: str
  # For a changed line: each side as [changed?, text] pieces, joined they give the line back.
  left_parts: list[list] = field(default_factory=list)
  right_parts: list[list] = field(default_factory=list)

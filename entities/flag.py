"""Flag: one automatic finding, with the numbers it rests on and the calls or tool calls behind it."""

from dataclasses import dataclass, field


@dataclass
class Flag:
  kind: str                                          # e.g. "big conversation"
  text: str                                          # what was found, with its numbers
  calls: list[int] = field(default_factory=list)     # the calls behind it (seq)
  tools: list[int] = field(default_factory=list)     # the tool calls behind it (index)

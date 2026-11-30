"""Flag: one automatic finding, with the numbers it rests on and the calls or tool calls behind it."""

from dataclasses import dataclass, field


@dataclass
class Flag:
  kind: str                                          # e.g. "big conversations"
  title: str                                         # what was found, in a line
  text: str                                          # the numbers it rests on
  detail: str = ""                                   # more numbers, when there are some (e.g. what made a call big)
  calls: list[int] = field(default_factory=list)     # the calls behind it (seq)
  tools: list[int] = field(default_factory=list)     # the tool calls behind it (index)
  not_logged: bool = False                           # the log lacks the data this flag needs

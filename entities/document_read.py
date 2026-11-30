"""DocumentRead: one document (and pages) named in tool calls' inputs, and how often it was read."""

from dataclasses import dataclass, field


@dataclass
class DocumentRead:
  document: str
  pages: str                                        # "" when no input names pages
  times: int
  returned_chars: int | None                        # average returned to the model per read (None: not logged)
  tools: list[int] = field(default_factory=list)    # the tool calls (index)
  calls: list[int] = field(default_factory=list)    # the model calls that asked for them (seq)

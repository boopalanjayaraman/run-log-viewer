"""PageFind: where a text was found in a document: the page positions (from 0, in page order) holding it."""

from dataclasses import dataclass, field


@dataclass
class PageFind:
  query: str
  positions: list[int] = field(default_factory=list)
  hits: int = 0                           # matches in the whole document

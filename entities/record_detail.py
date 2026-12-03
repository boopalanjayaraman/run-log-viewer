"""RecordDetail: one record: its versions, and the source page with the quote found (or not) on it."""

from dataclasses import dataclass, field
from typing import Any

from .record_version import RecordVersion


@dataclass
class RecordDetail:
  versions: list[RecordVersion] = field(default_factory=list)
  shown_version: int = 0
  source_document_id: int | None = None
  source_page: dict[str, Any] | None = None          # id, location, heading, text (None: not in memory)
  page_parts: list[list] = field(default_factory=list)   # the page text as [highlighted?, text] pieces
  quote_found: bool = False
  closest_line: str = ""                  # when not found: the page line sharing most words with the quote
  found_on: list[str] = field(default_factory=list)  # other pages of the document holding the quote

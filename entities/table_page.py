"""TablePage: a page of rows from memory.db: a table browsed, or a read-only query's result."""

from dataclasses import dataclass, field
from typing import Any


@dataclass
class TablePage:
  columns: list[str]
  rows: list[list[Any]] = field(default_factory=list)
  total: int = 0                          # rows matching, before paging
  offset: int = 0
  limit: int = 0

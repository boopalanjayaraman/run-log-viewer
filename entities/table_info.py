"""TableInfo: one table or view in a run's memory.db."""

from dataclasses import dataclass, field


@dataclass
class TableInfo:
  name: str
  type: str                               # "table", "view" or "search index" (a full-text index or its parts)
  rows: int
  columns: list[str] = field(default_factory=list)
  sql: str = ""                           # its CREATE statement

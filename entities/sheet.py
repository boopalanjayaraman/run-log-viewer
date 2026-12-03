"""Sheet: one sheet of a workbook: its cell values and, where a cell holds one, its formula."""

from dataclasses import dataclass, field


@dataclass
class Sheet:
  name: str
  rows: list[list[str]] = field(default_factory=list)
  formulas: list[list[str]] = field(default_factory=list)   # same shape as rows; "" where a cell has no formula
  clipped: bool = False                   # more rows than shown

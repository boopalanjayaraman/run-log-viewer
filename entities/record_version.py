"""RecordVersion: one version of a record, with the fields that changed from the version before."""

from dataclasses import dataclass, field
from typing import Any


@dataclass
class RecordVersion:
  version: int
  current: bool
  row: dict[str, Any]                     # the version's row in the records table, fields parsed
  changed: list[str] = field(default_factory=list)   # fields that differ from the version before ([] for the first)

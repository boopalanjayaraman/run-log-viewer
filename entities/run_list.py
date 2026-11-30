"""RunList: the run list page: every run found, the files that could not be read, and the folders scanned."""

from dataclasses import dataclass, field

from .run_row import RunRow
from .unreadable_file import UnreadableFile


@dataclass
class RunList:
  folders: list[str]
  scanned_at: str                                   # ISO time of the scan
  rows: list[RunRow] = field(default_factory=list)
  unreadable: list[UnreadableFile] = field(default_factory=list)

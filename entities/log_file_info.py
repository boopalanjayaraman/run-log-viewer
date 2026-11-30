"""LogFileInfo: the log file behind a run, for the run header panel: where, how big, what records, raw first and
last records."""

from dataclasses import dataclass, field


@dataclass
class LogFileInfo:
  path: str
  size_bytes: int | None                              # None for a run read from a folder of files
  format: str
  record_counts: dict[str, int] = field(default_factory=dict)
  complete: bool = False                              # has its run_end record
  raw_header: str = ""                                # the run_start line, as written
  raw_footer: list[str] = field(default_factory=list) # the run_end and graded lines, as written
  files_read: list[str] = field(default_factory=list)

"""RunDataInfo: what a run left next to its log (memory copy, scripts' folder) and where, with counts for the tabs."""

from dataclasses import dataclass, field


@dataclass
class RunDataInfo:
  run_folder: str                         # the folder the Files page shows ("" for a file opened on its own)
  memory_path: str                        # the memory.db copy ("" when there is none)
  memory_bytes: int | None
  memory_copied_at: str                   # the copy's file time, ISO ("" when there is none)
  work_folder: str                        # the scripts' folder copy, <run id>.work/ ("" when there is none)
  counts: dict[str, int] = field(default_factory=dict)   # tables, documents, records, activity, plan items
  missing: list[str] = field(default_factory=list)        # what is not there, and why
  left_out: list[str] = field(default_factory=list)       # files the harness did not copy (its LEFT_OUT.txt)

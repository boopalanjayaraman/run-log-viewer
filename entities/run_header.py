"""RunHeader: what is known about a run as a whole (from a trace's run_start record, or pieced together)."""

from dataclasses import dataclass, field
from typing import Any


@dataclass
class RunHeader:
  run_id: str                     # the run's GUID; for older runs without one, made from the folder's path
  source: str                     # what the run was read from: "trace", or "kit" (kit folder and counts log)
  path: str                       # the file or folder read
  task: str = ""
  harness: str = ""               # the harness or app and its version
  model: str = ""
  started: str = ""               # ISO time; for older runs, the log file's time
  settings: dict[str, Any] = field(default_factory=dict)
  limits: dict[str, Any] = field(default_factory=dict)
  outcome: str = ""               # from the run_end record ("" when the run has none)

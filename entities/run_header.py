"""RunHeader: what is known about a run as a whole (from a run log's run_start record, or pieced together)."""

from dataclasses import dataclass, field
from typing import Any


@dataclass
class RunHeader:
  run_id: str                     # the run's GUID; for older runs without one, made from the folder's path
  source: str                     # what the run was read from: "run log v2", "run log v1" or "kit folder"
  path: str                       # the file or folder read
  task: str = ""
  harness: str = ""               # the harness or app and its version
  model: str = ""
  started: str = ""               # ISO time ("" when not logged)
  ended: str = ""                 # ISO time ("" when not logged)
  settings: dict[str, Any] = field(default_factory=dict)
  limits: dict[str, Any] = field(default_factory=dict)
  outcome: str = ""               # from the run_end record ("" when the run has none)
  content_logged: bool = False    # whether requests, replies and messages are in the log (a dev run)
  notes: list[str] = field(default_factory=list)   # where a header field came from, when not from the run log

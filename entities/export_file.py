"""ExportFile: a call or a run, made into a file to save or copy."""

from dataclasses import dataclass


@dataclass
class ExportFile:
  name: str
  text: str
  matches_sent: bool | None = None    # a call's rebuilt request checked against what was sent (None: not checked)

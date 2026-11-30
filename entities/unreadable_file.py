"""UnreadableFile: a log file found in the folder that could not be read, and why."""

from dataclasses import dataclass


@dataclass
class UnreadableFile:
  path: str
  error: str

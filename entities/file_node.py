"""FileNode: a file or folder in the run folder, for the Files tree."""

from dataclasses import dataclass, field


@dataclass
class FileNode:
  path: str                               # relative to the run folder
  name: str
  is_folder: bool
  size: int = 0                           # bytes (a folder: the sum of its files)
  children: list["FileNode"] = field(default_factory=list)

"""FilePreview: a file of the run folder (or a member of a zip in it) as the page can show it."""

from dataclasses import dataclass, field

from .sheet import Sheet


@dataclass
class FilePreview:
  path: str
  name: str
  size: int
  kind: str                               # "text", "markdown", "json", "code", "workbook", "zip" or "other"
  text: str | None = None                 # for text kinds
  sheets: list[Sheet] = field(default_factory=list)          # for a workbook
  members: list[list] = field(default_factory=list)          # for a zip: [name, size]
  note: str = ""                          # why it is not shown, when it is not

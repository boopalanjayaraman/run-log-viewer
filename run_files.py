"""The run's files: the run folder as a tree, a file (or a member of a zip in it) as the page can show it, and any file
byte for byte for download. Read-only.

Decisions:
  - Only paths inside the run folder are served: a path is resolved (links followed) and refused if it leaves it.
  - A zip member is named "<zip path>!<member>"; members of a zip inside a zip are not opened.
  - Text is shown up to MAX_TEXT_BYTES and workbooks up to MAX_WORKBOOK_BYTES; anything bigger, or of another kind,
    is offered for download only.
"""

import io
import os
import zipfile

from entities import FileNode, FilePreview
from xlsx_reader import read_workbook

MAX_TEXT_BYTES = 5_000_000
MAX_WORKBOOK_BYTES = 20_000_000
# Folders never shown in the tree.
SKIP = {".git", "__pycache__", "node_modules", ".venv"}
KINDS = {".md": "markdown", ".json": "json", ".py": "code", ".js": "code", ".sh": "code", ".sql": "code",
         ".yaml": "code", ".yml": "code", ".toml": "code", ".txt": "text", ".log": "text", ".csv": "text",
         ".jsonl": "text", ".xml": "text", ".html": "text", ".cfg": "text", ".ini": "text", ".tsv": "text",
         ".xlsx": "workbook", ".xlsm": "workbook", ".zip": "zip"}


def file_tree(root: str) -> FileNode:
  """The run folder, folders first, each with its total size."""
  return node_of(root, root)


def node_of(root: str, path: str) -> FileNode:
  name = os.path.basename(path.rstrip("/")) or path
  relative = os.path.relpath(path, root)
  if not os.path.isdir(path):
    return FileNode(path=relative, name=name, is_folder=False, size=os.path.getsize(path))
  node = FileNode(path="" if relative == "." else relative, name=name, is_folder=True)
  entries = sorted(os.listdir(path), key=lambda n: (not os.path.isdir(os.path.join(path, n)), n.lower()))
  for entry in entries:
    if entry in SKIP or os.path.islink(os.path.join(path, entry)):
      continue
    child = node_of(root, os.path.join(path, entry))
    node.children.append(child)
    node.size += child.size
  return node


def inside(root: str, relative: str) -> str:
  """The full path of a file inside the run folder (refused when the path leaves it)."""
  full = os.path.realpath(os.path.join(root, relative))
  if full != os.path.realpath(root) and not full.startswith(os.path.realpath(root) + os.sep):
    raise ValueError(f"not in the run folder: {relative}")
  return full


def read_bytes(root: str, relative: str) -> bytes:
  """A file's bytes, or a zip member's ("<zip path>!<member>")."""
  file_part, _, member = relative.partition("!")
  with open(inside(root, file_part), "rb") as f:
    data = f.read()
  if not member:
    return data
  with zipfile.ZipFile(io.BytesIO(data)) as archive:
    return archive.read(member)


def preview(root: str, relative: str) -> FilePreview:
  """A file as the page shows it: text, Markdown, JSON or code; a workbook's sheets; a zip's members; or a note."""
  # 1. What it is.
  name = relative.rsplit("!", 1)[-1].rsplit("/", 1)[-1]
  kind = KINDS.get(os.path.splitext(name)[1].lower(), "other")
  data = read_bytes(root, relative)
  shown = FilePreview(path=relative, name=name, size=len(data), kind=kind)

  # 2. Shown by kind, within the size limits.
  if kind == "zip" and "!" not in relative:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
      shown.members = [[i.filename, i.file_size] for i in archive.infolist() if not i.is_dir()]
  elif kind == "workbook" and len(data) <= MAX_WORKBOOK_BYTES:
    shown.sheets = read_workbook(data)
  elif kind in ("markdown", "json", "code", "text") and len(data) <= MAX_TEXT_BYTES and b"\x00" not in data[:8192]:
    shown.text = data.decode("utf-8", "replace")
  else:
    shown.kind = "other"
    too_big = len(data) > (MAX_WORKBOOK_BYTES if kind == "workbook" else MAX_TEXT_BYTES)
    shown.note = "too big to show here; download it" if too_big else "not a kind the page shows; download it"
  return shown


def left_out(work_folder: str) -> list[str]:
  """The files the harness left out of the scripts' folder copy (its LEFT_OUT.txt), one per line."""
  path = os.path.join(work_folder, "LEFT_OUT.txt") if work_folder else ""
  if not path or not os.path.isfile(path):
    return []
  with open(path, encoding="utf8", errors="replace") as f:
    return [line.strip() for line in f if line.strip()]

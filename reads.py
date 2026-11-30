"""Which documents (and pages) the tool calls read, and how often."""

import re
from typing import Any

from entities import Run

# A file path with an extension, inside a tool call's inputs (a command, a "path" argument, a script).
PATH = re.compile(r"[\w./\-]+\.[A-Za-z][A-Za-z0-9]{1,4}\b")


def documents_read(run: Run) -> list[dict[str, Any]]:
  """Each document named in a tool call's inputs, with the pages asked for (when an input says), most read first."""
  found: dict[tuple[str, str], list[int]] = {}
  for tool in run.tools:
    # 1. Every path named in the inputs, once per tool call.
    args = tool.arguments if isinstance(tool.arguments, dict) else {"input": tool.arguments}
    text = " ".join(str(v) for v in args.values())
    pages = str(args.get("pages", "")) if isinstance(args, dict) else ""
    for path in sorted(set(PATH.findall(text))):
      if "/" not in path:   # a bare name (a module, a variable) is not taken as a document
        continue
      found.setdefault((path, pages), []).append(tool.index)

  # 2. One row per document and pages.
  rows = [{"document": d, "pages": p, "times": len(t), "tools": t} for (d, p), t in found.items()]
  return sorted(rows, key=lambda r: (-r["times"], r["document"]))

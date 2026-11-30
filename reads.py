"""Which documents (and pages) the tool calls read, and how often."""

import re

from entities import DocumentRead, Run

# A file path with an extension, inside a tool call's inputs (a command, a "path" argument, a script).
PATH = re.compile(r"[\w./\-]+\.[A-Za-z][A-Za-z0-9]{1,4}\b")


def documents_read(run: Run) -> list[DocumentRead]:
  """Each document named in a tool call's inputs, with the pages asked for (when an input says), most read first.

  A path is taken only when it has a folder part ("/"): a bare name (a module, a variable) is not a document."""
  found: dict[tuple[str, str], list] = {}
  for tool in run.tools:
    # 1. Every path named in the inputs, once per tool call.
    args = tool.arguments if isinstance(tool.arguments, dict) else {"input": tool.arguments}
    text = " ".join(str(v) for v in args.values())
    pages = str(args.get("pages", ""))
    for path in sorted(set(PATH.findall(text))):
      if "/" in path:
        found.setdefault((path, pages), []).append(tool)

  # 2. One row per document and pages: times read, average returned, the tool calls and model calls behind it.
  rows = []
  for (document, pages), tools in found.items():
    returned = [t.returned_chars for t in tools if t.returned_chars is not None]
    calls = sorted({t.call_seq for t in tools if t.call_seq is not None})
    rows.append(DocumentRead(document=document, pages=pages, times=len(tools),
                             returned_chars=round(sum(returned) / len(returned)) if returned else None,
                             tools=[t.index for t in tools], calls=calls))
  return sorted(rows, key=lambda r: (-r.times, r.document))

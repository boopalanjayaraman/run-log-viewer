"""The log file behind a run, for the run header panel: where it is, how big, what records it holds, and its first and
last records exactly as written. Read only when the panel is opened."""

import json
import os
from collections import Counter

from entities import LogFileInfo, Run
from export import log_lines

# Records shown raw at the top (header) and bottom (footer) of the panel.
HEADER_RECORDS = ("run_start",)
FOOTER_RECORDS = ("run_end", "graded")


def log_file_info(run: Run) -> LogFileInfo:
  # 1. A run read from a kit folder: the files it was read from.
  lines = log_lines(run)
  if lines is None:
    return LogFileInfo(path=run.header.path, size_bytes=None, format=run.header.source, files_read=run.files_read)

  # 2. A run log: size, and each line's record type; the header and footer lines kept as written.
  size = len(run.raw_text.encode("utf8")) if run.raw_text is not None else os.path.getsize(run.header.path)
  info = LogFileInfo(path=run.header.path, size_bytes=size, format=run.header.source, files_read=run.files_read)
  counts: Counter = Counter()
  for line in lines:
    try:
      kind = json.loads(line).get("record", "?")
    except ValueError:
      kind = "unreadable line"
    counts[kind] += 1
    if kind in HEADER_RECORDS and not info.raw_header:
      info.raw_header = line
    if kind in FOOTER_RECORDS:
      info.raw_footer.append(line)
  info.record_counts = dict(counts)
  info.complete = run.has_run_end
  return info

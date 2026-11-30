"""Reads a per-call counts log (models.jsonl, FORMAT.md "Other logs") into calls: numbers only, no requests."""

import json

from entities import Call
from trace_reader import is_summary_label


def read_counts(text: str) -> list[Call]:
  calls = []
  for line in text.splitlines():
    # 1. One call per line; an unreadable line is skipped.
    try:
      row = json.loads(line)
    except ValueError:
      continue

    # 2. The numbers it holds; the request and reply stay None (not logged).
    calls.append(Call(
        seq=len(calls) + 1, role=row.get("phase", ""), purpose=row.get("label", ""), end_time=row.get("time"),
        duration_s=row.get("seconds"), input_tokens=row.get("input_tokens") or 0,
        cached_tokens=row.get("cached_tokens") or 0, output_tokens=row.get("output_tokens") or 0,
        thinking_tokens=row.get("thinking_tokens"), cost_usd=row.get("dollars"), retries=row.get("retries"),
        outcome=row.get("outcome", ""), is_summary=is_summary_label(row.get("label", "")),
        raw_usage=row.get("raw_usage")))
  return calls

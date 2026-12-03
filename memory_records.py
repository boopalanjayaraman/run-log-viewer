"""Working memory's records: requirements, facts, findings, decisions, calculations, work items and precedence; and
one record's versions with its source page, the quote highlighted where it is found. Read-only (memory_db).

Decisions:
  - A quote is looked for as exact text after joining line breaks (runs of white space match any white space), the
    way the harness's quote check compares it. The highlight is drawn only where it is found; nothing is guessed.
  - When it is not found, the page line sharing the most words with the quote is shown, labelled as not a match.
  - A record's page is written as a number ("12") or as intake writes locations ("p12", "sheet Rates"); both are tried.
"""

import re

from entities import RecordDetail, RecordVersion, TablePage
from memory_db import select
from memory_documents import parsed

WORD = re.compile(r"\w+")
# Record columns shown in the list (the current version of each record).
LIST_COLUMNS = ("id", "kind", "version", "wording", "work_item", "status", "source_document", "source_page", "clause",
                "quote", "quote_checked")


def records(path: str) -> TablePage:
  """Every record's current version, with the id of its source document when that is an input document."""
  rows = select(path, f"SELECT {', '.join('r.' + c for c in LIST_COLUMNS)}, d.id AS source_document_id "
                "FROM records r LEFT JOIN documents d ON d.path = r.source_document WHERE r.current = 1 "
                "ORDER BY r.kind, r.row")
  columns = list(LIST_COLUMNS) + ["source_document_id"]
  return TablePage(columns=columns, rows=[list(r.values()) for r in rows], total=len(rows), limit=len(rows))


def record_detail(path: str, record_id: str, version: int | None) -> RecordDetail:
  """A record: its versions (fields that changed tinted), and the shown version's source page with the quote."""
  # 1. Every version, oldest first, with the fields that changed from the one before.
  rows = select(path, "SELECT * FROM records WHERE id = ? ORDER BY version", (record_id,))
  if not rows:
    raise KeyError(f"no record {record_id}")
  detail = RecordDetail()
  previous = None
  for row in rows:
    row["fields"] = parsed(row.get("fields"))
    changed = [k for k in row if previous is not None and k not in ("row", "version", "current") and
               row[k] != previous[k]]
    detail.versions.append(RecordVersion(version=row["version"], current=bool(row["current"]), row=row,
                                         changed=changed))
    previous = row

  # 2. The version to show: the one asked for, else the current one.
  shown = next((v for v in detail.versions if v.version == version), None) or \
      next((v for v in detail.versions if v.current), detail.versions[-1])
  detail.shown_version = shown.version

  # 3. Its source page, and the quote on it.
  record = shown.row
  document = select(path, "SELECT id FROM documents WHERE path = ?", (record.get("source_document") or "",))
  if not document:
    return detail
  detail.source_document_id = document[0]["id"]
  page = source_page(path, detail.source_document_id, str(record.get("source_page") or ""))
  if page is None:
    return detail
  detail.source_page = page
  locate_quote(detail, page["text"] or "", record.get("quote") or "")

  # 4. Where not found here: the other pages of the document that hold it.
  if not detail.quote_found and record.get("quote"):
    pattern = quote_pattern(record["quote"])
    for other in select(path, "SELECT location, text FROM pages WHERE document_id = ? ORDER BY id",
                        (detail.source_document_id,)):
      if pattern.search(other["text"] or ""):
        detail.found_on.append(other["location"])
  return detail


def source_page(path: str, document_id: int, page: str) -> dict | None:
  """The page a record cites, by its location as written or as intake writes it ("12" -> "p12")."""
  candidates = (page, f"p{page}") if page and not page.startswith("p") else (page,)
  for location in candidates:
    found = select(path, "SELECT id, location, heading, text FROM pages WHERE document_id = ? AND location = ?",
                   (document_id, location))
    if found:
      return found[0]
  return None


def quote_pattern(quote: str) -> re.Pattern:
  """The quote as a pattern: its words in order, any white space between them (see Decisions)."""
  words = quote.split()
  return re.compile(r"\s+".join(re.escape(w) for w in words)) if words else re.compile(r"(?!)")


def locate_quote(detail: RecordDetail, text: str, quote: str) -> None:
  """The page text as [highlighted?, text] pieces; or, when the quote is not on it, the closest line by shared words."""
  # 1. Found: three pieces, the quote highlighted.
  match = quote_pattern(quote).search(text) if quote else None
  if match:
    detail.quote_found = True
    detail.page_parts = [[False, text[:match.start()]], [True, match.group(0)], [False, text[match.end():]]]
    return

  # 2. Not found: the page as is, and the line sharing the most words with the quote (labelled as not a match).
  detail.page_parts = [[False, text]]
  wanted = set(WORD.findall(quote.lower()))
  best, best_score = "", 0
  for line in text.splitlines():
    score = len(wanted & set(WORD.findall(line.lower())))
    if score > best_score:
      best, best_score = line.strip(), score
  detail.closest_line = best

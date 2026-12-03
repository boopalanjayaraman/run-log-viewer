"""Working memory's documents: every input file as intake recorded it, and one document's pages, tables, geometry
and the records citing it. Read-only (memory_db)."""

import json
from typing import Any

from entities import DocumentDetail, GeometryData, GeometryLayer, PageFind, TablePage
from memory_db import columns_of, count, select

# Entities sent for a drawing's plot and list at most (drawings with more are labelled as cut).
MAX_ENTITIES = 20_000


def documents(path: str) -> TablePage:
  """Every input document, ranked first (precedence rank, then the rest in intake order)."""
  rows = select(path, "SELECT * FROM documents ORDER BY rank IS NULL, rank, id")
  columns = list(rows[0].keys()) if rows else []
  return TablePage(columns=columns, rows=[list(r.values()) for r in rows], total=len(rows), limit=len(rows))


def document_detail(path: str, document_id: int) -> DocumentDetail:
  """One document: its row, the basis of its precedence, and how much memory holds for it."""
  # 1. Its row.
  found = select(path, "SELECT * FROM documents WHERE id = ?", (document_id,))
  if not found:
    raise KeyError(f"no document {document_id}")
  document = found[0]
  detail = DocumentDetail(document=document)

  # 2. The basis of its precedence (a JSON object: document, page, clause, quote), and that document's id.
  if document.get("basis"):
    detail.basis = parsed(document["basis"])
    basis_doc = select(path, "SELECT id FROM documents WHERE path = ?", ((detail.basis or {}).get("document", ""),))
    detail.basis_document_id = basis_doc[0]["id"] if basis_doc else None

  # 3. The counts for its tabs.
  detail.counts = {
      "pages": count(path, "SELECT COUNT(*) AS n FROM pages WHERE document_id = ?", (document_id,)),
      "tables": count(path, "SELECT COUNT(*) AS n FROM doc_tables WHERE document_id = ?", (document_id,)),
      "geometry": count(path, "SELECT COUNT(*) AS n FROM geometry WHERE document_id = ?", (document_id,)),
      "records": count(path, "SELECT COUNT(*) AS n FROM records WHERE current = 1 AND source_document = ?",
                       (document["path"],)),
  }
  return detail


def pages(path: str, document_id: int, offset: int, limit: int) -> TablePage:
  """A window of a document's pages, in order (a long document is read a window at a time)."""
  rows = select(path, "SELECT * FROM pages WHERE document_id = ? ORDER BY id LIMIT ? OFFSET ?",
                (document_id, limit, offset))
  total = count(path, "SELECT COUNT(*) AS n FROM pages WHERE document_id = ?", (document_id,))
  return TablePage(columns=columns_of(path, "pages"), rows=[list(r.values()) for r in rows], total=total,
                   offset=offset, limit=limit)


def find_in_document(path: str, document_id: int, query: str) -> PageFind:
  """The positions of the pages holding a text (any case), and how many times it occurs in the whole document."""
  found = PageFind(query=query)
  if not query:
    return found
  wanted = query.lower()
  rows = select(path, "SELECT heading, text FROM pages WHERE document_id = ? ORDER BY id", (document_id,))
  for position, row in enumerate(rows):
    hits = (row["text"] or "").lower().count(wanted) + (row["heading"] or "").lower().count(wanted)
    if hits:
      found.positions.append(position)
      found.hits += hits
  return found


def document_tables(path: str, document_id: int) -> TablePage:
  """A document's tables, each with its rows and formulas parsed (formulas: same shape as rows, "" for none)."""
  rows = select(path, "SELECT * FROM doc_tables WHERE document_id = ? ORDER BY id", (document_id,))
  for row in rows:
    row["rows"] = parsed(row.get("rows")) or []
    row["formulas"] = parsed(row.get("formulas")) or []
  columns = list(rows[0].keys()) if rows else ["id", "document_id", "location", "title", "rows", "formulas"]
  return TablePage(columns=columns, rows=[list(r.values()) for r in rows], total=len(rows), limit=len(rows))


def geometry(path: str, document_id: int) -> GeometryData:
  """A drawing's layers (entities counted by kind) and its entities with their points and text."""
  # 1. The layers.
  data = GeometryData()
  counts = select(path, "SELECT layer, kind, COUNT(*) AS n FROM geometry WHERE document_id = ? GROUP BY layer, kind "
                  "ORDER BY layer", (document_id,))
  layers: dict[str, GeometryLayer] = {}
  for row in counts:
    layers.setdefault(row["layer"], GeometryLayer(name=row["layer"])).counts[row["kind"]] = row["n"]
    data.total += row["n"]
  data.layers = list(layers.values())

  # 2. The entities (capped; see MAX_ENTITIES), points as [[x, y] ...] and text from the attributes.
  rows = select(path, "SELECT id, layer, kind, coordinates, attributes FROM geometry WHERE document_id = ? "
                "ORDER BY id LIMIT ?", (document_id, MAX_ENTITIES))
  for row in rows:
    attributes = parsed(row["attributes"]) or {}
    data.entities.append({"id": row["id"], "layer": row["layer"], "kind": row["kind"],
                          "points": parsed(row["coordinates"]) or [], "text": attributes.get("text", ""),
                          "attributes": attributes})
  data.shown = len(data.entities)
  return data


def citing_records(path: str, document_path: str) -> TablePage:
  """The current records whose source is this document."""
  rows = select(path, "SELECT id, kind, wording, work_item, status, source_page, clause, quote, quote_checked "
                "FROM records WHERE current = 1 AND source_document = ? ORDER BY kind, id", (document_path,))
  columns = ["id", "kind", "wording", "work_item", "status", "source_page", "clause", "quote", "quote_checked"]
  return TablePage(columns=columns, rows=[list(r.values()) for r in rows], total=len(rows), limit=len(rows))


def parsed(value: Any) -> Any:
  """A JSON text as its value (the text itself when it is not JSON; None for nothing)."""
  if value is None or value == "":
    return None
  try:
    return json.loads(value)
  except (TypeError, ValueError):
    return value

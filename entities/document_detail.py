"""DocumentDetail: one input document as intake recorded it, with its precedence and what memory holds for it."""

from dataclasses import dataclass, field
from typing import Any


@dataclass
class DocumentDetail:
  document: dict[str, Any]                # its row in the documents table
  basis: dict[str, Any] | None = None     # the clause and quote that settle its precedence (None: not recorded)
  basis_document_id: int | None = None    # the document the basis is in, when it is an input document
  counts: dict[str, int] = field(default_factory=dict)   # pages, tables, geometry, records citing it

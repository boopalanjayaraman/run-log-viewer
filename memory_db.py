"""A run's working memory (its memory.db copy), read-only: tables and views, a table browsed, and read-only queries.

Decisions:
  - Two guards keep the file unchanged: it is opened read-only (SQLite's mode=ro), and an authorizer refuses every
    action but reading, so nothing on the page can change it even if a statement got past the first check.
  - A query must be a single SELECT (or WITH ... SELECT); anything else is refused before it reaches the database, and
    the refusal names the first keyword found.
  - A connection is opened per request: the server answers requests on several threads, and an opened connection is
    cheap next to reading the rows.
"""

import pathlib
import re
import sqlite3
from typing import Any

from entities import TableInfo, TablePage

# Authorizer actions allowed: reading, SELECT, functions, recursive CTEs, and three pragmas that only read.
ALLOWED_ACTIONS = {sqlite3.SQLITE_READ, sqlite3.SQLITE_SELECT, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE}
ALLOWED_PRAGMAS = {"table_info", "table_xinfo", "data_version"}   # data_version: read by full-text indexes
# Rows a query or a browsed page may return at most.
MAX_ROWS = 500
COMMENT = re.compile(r"(--[^\n]*|/\*.*?\*/)", re.S)


def authorize(action: int, arg1: Any, _arg2: Any, _db: Any, _trigger: Any) -> int:
  """The second guard: only reading is allowed (see Decisions)."""
  if action in ALLOWED_ACTIONS:
    return sqlite3.SQLITE_OK
  if action == sqlite3.SQLITE_PRAGMA and arg1 in ALLOWED_PRAGMAS:
    return sqlite3.SQLITE_OK
  return sqlite3.SQLITE_DENY


def connect(path: str) -> sqlite3.Connection:
  """The database, opened read-only, with the read-only authorizer."""
  uri = pathlib.Path(path).absolute().as_uri() + "?mode=ro"
  connection = sqlite3.connect(uri, uri=True)
  connection.set_authorizer(authorize)
  return connection


def select(path: str, sql: str, params: tuple = ()) -> list[dict[str, Any]]:
  """Rows of a SELECT the viewer itself makes, as dicts."""
  connection = connect(path)
  try:
    connection.row_factory = sqlite3.Row
    return [dict(row) for row in connection.execute(sql, params).fetchall()]
  finally:
    connection.close()


def count(path: str, sql: str, params: tuple = ()) -> int:
  """The number a COUNT query (selecting it as n) gives."""
  return select(path, sql, params)[0]["n"]


def columns_of(path: str, table: str) -> list[str]:
  """A table's column names."""
  return [row["name"] for row in select(path, f"PRAGMA table_info({quoted(table)})")]


def quoted(name: str) -> str:
  """A table or column name as an SQL identifier."""
  return '"' + name.replace('"', '""') + '"'


def list_tables(path: str) -> list[TableInfo]:
  """Every table and view, with its row count and columns."""
  connection = connect(path)
  try:
    found = connection.execute("SELECT type, name, sql FROM sqlite_master WHERE type IN ('table', 'view') "
                               "AND name NOT LIKE 'sqlite_%' ORDER BY type, name").fetchall()
    tables = []
    for kind, name, sql in found:
      # A full-text index and its parts are marked apart from the tables the harness writes.
      is_index = "VIRTUAL TABLE" in (sql or "").upper() or re.search(r"_fts(_|$)", name) is not None
      rows = connection.execute(f"SELECT COUNT(*) FROM {quoted(name)}").fetchone()[0]
      columns = [c[1] for c in connection.execute(f"PRAGMA table_info({quoted(name)})")]
      tables.append(TableInfo(name=name, type="search index" if is_index else kind, rows=rows, columns=columns,
                              sql=sql or ""))
    return tables
  finally:
    connection.close()


def browse(path: str, table: str, offset: int, limit: int, sort: str = "", descending: bool = False,
           filters: dict[str, str] | None = None, search: str = "") -> TablePage:
  """A page of a table: sorted by a column, filtered by column values (contains, all together), searched over all
  columns."""
  connection = connect(path)
  try:
    # 1. The table and its columns; names are checked against the database, never taken as given.
    names = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type IN ('table', 'view')")}
    if table not in names:
      raise ValueError(f"no table {table}")
    columns = [c[1] for c in connection.execute(f"PRAGMA table_info({quoted(table)})")]

    # 2. The conditions: each column filter, and the search over every column.
    conditions, params = [], []
    for column, value in (filters or {}).items():
      if column in columns and value:
        conditions.append(f"CAST({quoted(column)} AS TEXT) LIKE ? ESCAPE '\\'")
        params.append(like(value))
    if search:
      conditions.append("(" + " OR ".join(f"CAST({quoted(c)} AS TEXT) LIKE ? ESCAPE '\\'" for c in columns) + ")")
      params += [like(search)] * len(columns)
    where = " WHERE " + " AND ".join(conditions) if conditions else ""

    # 3. The count, then the page.
    total = connection.execute(f"SELECT COUNT(*) FROM {quoted(table)}{where}", params).fetchone()[0]
    order = f" ORDER BY {quoted(sort)} {'DESC' if descending else 'ASC'}" if sort in columns else ""
    limit = min(limit, MAX_ROWS)
    rows = connection.execute(f"SELECT * FROM {quoted(table)}{where}{order} LIMIT ? OFFSET ?",
                              params + [limit, offset]).fetchall()
    return TablePage(columns=columns, rows=[list(r) for r in rows], total=total, offset=offset, limit=limit)
  finally:
    connection.close()


def like(text: str) -> str:
  """A contains-match pattern for LIKE, with its wildcards escaped."""
  return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def run_query(path: str, sql: str, offset: int, limit: int) -> TablePage:
  """A read-only query's result, paged like a table."""
  # 1. The first guard: a single SELECT or WITH ... SELECT.
  statement = COMMENT.sub(" ", sql).strip().rstrip(";").strip()
  first = (statement.split(None, 1) or [""])[0].upper()
  if first not in ("SELECT", "WITH"):
    raise ValueError(f"Read-only: only SELECT is allowed. The statement starts with {first or 'nothing'}.")

  # 2. The query, paged by wrapping it (the authorizer is the second guard).
  connection = connect(path)
  try:
    limit = min(limit, MAX_ROWS)
    total = connection.execute(f"SELECT COUNT(*) FROM ({statement})").fetchone()[0]
    cursor = connection.execute(f"SELECT * FROM ({statement}) LIMIT ? OFFSET ?", (limit, offset))
    columns = [d[0] for d in cursor.description]
    return TablePage(columns=columns, rows=[list(r) for r in cursor.fetchall()], total=total, offset=offset,
                     limit=limit)
  except sqlite3.DatabaseError as exc:
    if "not authorized" in str(exc):
      raise ValueError("Read-only: the query tried something other than reading, and was refused.") from exc
    raise ValueError(f"SQL error: {exc}") from exc
  finally:
    connection.close()

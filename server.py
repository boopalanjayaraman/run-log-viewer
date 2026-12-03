"""The viewer's local web server: the page (static/) and a small JSON API over the runs.

Decisions:
  - Listens on 127.0.0.1 only: nothing is reachable from another machine, and nothing is sent anywhere.
  - Read-only: no route writes a log file. A file dropped on the page is read into memory (see run_log_source.py).
  - Content is sent only when a call or a piece of it is opened, so a large run's list and charts load quickly.
  - Routing only: each route hands over to the module that builds its answer.
"""

import dataclasses
import json
import os
import re
import urllib.parse
from http.server import BaseHTTPRequestHandler
from typing import Any, Callable

from call_view import call_detail, find_call, search_calls, text_part
from compare import compare_calls, diff_texts
from export import export_call, export_run
from flags import DEFAULTS
from log_file import log_file_info
from memory_db import browse, list_tables, run_query
from memory_documents import citing_records, document_detail, document_tables, documents, find_in_document, geometry
from memory_documents import pages
from memory_records import record_detail, records
from plan_view import plan_data
from run_data import memory_path, run_data_info
from run_files import file_tree, preview, read_bytes
from run_finder import RunFinder
from run_view import run_page

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml"}
# How much of an export the dialog's preview shows.
PREVIEW_CHARS = 20_000


def plain(value: Any) -> Any:
  """Data classes as plain JSON-ready values."""
  if dataclasses.is_dataclass(value):
    return dataclasses.asdict(value)
  if isinstance(value, list):
    return [plain(v) for v in value]
  return value


class Handler(BaseHTTPRequestHandler):
  finder: RunFinder   # set by viewer.py

  # ------------------------------------------------------------------------------------------ routing
  def do_GET(self):  # pylint: disable=invalid-name
    url = urllib.parse.urlparse(self.path)
    query = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
    routes: dict[str, Callable] = {
        "/api/runs": self.runs, "/api/run": self.run, "/api/call": self.call, "/api/text": self.text,
        "/api/search": self.search, "/api/compare-calls": self.compare, "/api/log-file": self.log_file,
        "/api/export": self.export, "/api/run-data": self.run_data, "/api/plan": self.plan,
        "/api/memory/tables": self.memory_tables, "/api/memory/table": self.memory_table,
        "/api/memory/documents": self.memory_documents, "/api/memory/document": self.memory_document,
        "/api/memory/pages": self.memory_pages, "/api/memory/find": self.memory_find,
        "/api/memory/doc-tables": self.memory_doc_tables, "/api/memory/geometry": self.memory_geometry,
        "/api/memory/citing": self.memory_citing, "/api/memory/records": self.memory_records,
        "/api/memory/record": self.memory_record, "/api/files": self.files, "/api/file": self.file,
        "/api/file-raw": self.file_raw}
    if url.path in routes:
      self.answer(routes[url.path], query)
    else:
      self.static(url.path)

  def do_POST(self):  # pylint: disable=invalid-name
    url = urllib.parse.urlparse(self.path)
    query = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
    body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode("utf-8", "replace")
    routes: dict[str, Callable] = {"/api/diff": self.diff, "/api/open": self.open_file, "/api/folder": self.folder,
                                   "/api/memory/query": self.memory_query}
    if url.path in routes:
      self.answer(lambda q: routes[url.path](q, body), query)
    else:
      self.send_error(404)

  # ------------------------------------------------------------------------------------------ API
  def runs(self, _query):
    return self.finder.listing()

  def folder(self, _query, body):
    """Scan another folder (in memory only), and list its runs."""
    path = os.path.expanduser(json.loads(body).get("path", "").strip())
    self.finder.set_folder(path)
    return self.finder.listing()

  def run(self, query):
    """A run's numbers, charts, flags and lists, with the flag sizes given in the query."""
    limits = {}
    for key in DEFAULTS:
      if query.get(key):
        # A whole number stays a whole number, so the flags read "100,000", not "100,000.0".
        number = float(query[key])
        limits[key] = int(number) if number.is_integer() else number
    return run_page(self.get_run(query), limits)

  def call(self, query):
    return call_detail(self.get_run(query), int(query["seq"]))

  def text(self, query):
    seq = int(query["seq"]) if query.get("seq") else None
    return text_part(self.get_run(query), seq, query["part"])

  def search(self, query):
    return {"calls": search_calls(self.get_run(query), query.get("q", ""))}

  def compare(self, query):
    run_a, run_b = self.get_run({"id": query["a"]}), self.get_run({"id": query["b"]})
    return compare_calls(run_a, find_call(run_a, int(query["sa"])), run_b, find_call(run_b, int(query["sb"])))

  def diff(self, _query, body):
    texts = json.loads(body)
    return diff_texts(texts.get("left", ""), texts.get("right", ""))

  def log_file(self, query):
    return log_file_info(self.get_run(query))

  def open_file(self, query, body):
    run = self.finder.add_file(query.get("name", "dropped file"), body)
    return {"run_id": run.header.run_id}

  def export(self, query):
    """A call or run as a file: a preview (JSON), the whole text (to copy), or a download (to save)."""
    # 1. The file.
    run = self.get_run(query)
    if query.get("what") == "call":
      file = export_call(run, int(query["seq"]), query.get("format", "md"))
    else:
      file = export_run(run, query.get("format", "md"))

    # 2. As asked.
    mode = query.get("mode", "preview")
    if mode == "download":
      return self.download(file.text, file.name)
    if mode == "text":
      return self.send_text(file.text)
    return {"name": file.name, "chars": len(file.text), "bytes": len(file.text.encode("utf8", "surrogatepass")),
            "preview": file.text[:PREVIEW_CHARS], "clipped": len(file.text) > PREVIEW_CHARS,
            "matches_sent": file.matches_sent}

  # ------------------------------------------------------------------------------------------ run data
  def run_data(self, query):
    return run_data_info(self.get_run(query))

  def plan(self, query):
    run = self.get_run(query)
    return plan_data(run, memory_path(run))

  def memory_tables(self, query):
    return list_tables(self.get_memory(query))

  def memory_table(self, query):
    """A page of a table: sort, column filters ("f.<column>"), search."""
    filters = {k[2:]: v for k, v in query.items() if k.startswith("f.")}
    return browse(self.get_memory(query), query["table"], int(query.get("offset", 0)), int(query.get("limit", 50)),
                  query.get("sort", ""), query.get("desc") == "1", filters, query.get("search", ""))

  def memory_query(self, query, body):
    asked = json.loads(body)
    return run_query(self.get_memory(query), asked.get("sql", ""), int(asked.get("offset", 0)),
                     int(asked.get("limit", 50)))

  def memory_documents(self, query):
    return documents(self.get_memory(query))

  def memory_document(self, query):
    return document_detail(self.get_memory(query), int(query["doc"]))

  def memory_pages(self, query):
    return pages(self.get_memory(query), int(query["doc"]), int(query.get("offset", 0)), int(query.get("limit", 20)))

  def memory_find(self, query):
    return find_in_document(self.get_memory(query), int(query["doc"]), query.get("q", ""))

  def memory_doc_tables(self, query):
    return document_tables(self.get_memory(query), int(query["doc"]))

  def memory_geometry(self, query):
    return geometry(self.get_memory(query), int(query["doc"]))

  def memory_citing(self, query):
    return citing_records(self.get_memory(query), query["path"])

  def memory_records(self, query):
    return records(self.get_memory(query))

  def memory_record(self, query):
    version = int(query["v"]) if query.get("v") else None
    return record_detail(self.get_memory(query), query["rid"], version)

  def files(self, query):
    return file_tree(self.get_folder(query))

  def file(self, query):
    return preview(self.get_folder(query), query["path"])

  def file_raw(self, query):
    """A file of the run folder, byte for byte."""
    name = query["path"].rsplit("!", 1)[-1].rsplit("/", 1)[-1]
    return self.download_bytes(read_bytes(self.get_folder(query), query["path"]), name)

  # ------------------------------------------------------------------------------------------ helpers
  def get_memory(self, query):
    path = memory_path(self.get_run(query))
    if not path:
      raise KeyError("this run has no memory copy next to its log")
    return path

  def get_folder(self, query):
    folder = self.get_run(query).run_folder
    if not folder:
      raise KeyError("this run has no folder (a file opened on its own)")
    return folder

  def get_run(self, query):
    run = self.finder.run(query["id"])
    if run is None:
      raise KeyError(f"no run {query['id']}")
    return run

  def answer(self, route, query):
    """Runs a route and sends its answer as JSON (or the download it already sent); an error as JSON too."""
    try:
      data = route(query)
    except (KeyError, StopIteration, ValueError, IndexError, OSError, RuntimeError) as exc:
      return self.reply(404, json.dumps({"error": f"{type(exc).__name__}: {exc}"}), "application/json")
    if isinstance(data, tuple):   # already sent (a download or plain text)
      return None
    return self.reply(200, json.dumps(plain(data), default=plain), "application/json")

  def download(self, text, name):
    return self.download_bytes(text.encode("utf-8", "surrogatepass"), name)

  def download_bytes(self, body, name):
    # The file name in the header: letters, digits, dots and dashes only (headers carry Latin-1 only).
    safe_name = re.sub(r"[^\w.\-]+", "_", name, flags=re.ASCII) or "download"
    self.send_response(200)
    self.send_header("Content-Type", "application/octet-stream")
    self.send_header("Content-Disposition", f'attachment; filename="{safe_name}"')
    self.send_header("Content-Length", str(len(body)))
    self.end_headers()
    self.wfile.write(body)
    return ("sent",)

  def send_text(self, text):
    self.reply(200, text, "text/plain")
    return ("sent",)

  def static(self, path):
    name = "index.html" if path in ("/", "") else os.path.basename(path)
    file = os.path.join(STATIC, name)
    if not os.path.isfile(file):
      return self.send_error(404)
    with open(file, encoding="utf8") as f:
      return self.reply(200, f.read(), TYPES.get(os.path.splitext(name)[1], "text/plain"))

  def reply(self, status, text, kind):
    body = text.encode("utf-8", "surrogatepass")
    self.send_response(status)
    self.send_header("Content-Type", kind + "; charset=utf-8")
    self.send_header("Content-Length", str(len(body)))
    self.send_header("Cache-Control", "no-store")
    self.end_headers()
    self.wfile.write(body)

  def log_message(self, format, *args):  # pylint: disable=redefined-builtin
    pass   # quiet: the terminal shows only the address

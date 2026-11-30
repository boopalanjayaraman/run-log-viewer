"""The viewer's local web server: the page (static/) and a small JSON API over the runs.

Decisions:
  - Listens on 127.0.0.1 only: nothing is reachable from another machine, and nothing is sent anywhere.
  - Read-only: no route writes a file. A file dropped on the page is read into memory only.
  - Content is sent only when a call is opened, so a large run's list and charts load quickly.
"""

import dataclasses
import hashlib
import json
import os
import urllib.parse
from http.server import BaseHTTPRequestHandler
from typing import Any

from compare import compare_calls, diff_texts
from flags import DEFAULTS, find_flags
from messages import approx_tokens, message_text, request_messages, request_text
from reads import documents_read
from run_finder import RunFinder
from summary import cost_by_token_type, series, totals

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css"}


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
    routes = {"/api/runs": self.runs, "/api/run": self.run, "/api/call": self.call, "/api/tool": self.tool,
              "/api/compare-calls": self.compare, "/api/export-run": self.export_run,
              "/api/export-call": self.export_call}
    if url.path in routes:
      self.answer(routes[url.path], query)
    else:
      self.static(url.path)

  def do_POST(self):  # pylint: disable=invalid-name
    url = urllib.parse.urlparse(self.path)
    body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode("utf-8", "replace")
    if url.path == "/api/diff":
      texts = json.loads(body)
      self.answer(lambda _: diff_texts(texts.get("left", ""), texts.get("right", "")), {})
    elif url.path == "/api/open":
      name = urllib.parse.parse_qs(url.query).get("name", ["dropped file"])[0]
      self.answer(lambda _: {"run_id": self.finder.add_file(name, body).header.run_id}, {})
    else:
      self.send_error(404)

  # ------------------------------------------------------------------------------------------ API
  def runs(self, _query):
    return self.finder.rows()

  def run(self, query):
    """A run's summary, calls (numbers only), tool calls (sizes only), documents read, charts and flags."""
    run = self.get_run(query)
    overall, roles = totals(run)
    limits = {k: float(query[k]) for k in DEFAULTS if query.get(k)}
    calls = [{k: v for k, v in dataclasses.asdict(c).items() if k not in ("message_ids", "reply", "raw_usage")}
             | {"logged_request": c.message_ids is not None} for c in run.calls]
    tools = [{k: v for k, v in dataclasses.asdict(t).items() if k != "result_text"} for t in run.tools]
    return {"header": run.header, "grade": run.grade, "missing": run.missing, "totals": overall, "roles": roles,
            "cost_split": cost_by_token_type(run), "series": series(run), "calls": calls, "tools": tools,
            "documents": documents_read(run), "flags": find_flags(run, limits), "flag_limits": {**DEFAULTS, **limits}}

  def call(self, query):
    """One call in full: what was sent (rebuilt and checked), what came back, its tool calls, and its numbers."""
    run = self.get_run(query)
    call = self.get_call(run, query)
    result: dict[str, Any] = {"call": call, "missing": []}

    # 1. The request, rebuilt from the stored messages and checked against the hash of what was sent.
    messages = request_messages(run, call)
    if messages is None:
      result["missing"].append("the request was not logged")
    else:
      sent = hashlib.sha256(request_text(messages).encode("utf-8", "surrogatepass")).hexdigest()
      result["request_matches_sent"] = sent == call.request_sha256 if call.request_sha256 else None
      before = self.previous_ids(run, call)
      result["messages"] = [{"index": n, "message_id": i, "role": m.get("role"), "text": message_text(m),
                             "original": m, "chars": len(message_text(m)),
                             "approx_tokens": approx_tokens(len(message_text(m))),
                             "same_as_call": before.get(i)} for n, (i, m) in enumerate(zip(call.message_ids, messages), 1)]
      chars = sum(m["chars"] for m in result["messages"])
      result["size_check"] = {"chars": chars, "approx_tokens": approx_tokens(chars),
                              "logged_input_tokens": call.input_tokens,
                              "chars_per_logged_token": chars / call.input_tokens if call.input_tokens else None}
      result["tools_offered"] = run.tool_lists.get(call.tools_id, [])
    if call.reply is None:
      result["missing"].append("the reply was not logged")

    # 2. The tool calls it asked for, with what each returned to the model.
    result["tool_uses"] = [{**dataclasses.asdict(t), "returned_text": message_text(run.messages.get(t.message_id, {}))}
                           for t in run.tools if t.call_seq == call.seq]
    return result

  def tool(self, query):
    """One tool call's result: what the model got back (trace) or the full result (kit trajectory)."""
    run = self.get_run(query)
    tool = run.tools[int(query["index"]) - 1]
    if tool.message_id:
      return {"tool": tool.index, "text": message_text(run.messages.get(tool.message_id, {})), "what": "returned to the model"}
    return {"tool": tool.index, "text": tool.result_text or "",
            "what": "the kit trajectory's copy of the result (can be cut; what the model saw: not logged)"}

  def compare(self, query):
    run_a, run_b = self.finder.run(query["a"]), self.finder.run(query["b"])
    call_a = self.get_call(run_a, {"seq": query["sa"]})
    call_b = self.get_call(run_b, {"seq": query["sb"]})
    return compare_calls(run_a, call_a, run_b, call_b)

  def export_run(self, query):
    """The run's log file exactly as written (a trace), or the run as read (older runs)."""
    run = self.get_run(query)
    if os.path.isfile(run.header.path):
      with open(run.header.path, encoding="utf8") as f:
        return self.download(f.read(), os.path.basename(run.header.path))
    return self.download(json.dumps(plain(dataclasses.asdict(run)), indent=1), "run.json")

  def export_call(self, query):
    """One call: its record as written, and the full request and reply."""
    run = self.get_run(query)
    call = self.get_call(run, query)
    data = {"record": json.loads(run.lines[call.call_id]) if call.call_id in run.lines else dataclasses.asdict(call),
            "request": {"messages": request_messages(run, call), "tools": run.tool_lists.get(call.tools_id, [])},
            "reply": call.reply}
    return self.download(json.dumps(data, indent=1), f"call-{call.seq}.json")

  # ------------------------------------------------------------------------------------------ helpers
  def get_run(self, query):
    run = self.finder.run(query["id"])
    if run is None:
      raise KeyError(f"no run {query['id']}")
    return run

  @staticmethod
  def get_call(run, query):
    seq = int(query["seq"])
    return next(c for c in run.calls if c.seq == seq)

  @staticmethod
  def previous_ids(run, call):
    """The messages also sent by the call before (message id -> that call's number), to fold repeats."""
    before = [c for c in run.calls if c.seq < call.seq and c.message_ids is not None]
    return {i: before[-1].seq for i in before[-1].message_ids} if before else {}

  def answer(self, route, query):
    try:
      data = route(query)
    except (KeyError, StopIteration, ValueError, IndexError) as exc:
      return self.reply(404, json.dumps({"error": str(exc)}), "application/json")
    if isinstance(data, tuple):   # a download, already prepared
      return None
    return self.reply(200, json.dumps(plain(data), default=plain), "application/json")

  def download(self, text, name):
    self.send_response(200)
    self.send_header("Content-Type", "application/octet-stream")
    self.send_header("Content-Disposition", f'attachment; filename="{name}"')
    body = text.encode("utf-8", "surrogatepass")
    self.send_header("Content-Length", str(len(body)))
    self.end_headers()
    self.wfile.write(body)
    return ("download",)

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
    self.end_headers()
    self.wfile.write(body)

  def log_message(self, format, *args):  # pylint: disable=redefined-builtin
    pass   # quiet: the terminal shows only the address

"""Offline tests of the viewer, on a synthetic trace and a synthetic kit trial folder (no real run content).

Run: python3 -m unittest discover -s tests -t .   (from the run-log-viewer folder)
"""

import hashlib
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from compare import compare_calls, diff_texts  # pylint: disable=wrong-import-position
from flags import find_flags  # pylint: disable=wrong-import-position
from kit_reader import read_trial  # pylint: disable=wrong-import-position
from messages import request_messages, request_text  # pylint: disable=wrong-import-position
from run_finder import RunFinder  # pylint: disable=wrong-import-position
from server import Handler  # pylint: disable=wrong-import-position
from summary import totals  # pylint: disable=wrong-import-position
from trace_reader import read_trace  # pylint: disable=wrong-import-position

RUN = "00000000-0000-4000-8000-000000000001"


def write_trace(folder: str) -> str:
  """A three-call trace as a writer would make it: messages stored once, each call referring to them."""
  records, stored = [], set()

  def message(m):
    text = json.dumps(m)
    mid = hashlib.sha256(text.encode()).hexdigest()[:20]
    if mid not in stored:
      stored.add(mid)
      records.append({"record": "message", "message_id": mid, "message": m})
    return mid

  records.append({"record": "run_start", "format_version": 1, "time": "2026-11-30T10:00:00+00:00", "task": "demo",
                  "harness": "test", "gen_ai.request.model": "m", "settings": {"prices": {"input": 2, "cached": 0.2, "output": 10}}})
  convo = [{"role": "system", "content": "You are a tester."}, {"role": "user", "content": "Do the thing."}]
  for seq, (inp, cached, out, cost) in enumerate([(1000, 0, 100, 0.003), (150000, 900, 200, 0.30), (2000, 0, 50, 0.0045)], 1):
    ids = [message(m) for m in convo]
    records.append({"record": "call", "call_id": f"c{seq}", "seq": seq, "role": "work", "purpose": f"work step {seq}",
                    "start_time": f"2026-11-30T10:0{seq}:00+00:00", "duration_s": 1.5, "outcome": "ok", "retries": 0,
                    "fold_before": "context cut" if seq == 3 else "",
                    "request": {"message_ids": ids, "tools_id": "", "sha256": hashlib.sha256(json.dumps(convo).encode()).hexdigest()},
                    "reply": {"text": f"answer {seq}", "tool_calls": [], "finish_reason": "stop"},
                    "gen_ai.usage.input_tokens": inp, "gen_ai.usage.output_tokens": out, "cached_input_tokens": cached,
                    "thinking_tokens": 10, "cost_usd": cost, "raw_usage": {"prompt_tokens": inp}})
    reply = {"role": "assistant", "content": f"answer {seq}"}
    tool_msg = {"role": "tool", "tool_call_id": f"t{seq}", "content": "x" * 50}
    records.append({"record": "tool", "call_id": f"c{seq}", "call_seq": seq, "name": "read_file",
                    "arguments": {"path": "docs/spec.pdf"}, "result_chars": 30000 if seq == 2 else 50,
                    "returned_chars": 50, "clipped": seq == 2, "message_id": message(tool_msg), "wrote_file": ""})
    convo = convo + [reply, tool_msg]
  records.append({"record": "run_end", "outcome": "completed", "calls": 3})
  path = os.path.join(folder, f"{RUN}.trace.jsonl")
  with open(path, "w") as f:
    f.writelines(json.dumps({"run_id": RUN, **r}) + "\n" for r in records)
  return path


def write_trial(folder: str) -> str:
  """A kit trial folder of an older run: counts log, trajectory and grade, no trace."""
  trial = os.path.join(folder, "job", "demo-task__abc123")
  os.makedirs(os.path.join(trial, "agent", "h"))
  os.makedirs(os.path.join(trial, "verifier"))
  with open(os.path.join(trial, "agent", "h", "models.jsonl"), "w") as f:
    for n, label in enumerate(["step 1", "r1 fold", "step 2"]):
      f.write(json.dumps({"label": label, "phase": "req", "input_tokens": [5000, 900, 1200][n], "cached_tokens": 0,
                          "output_tokens": 100, "dollars": 0.01, "seconds": 2, "retries": 0, "outcome": "ok"}) + "\n")
  with open(os.path.join(trial, "agent", "trajectory.json"), "w") as f:
    json.dump({"steps": [{"step_id": 1, "tool_calls": [{"tool_call_id": "1", "function_name": "exec", "arguments": {"command": "cat a/b.txt"}}],
                          "observation": {"results": [{"source_call_id": "1", "content": "y" * 25000}]}}]}, f)
  with open(os.path.join(trial, "verifier", "reward.txt"), "w") as f:
    f.write("0.25\n")
  with open(os.path.join(trial, "verifier", "metrics.json"), "w") as f:
    json.dump({"combined_score": 0.1, "mean_p": 0.5, "note": "text is ignored"}, f)
  return trial


class ViewerTest(unittest.TestCase):

  def setUp(self):
    self.folder = tempfile.mkdtemp()
    self.trace = write_trace(self.folder)
    with open(self.trace) as f:
      self.run = read_trace(f.read(), self.trace)

  def test_a_rebuilt_request_matches_what_was_sent(self):
    for call in self.run.calls:
      text = request_text(request_messages(self.run, call))
      self.assertEqual(hashlib.sha256(text.encode()).hexdigest(), call.request_sha256)

  def test_totals_match_the_logged_costs_to_the_cent(self):
    overall, roles = totals(self.run)
    self.assertEqual(round(overall.cost_usd, 2), round(0.003 + 0.30 + 0.0045, 2))
    self.assertEqual((overall.calls, roles[0].role), (3, "work"))

  def test_flags_state_numbers_and_link_calls(self):
    flags = find_flags(self.run, {})
    kinds = {f.kind for f in flags}
    self.assertTrue({"big conversation", "large tool result", "repeated read", "folds"} <= kinds)
    big = next(f for f in flags if f.kind == "big conversation")
    self.assertEqual(big.calls, [2])
    self.assertIn("150,000", big.text)

  def test_an_older_run_opens_with_what_it_has_and_says_what_is_missing(self):
    run = read_trial(write_trial(self.folder))
    self.assertEqual((run.header.task, run.grade.score, run.grade.parts), ("demo-task", 0.25, {"combined_score": 0.1, "mean_p": 0.5}))
    self.assertEqual(len(run.calls), 3)
    self.assertTrue(run.calls[1].is_summary)
    self.assertTrue(any("requests and replies" in m for m in run.missing))
    self.assertEqual(run.tools[0].result_chars, 25000)
    self.assertTrue(any(f.kind == "folds" for f in find_flags(run, {})))

  def test_comparing_consecutive_calls_shows_only_what_changed(self):
    result = compare_calls(self.run, self.run.calls[0], self.run, self.run.calls[1])
    self.assertEqual([m["state"] for m in result["messages"]], ["same", "same", "added", "added"])
    self.assertGreater(result["shared_opening_chars"], 0)

  def test_free_compare_highlights_differences(self):
    diff = diff_texts("a\nb\nc", "a\nB\nc\nd")
    self.assertEqual([l[0] for l in diff.lines], ["same", "changed", "same", "added"])
    self.assertEqual(diff.shared_opening_chars, 2)

  def test_the_server_lists_runs_and_serves_a_call(self):
    write_trial(self.folder)
    Handler.finder = RunFinder([self.folder])
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
      rows = json.load(urllib.request.urlopen(base + "/api/runs"))
      self.assertEqual(sorted(r["source"] for r in rows), ["kit", "trace"])
      call = json.load(urllib.request.urlopen(f"{base}/api/call?id={RUN}&seq=3"))
      self.assertTrue(call["request_matches_sent"])
      self.assertEqual([m["same_as_call"] for m in call["messages"]], [2, 2, 2, 2, None, None])
      exported = urllib.request.urlopen(f"{base}/api/export-run?id={RUN}").read().decode()
      with open(self.trace) as f:
        self.assertEqual(exported, f.read())
    finally:
      server.shutdown()
      server.server_close()


if __name__ == "__main__":
  unittest.main()

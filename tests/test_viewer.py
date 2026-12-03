"""Offline tests of the viewer, on synthetic logs (no real run content): run logs written with the harness's own
writer (ple-harness/v6/runlog), an older format-1 trace, and an older kit trial folder.

Run: python3 -m unittest discover -s tests -t .   (from the run-log-viewer folder)
"""

import asyncio
import importlib
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# pylint: disable=wrong-import-position
from call_view import call_detail, text_part
from compare import compare_calls, diff_texts
from export import export_call
from flags import find_flags
from kit_reader import read_trial
from plan_view import plan_data
from run_finder import RunFinder, row_of
from run_log_source import load_reader, read_run_log
from server import Handler
from summary import cost_check, totals

load_reader()
writer = importlib.import_module("runlog.writer")
records = importlib.import_module("runlog.entities")


class FileSession:
  """The one session method the harness writer uses: appending a line to a file."""

  async def write_file(self, path, text, append=False):
    with open(path, "a" if append else "w", encoding="utf8") as f:
      f.write(text)


def write_run_log(folder: str, content: bool = True, end: bool = True) -> str:
  """A three-call run written by the harness's writer: big second call, a cut before the third, a large tool result."""
  switch = os.path.join(folder, "content-switch")
  if content:
    with open(switch, "w", encoding="utf8") as f:
      f.write("{}")
  log = writer.RunLog(FileSession(), folder, switch)
  tools = [{"type": "function", "function": {"name": "read_document", "parameters": {}}}]

  async def go():
    await log.start(records.RunStart(time="2026-11-30T10:00:00+00:00", task="demo", harness="test", model="m",
                                     settings={"prices": {"input": 2.0, "cached": 0.2, "output": 10.0}}))
    convo = [{"role": "system", "content": "You are a tester."}, {"role": "user", "content": "Price item C03."}]
    numbers = [(1000, 0, 100, 0.0031), (150000, 900, 200, 0.3012), (2000, 1500, 50, 0.0046)]
    for n, (inp, cached, out, cost) in enumerate(numbers, 1):
      cuts = [records.ContextCut("stub", "t1", 29950, "over the size limit")] if n == 3 else []
      await log.context_build(records.ContextBuild(call_id=f"c{n}", size_tokens=inp, limit_tokens=100000, cuts=cuts))
      reply = {"text": f"answer {n}", "finish_reason": "tool_calls",
               "tool_calls": [{"id": f"t{n}", "name": "read_document", "arguments": {"doc": "docs/spec.pdf", "pages": "1-40"}}]}
      call = records.ModelCall(call_id=f"c{n}", seq=0, role="work", purpose=f"work step {n}", step_kind="work",
                               plan_item="plan-1" if n < 3 else "plan-2", round=0,
                               start_time=f"2026-11-30T10:0{n}:00+00:00", end_time=f"2026-11-30T10:0{n}:05+00:00",
                               duration_s=5.0, input_tokens=inp, cached_tokens=cached, output_tokens=out,
                               thinking_tokens=10, cost_usd=cost, retries=0, outcome="ok", reply=reply)
      await log.model_call(call, messages=list(convo), tools=tools)
      assistant = {"role": "assistant", "content": None, "tool_calls": [{"id": f"t{n}", "type": "function", "function": {
          "name": "read_document", "arguments": json.dumps({"doc": "docs/spec.pdf", "pages": "1-40"})}}]}
      result = {"role": "tool", "tool_call_id": f"t{n}", "content": "Page 12\nTable 4.2 Alternatives for item C03"}
      await log.tool_call(records.ToolCall(call_id=f"c{n}", tool_call_id=f"t{n}", tool="read_document", outcome="ok",
                                           result_chars=30000 if n == 2 else 40, returned_chars=40, artifact_path="",
                                           duration_s=0.5, inputs={"doc": "docs/spec.pdf", "pages": "1-40"}),
                          returned_message=result)
      convo = convo + [assistant, result]
    item = {"item_id": "plan-1", "text": "Settle precedence", "status": "done", "kind": "work", "steps": [{"tool": "search"}],
            "serves": ["Report#Requirements"], "criteria": ["every document marked"], "round": 0}
    await log.plan(records.PlanRecord(event="plan step", check_passed=False, problem_count=1, counts={"work pending": 1},
                                      problems=["No approach recorded"], approach="", items=[{**item, "status": "pending"}]))
    await log.plan(records.PlanRecord(event="run end", check_passed=True, problem_count=0, counts={"work done": 1},
                                      approach="Record first, then build.", items=[item]))
    if end:
      await log.end(records.RunEnd(time="2026-11-30T10:04:00+00:00", outcome="finished", calls=0, input_tokens=0,
                                   cached_tokens=0, output_tokens=0, thinking_tokens=0, cost_usd=0.0))

  asyncio.run(go())
  if end:
    writer.append_graded(log.path, records.Graded(time="t", score=0.72, parts={"part 1": 0.8}))
  return log.path


def write_trace_v1(folder: str) -> str:
  """An older format-1 trace (the earlier v6 call_trace), two calls."""
  run_id = "00000000-0000-4000-8000-000000000009"
  lines = [{"record": "run_start", "format_version": 1, "time": "2026-11-29T10:00:00+00:00", "task": "old",
            "harness": "v6", "gen_ai.request.model": "m"}]
  for seq in (1, 2):
    lines.append({"record": "call", "call_id": f"k{seq}", "seq": seq, "role": "plan", "purpose": f"plan step {seq}",
                  "outcome": "ok", "gen_ai.usage.input_tokens": 100 * seq, "gen_ai.usage.output_tokens": 10,
                  "cached_input_tokens": 0, "cost_usd": 0.01, "request": {"message_ids": [], "tools_id": ""}})
  lines.append({"record": "run_end", "outcome": "completed", "calls": 2})
  path = os.path.join(folder, f"{run_id}.trace.jsonl")
  with open(path, "w", encoding="utf8") as f:
    f.writelines(json.dumps({"run_id": run_id, **line}) + "\n" for line in lines)
  return path


def write_trial(folder: str) -> str:
  """A kit trial folder of an older run: counts log, trajectory, grade, result.json, and the scorer's summary.json."""
  trial = os.path.join(folder, "runs", "job", "demo-task__abc123")
  os.makedirs(os.path.join(trial, "agent", "v5"))
  os.makedirs(os.path.join(trial, "verifier"))
  with open(os.path.join(trial, "agent", "v5", "models.jsonl"), "w", encoding="utf8") as f:
    for n, label in enumerate(["step 1", "r1 fold", "step 2", "step 3"]):
      f.write(json.dumps({"label": label, "phase": "req", "input_tokens": [5000, 900, 1200, 0][n], "cached_tokens": 0,
                          "output_tokens": 100, "dollars": 0.01 if n < 3 else 0.0, "seconds": 2, "retries": 0,
                          "outcome": "ok" if n < 3 else "budget"}) + "\n")
  with open(os.path.join(trial, "agent", "trajectory.json"), "w", encoding="utf8") as f:
    json.dump({"steps": [{"step_id": 1, "tool_calls": [{"tool_call_id": "1", "function_name": "exec", "arguments": {"command": "cat a/b.txt"}}],
                          "observation": {"results": [{"source_call_id": "1", "content": "y" * 25000}]}}]}, f)
  with open(os.path.join(trial, "verifier", "reward.txt"), "w", encoding="utf8") as f:
    f.write("0.25\n")
  with open(os.path.join(trial, "verifier", "metrics.json"), "w", encoding="utf8") as f:
    json.dump({"combined_score": 0.1, "mean_p": 0.5, "note": "text is ignored"}, f)
  with open(os.path.join(trial, "result.json"), "w", encoding="utf8") as f:
    json.dump({"started_at": "2026-11-30T07:20:54Z", "finished_at": "2026-11-30T08:06:09Z"}, f)
  with open(os.path.join(folder, "runs", "summary.json"), "w", encoding="utf8") as f:
    json.dump({"tasks": [{"task": "demo-task", "usd": 0.03}]}, f)
  return trial


class RunLogTest(unittest.TestCase):

  def setUp(self):
    self.folder = tempfile.mkdtemp()
    self.path = write_run_log(self.folder)
    self.run = read_run_log(self.path)

  def test_a_rebuilt_request_matches_what_was_sent(self):
    for call in self.run.calls:
      self.assertTrue(call_detail(self.run, call.seq).request_matches_sent)

  def test_totals_match_the_run_end_to_the_cent(self):
    overall, _ = totals(self.run)
    self.assertEqual(overall.calls, 3)
    check = cost_check(self.run)
    self.assertTrue(check.matches)
    self.assertEqual(round(check.report_usd, 2), round(0.0031 + 0.3012 + 0.0046, 2))

  def test_the_header_grade_and_cuts_are_read(self):
    self.assertEqual((self.run.header.task, self.run.header.source, self.run.header.content_logged),
                     ("demo", f"run log v{writer.FORMAT_VERSION}", True))
    self.assertEqual((self.run.grade.score, self.run.grade.parts), (0.72, {"part 1": 0.8}))
    self.assertIn("over the size limit", self.run.calls[2].fold_before)
    self.assertEqual([t.call_seq for t in self.run.tools], [1, 2, 3])
    self.assertTrue(self.run.tools[1].clipped)

  def test_flags_state_numbers_link_calls_and_say_what_is_not_logged(self):
    flags = find_flags(self.run, {})
    by_kind = {f.kind: f for f in flags}
    self.assertEqual(by_kind["big conversations"].calls, [2])
    self.assertIn("150,000", by_kind["big conversations"].text)
    self.assertEqual(by_kind["large tool results"].calls, [2])
    self.assertEqual(by_kind["folds"].calls, [3])
    self.assertTrue(by_kind["no progress"].not_logged)

  def test_repeats_and_clipped_results_are_marked(self):
    detail = call_detail(self.run, 3)
    self.assertEqual([m.same_as_call for m in detail.messages], [2, 2, 2, 2, None, None])
    clipped = [m for m in detail.messages if m.full_chars]
    self.assertEqual([m.full_chars for m in clipped], [30000])

  def test_comparing_consecutive_calls_shows_only_what_changed(self):
    result = compare_calls(self.run, self.run.calls[1], self.run, self.run.calls[2])
    self.assertEqual([m.state for m in result.messages], ["same", "same", "same", "same", "added", "added"])
    self.assertEqual(result.first_difference, 5)
    self.assertGreater(result.shared_opening_chars, 0)

  def test_exports_give_the_exact_original_content(self):
    original = export_call(self.run, 2, "original").text.splitlines()
    with open(self.path, encoding="utf8") as f:
      lines = f.read().splitlines()
    self.assertTrue(all(line in lines for line in original))
    self.assertTrue(any('"record": "model_call"' in line for line in original))
    chat = export_call(self.run, 2, "chat")
    self.assertTrue(chat.matches_sent)
    self.assertEqual(json.loads(chat.text)["request"]["messages"][1]["content"], "Price item C03.")
    self.assertIn("Price item C03.", export_call(self.run, 2, "md").text)

  def test_the_plan_records_and_each_items_calls(self):
    plan = plan_data(self.run, "")
    self.assertEqual([s.event for s in plan.snapshots], ["plan step", "run end"])
    self.assertEqual((plan.snapshots[0].check_passed, plan.snapshots[0].check_problems), (False, ["No approach recorded"]))
    item = plan.snapshots[1].items[0]
    self.assertEqual((item.id, item.status, item.steps, plan.snapshots[1].approach), ("plan-1", "done", ['{"tool": "search"}'], "Record first, then build."))
    self.assertEqual(plan.item_calls, {"plan-1": [1, 2], "plan-2": [3]})
    self.assertEqual((self.run.calls[2].step_kind, self.run.calls[2].plan_item, self.run.calls[2].round), ("work", "plan-2", 0))

  def test_a_tool_result_opens_in_full(self):
    part = text_part(self.run, None, "tool:2")
    self.assertEqual((part.sent_chars, part.full_chars), (len("Page 12\nTable 4.2 Alternatives for item C03"), 30000))


class OlderAndPartialLogsTest(unittest.TestCase):

  def setUp(self):
    self.folder = tempfile.mkdtemp()

  def test_a_run_cut_short_opens_and_says_so(self):
    run = read_run_log(write_run_log(self.folder, end=False))
    self.assertEqual(len(run.calls), 3)
    self.assertTrue(any("cut short" in m for m in run.missing))
    self.assertEqual(row_of(run).status, "cut short")

  def test_a_run_without_content_shows_numbers_only(self):
    run = read_run_log(write_run_log(self.folder, content=False))
    self.assertFalse(run.header.content_logged)
    self.assertIsNone(run.calls[0].message_ids)
    self.assertEqual(call_detail(run, 1).missing, ["the reply was not logged", "the request was not logged"])
    self.assertEqual(row_of(run).coverage, "numbers only")

  def test_a_format_1_trace_still_opens(self):
    run = read_run_log(write_trace_v1(self.folder))
    self.assertEqual((run.header.source, len(run.calls), run.header.outcome), ("run log v1", 2, "completed"))
    self.assertIsNone(run.cost_report)

  def test_an_older_kit_run_opens_with_what_it_has_and_labels_what_is_missing(self):
    run = read_trial(write_trial(self.folder))
    self.assertEqual((run.header.task, run.header.harness, run.grade.score), ("demo-task", "v5", 0.25))
    self.assertEqual(run.grade.parts, {"combined_score": 0.1, "mean_p": 0.5})
    self.assertEqual((len(run.calls), run.calls[1].is_summary, run.header.started), (4, True, "2026-11-30T07:20:54Z"))
    self.assertTrue(any("requests, replies and messages: not logged" in m for m in run.missing))
    self.assertEqual(run.tools[0].result_chars, 25000)
    self.assertTrue(cost_check(run).matches)
    kinds = {f.kind for f in find_flags(run, {})}
    self.assertTrue({"folds", "large tool results", "limits hit"} <= kinds)

  def test_free_compare_highlights_words_inside_changed_lines(self):
    diff = diff_texts("a\nprice item C03 now\nc", "a\nprice item C03-B now\nc\nd")
    self.assertEqual([l.state for l in diff.lines], ["same", "changed", "same", "added"])
    self.assertEqual([p for p in diff.lines[1].right_parts if p[0]], [[True, "-B"]])
    self.assertEqual(diff.shared_opening_chars, len("a\nprice item C03"))


class ServerTest(unittest.TestCase):

  def test_the_server_lists_runs_serves_a_call_and_exports(self):
    # 1. A folder with a run log and a kit trial folder, served on a free port.
    folder = tempfile.mkdtemp()
    path = write_run_log(folder)
    write_trial(folder)
    Handler.finder = RunFinder([folder])
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
      # 2. The list, a call, a run page, and the run exported as is.
      listing = json.load(urllib.request.urlopen(base + "/api/runs"))
      self.assertEqual(sorted(r["source"] for r in listing["rows"]), ["kit folder", f"run log v{writer.FORMAT_VERSION}"])
      run_id = next(r["run_id"] for r in listing["rows"] if r["source"].startswith("run log"))
      call = json.load(urllib.request.urlopen(f"{base}/api/call?id={run_id}&seq=3"))
      self.assertTrue(call["request_matches_sent"])
      page = json.load(urllib.request.urlopen(f"{base}/api/run?id={run_id}&big_call_tokens=1500"))
      self.assertNotIn("reply", page["calls"][0])
      self.assertEqual(next(f for f in page["flags"] if f["kind"] == "big conversations")["calls"], [2, 3])
      exported = urllib.request.urlopen(f"{base}/api/export?id={run_id}&what=run&format=original&mode=download").read().decode()
      with open(path, encoding="utf8") as f:
        self.assertEqual(exported, f.read())

      # 3. A file sent from the page opens, in memory only.
      with open(path, encoding="utf8") as f:
        request = urllib.request.Request(base + "/api/open?name=dropped.jsonl", data=f.read().encode(), method="POST")
      opened = json.load(urllib.request.urlopen(request))
      self.assertEqual(opened["run_id"], run_id)
    finally:
      server.shutdown()
      server.server_close()


if __name__ == "__main__":
  unittest.main()

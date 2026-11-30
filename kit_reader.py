"""Reads the competition kit's trial folders (FORMAT.md "Other logs"): grade, tool calls, and the run's own logs.

A trial folder is <run>/.../jobs/<job>/<task>__<id>/, holding agent/ (what the harness wrote) and verifier/ (the
grade). A harness's own logs under agent/ are read too: a trace file if there is one, else a counts log.
"""

import datetime
import json
import os

from counts_reader import read_counts
from entities import Grade, Run, RunHeader, ToolUse
from trace_reader import read_trace


def is_trial(folder: str) -> bool:
  return os.path.isdir(os.path.join(folder, "agent")) and (
      os.path.isdir(os.path.join(folder, "verifier")) or os.path.isfile(os.path.join(folder, "agent", "trajectory.json")))


def read_trial(folder: str) -> Run:
  # 1. The harness's own logs under agent/: a trace (complete) or a counts log (numbers only).
  traces, counts = find_logs(os.path.join(folder, "agent"))
  if traces:
    with open(traces[0], encoding="utf8") as f:
      run = read_trace(f.read(), traces[0])
  else:
    run = Run(RunHeader(run_id="kit:" + folder, source="kit", path=folder))
    run.header.started = file_time(os.path.join(folder, "agent"))
    if counts:
      with open(counts[0], encoding="utf8") as f:
        run.calls = read_counts(f.read())
      run.missing.append("requests and replies: not logged (counts log only)")
      run.missing.append("which call asked for each tool call: not logged")
    else:
      run.missing.append("model calls: not logged (tool calls only)")
    run.missing.append("run id: not logged (this run is named by its folder)")
    run.tools = read_trajectory_tools(os.path.join(folder, "agent", "trajectory.json"))
    if run.tools:
      run.missing.append("what each tool result returned to the model: not logged")
      run.missing.append("full size of each tool result: not logged (sizes shown are of the kit trajectory's copy, "
                         f"which can be cut: the largest here is {max(t.result_chars for t in run.tools):,} chars)")

  # 2. The task from the kit's folder name (<task>__<id>), when the run's own log does not name it.
  run.header.task = run.header.task or os.path.basename(folder.rstrip("/")).split("__")[0]

  # 3. The grade.
  run.grade = read_grade(os.path.join(folder, "verifier"))
  return run


def find_logs(agent_folder: str) -> tuple[list[str], list[str]]:
  """Trace files and counts logs under a trial's agent folder."""
  traces, counts = [], []
  for top, _, files in os.walk(agent_folder):
    for name in sorted(files):
      if name.endswith(".trace.jsonl"):
        traces.append(os.path.join(top, name))
      elif name == "models.jsonl":
        counts.append(os.path.join(top, name))
  return traces, counts


def read_trajectory_tools(path: str) -> list[ToolUse]:
  """The tool calls in the kit's trajectory, each with its full result."""
  if not os.path.isfile(path):
    return []
  with open(path, encoding="utf8") as f:
    steps = json.load(f).get("steps") or []
  tools = []
  for step in steps:
    # Each step's tool calls and their results, matched by call id.
    results = {r.get("source_call_id"): r.get("content") or ""
               for r in (step.get("observation") or {}).get("results") or []}
    for call in step.get("tool_calls") or []:
      text = results.get(call.get("tool_call_id"), "")
      text = text if isinstance(text, str) else json.dumps(text)
      tools.append(ToolUse(index=len(tools) + 1, name=call.get("function_name", ""),
                           arguments=call.get("arguments"), result_chars=len(text), result_text=text,
                           wrote_file=(call.get("arguments") or {}).get("path", "")
                           if call.get("function_name") == "write_file" else ""))
  return tools


def read_grade(verifier: str) -> Grade | None:
  """The score (reward.txt) and the grader's numeric results (metrics.json, top level)."""
  reward, metrics = os.path.join(verifier, "reward.txt"), os.path.join(verifier, "metrics.json")
  if not os.path.isfile(reward) and not os.path.isfile(metrics):
    return None
  grade = Grade(source=verifier)
  if os.path.isfile(reward):
    with open(reward, encoding="utf8") as f:
      text = f.read().strip()
    try:
      grade.score = float(text)
    except ValueError:
      pass
  if os.path.isfile(metrics):
    with open(metrics, encoding="utf8") as f:
      data = json.load(f)
    grade.parts = {k: v for k, v in data.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}
  return grade


def file_time(path: str) -> str:
  """A file's change time, as an ISO string (for older runs, which log no start time)."""
  stamp = os.path.getmtime(path)
  return datetime.datetime.fromtimestamp(stamp, datetime.timezone.utc).isoformat(timespec="seconds")

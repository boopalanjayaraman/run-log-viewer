"""Reads older runs from the competition kit's trial folders, in part: what their logs hold, with the rest labelled as
missing.

A trial folder is <run>/.../jobs/<job>/<task>__<id>/, holding agent/ (what the harness wrote), verifier/ (the grade)
and result.json (the kit's record of the trial). Under agent/ the viewer reads, in this order:
  - a run log (the run log contract), when the harness wrote one: read with the harness's reader;
  - else the kit's trajectory.json (tool calls and their results, without timestamps or the model call that asked
    for each), and a per-call counts log, models.jsonl, when the harness wrote one (numbers only: label, phase,
    tokens, dollars, seconds, retries, outcome; no request or reply).

Decisions:
  - A counts-log call whose label contains "fold" or "summary" is taken as a summary of older steps: that is how
    the v5 harness labelled them.
  - The harness version of a counts-log run is the name of the folder holding models.jsonl (v5 wrote agent/v5/);
    the header says so.
  - The run's cost report for an older run is the local scoring tool's summary.json, found in a folder above the
    trial; it is matched by task name.
"""

import json
import os

from entities import Call, CostCheck, Grade, Run, RunHeader, ToolUse
from run_log_source import is_run_log, read_run_log

# How many folders above a trial to look for the scoring tool's summary.json.
SUMMARY_LEVELS_UP = 6


def is_trial(folder: str) -> bool:
  return os.path.isdir(os.path.join(folder, "agent")) and (
      os.path.isdir(os.path.join(folder, "verifier")) or os.path.isfile(os.path.join(folder, "agent", "trajectory.json")))


def read_trial(folder: str) -> Run:
  """One kit trial folder as a Run."""
  agent = os.path.join(folder, "agent")
  run_logs, counts = find_logs(agent)

  # 1. A run log when there is one; else the kit's trajectory and the counts log.
  if run_logs:
    run = read_run_log(run_logs[0])
  else:
    run = read_older_logs(folder, agent, counts)

  # 2. The kit's record of the trial: task, times and model where the run's own log does not give them. The trial
  #    folder is the run folder (the Files page shows all of it).
  read_kit_result(run, folder)
  run.run_folder = os.path.abspath(folder)

  # 3. The grade, when the run log has none.
  if run.grade is None:
    run.grade = read_grade(os.path.join(folder, "verifier"))

  # 4. The run's cost report, when the run log has none.
  if run.cost_report is None:
    run.cost_report = find_cost_report(folder, run.header.task, run)
  return run


def read_older_logs(folder: str, agent: str, counts: list[str]) -> Run:
  """A trial without a run log: tool calls from the kit's trajectory, call numbers from the counts log."""
  # 1. The header: no run id is logged, so the run is named by its folder.
  run = Run(RunHeader(run_id="kit:" + folder, source="kit folder", path=folder))
  run.missing.append("run id: not logged (this run is named by its folder)")

  # 2. The model calls' numbers, from the counts log.
  if counts:
    run.calls = read_counts(counts[0])
    run.files_read.append(counts[0])
    run.header.harness = os.path.basename(os.path.dirname(counts[0]))
    run.header.notes.append(f"harness version: the name of the folder holding {os.path.basename(counts[0])}")
    run.missing.append("requests, replies and messages: not logged (per-call counts only)")
    run.missing.append("which call asked for each tool call: not logged")
  else:
    run.missing.append("model calls: not logged (tool calls only)")

  # 3. The tool calls, from the kit's trajectory.
  trajectory = os.path.join(agent, "trajectory.json")
  run.tools = read_trajectory_tools(trajectory)
  if run.tools:
    run.files_read.append(trajectory)
    largest = max(t.result_chars or 0 for t in run.tools)
    run.missing.append("what each tool result returned to the model: not logged")
    run.missing.append("full size of each tool result: not logged (sizes shown are of the kit trajectory's copy, "
                       f"which can be cut: the largest here is {largest:,} chars)")
    run.missing.append("tool call times: not logged (the kit trajectory has none)")
  run.missing.append("files written by tools: not logged")
  return run


def find_logs(agent_folder: str) -> tuple[list[str], list[str]]:
  """Run logs and counts logs under a trial's agent folder."""
  run_logs, counts = [], []
  for top, _, files in os.walk(agent_folder):
    for name in sorted(files):
      if is_run_log(name):
        run_logs.append(os.path.join(top, name))
      elif name == "models.jsonl":
        counts.append(os.path.join(top, name))
  return run_logs, counts


def read_counts(path: str) -> list[Call]:
  """A per-call counts log file (models.jsonl)."""
  with open(path, encoding="utf8") as f:
    return counts_from_text(f.read())


def counts_from_text(text: str) -> list[Call]:
  """A per-call counts log's calls: numbers only; the request and reply stay None (not logged)."""
  calls = []
  for line in text.splitlines():
    # 1. One call per line; an unreadable line is skipped.
    try:
      row = json.loads(line)
    except ValueError:
      continue

    # 2. The numbers it holds.
    label = row.get("label", "")
    calls.append(Call(
        seq=len(calls) + 1, role=row.get("phase", ""), purpose=label, end_time=row.get("time"),
        duration_s=row.get("seconds"), input_tokens=row.get("input_tokens") or 0,
        cached_tokens=row.get("cached_tokens") or 0, output_tokens=row.get("output_tokens") or 0,
        thinking_tokens=row.get("thinking_tokens"), cost_usd=row.get("dollars"), retries=row.get("retries"),
        outcome=row.get("outcome", ""), is_summary="fold" in label.lower() or "summary" in label.lower(),
        raw_usage=row.get("raw_usage")))
  return calls


def read_trajectory_tools(path: str) -> list[ToolUse]:
  """The tool calls in a kit trajectory file ([] when there is none)."""
  if not os.path.isfile(path):
    return []
  with open(path, encoding="utf8") as f:
    return tools_from_trajectory(json.load(f))


def tools_from_trajectory(trajectory: dict) -> list[ToolUse]:
  """The tool calls in the kit's trajectory, each with its result as the trajectory kept it."""
  steps = trajectory.get("steps") or []
  tools = []
  for step in steps:
    # Each step's tool calls and their results, matched by call id.
    results = {r.get("source_call_id"): r.get("content") or ""
               for r in (step.get("observation") or {}).get("results") or []}
    for call in step.get("tool_calls") or []:
      text = results.get(call.get("tool_call_id"), "")
      text = text if isinstance(text, str) else json.dumps(text)
      tools.append(ToolUse(index=len(tools) + 1, name=call.get("function_name", ""), arguments=call.get("arguments"),
                           step=step.get("step_id"), result_chars=len(text), result_text=text))
  return tools


def read_dropped_file(name: str, text: str) -> Run:
  """An older log sent from the page on its own: a kit trajectory (JSON with steps) or a counts log (JSON lines)."""
  # 1. The run, named by the file.
  run = Run(RunHeader(run_id="file:" + name, source="kit file", path=name))
  run.missing.append("run id: not logged (this run is named by its file)")
  run.missing.append("score, task and times: not in a single file (open the trial folder for them)")

  # 2. A trajectory is one JSON object with steps.
  try:
    data = json.loads(text)
  except ValueError:
    data = None
  if isinstance(data, dict) and "steps" in data:
    run.tools = tools_from_trajectory(data)
    run.missing.append("model calls: not logged (tool calls only)")
    run.missing.append("what each tool result returned to the model: not logged")
    return run

  # 3. Else a counts log, one call per line.
  run.calls = counts_from_text(text)
  if not run.calls:
    raise ValueError(f"{name}: not a run log, kit trajectory or counts log")
  run.missing.append("requests, replies and messages: not logged (per-call counts only)")
  run.missing.append("tool calls: not logged")
  return run


def read_kit_result(run: Run, folder: str) -> None:
  """The kit's result.json: the task (else the folder name <task>__<id>), start and end times, and the model."""
  # 1. The task from the folder name, when the run's own log does not name it.
  if not run.header.task:
    run.header.task = os.path.basename(folder.rstrip("/")).split("__")[0]
    run.header.notes.append("task: from the kit's trial folder name")

  # 2. Times and model from result.json.
  path = os.path.join(folder, "result.json")
  if not os.path.isfile(path):
    return
  with open(path, encoding="utf8") as f:
    result = json.load(f)
  run.files_read.append(path)
  if not run.header.started and result.get("started_at"):
    run.header.started = result["started_at"]
    run.header.notes.append("start and end: the kit's result.json")
  if not run.header.ended and result.get("finished_at"):
    run.header.ended = result["finished_at"]
  model = ((result.get("agent_info") or {}).get("model_info") or {}).get("name")
  if not run.header.model and model:
    run.header.model = model
    run.header.notes.append("model: the kit's result.json")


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
    # A grader that writes no reward.txt: the combined score is the score.
    if grade.score is None and "combined_score" in grade.parts:
      grade.score = grade.parts["combined_score"]
  return grade


def find_cost_report(folder: str, task: str, run: Run) -> CostCheck | None:
  """The scoring tool's summary.json in a folder above the trial: the cost it reported for this task."""
  above = os.path.dirname(os.path.abspath(folder))
  for _ in range(SUMMARY_LEVELS_UP):
    path = os.path.join(above, "summary.json")
    if os.path.isfile(path):
      # The entry for this task, if the summary has one.
      with open(path, encoding="utf8") as f:
        summary = json.load(f)
      for entry in summary.get("tasks") or []:
        if entry.get("task") == task and isinstance(entry.get("usd"), (int, float)):
          run.files_read.append(path)
          return CostCheck(report_usd=entry["usd"], source=path)
    above = os.path.dirname(above)
  return None

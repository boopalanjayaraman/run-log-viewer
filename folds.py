"""The folds of a run: calls that summarised older steps, and calls whose request had parts cut, with the numbers
around each."""

from entities import FoldRow, Run
from summary import answered


def fold_rows(run: Run) -> list[FoldRow]:
  """One row per summary call and per call made after a cut, in call order."""
  # The working steps: the calls that are not summaries, to find the step before and after each summary.
  steps = [c for c in run.calls if not c.is_summary]
  rows = []
  for call in run.calls:
    # 1. A summary (a refused one wrote nothing, so it is left out): input of the step before and the step after.
    if call.is_summary and answered(call.outcome):
      before = [c for c in steps if c.seq < call.seq]
      after = [c for c in steps if c.seq > call.seq]
      rows.append(FoldRow(seq=call.seq, kind="summary",
                          before_tokens=before[-1].input_tokens if before else None,
                          after_tokens=after[0].input_tokens if after else None,
                          summary_tokens=call.output_tokens, note=""))

    # 2. A cut: what was cut, as logged, and the input before and at this call.
    if call.fold_before:
      before = [c for c in run.calls if c.seq < call.seq]
      rows.append(FoldRow(seq=call.seq, kind="cut", before_tokens=before[-1].input_tokens if before else None,
                          after_tokens=call.input_tokens, summary_tokens=None, note=call.fold_before))
  return rows

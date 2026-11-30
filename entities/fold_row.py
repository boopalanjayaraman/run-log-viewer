"""FoldRow: one fold: a call that summarised older steps, or a call whose request had parts cut."""

from dataclasses import dataclass


@dataclass
class FoldRow:
  seq: int
  kind: str                       # "summary" or "cut"
  before_tokens: int | None       # input of the step before (None: no step before)
  after_tokens: int | None        # input of the step after (None: no step after)
  summary_tokens: int | None      # the summary's length, output tokens (summaries only)
  note: str                       # what was cut and why (cuts only)

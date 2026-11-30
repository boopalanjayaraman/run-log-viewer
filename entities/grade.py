"""Grade: a graded run's score and its parts, as the grader wrote them."""

from dataclasses import dataclass, field


@dataclass
class Grade:
  score: float | None = None                              # the reward the grader gave
  parts: dict[str, float] = field(default_factory=dict)   # the grader's numeric results, by its own names
  source: str = ""                                        # the folder they were read from

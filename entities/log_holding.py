"""LogHolding: one line of "what this log holds": a kind of data, and how much of it the log has."""

from dataclasses import dataclass


@dataclass
class LogHolding:
  what: str                       # e.g. "Requests (messages, tools offered)"
  value: str                      # e.g. "all 63 calls", "not logged"
  logged: bool

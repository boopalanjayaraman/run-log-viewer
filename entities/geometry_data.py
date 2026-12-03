"""GeometryData: a drawing's geometry from memory.db: its layers and entities, for the plot and the list."""

from dataclasses import dataclass, field
from typing import Any

from .geometry_layer import GeometryLayer


@dataclass
class GeometryData:
  layers: list[GeometryLayer] = field(default_factory=list)
  entities: list[dict[str, Any]] = field(default_factory=list)   # id, layer, kind, points [[x, y] ...], text
  total: int = 0
  shown: int = 0                          # entities sent (capped for very large drawings)

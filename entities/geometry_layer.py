"""GeometryLayer: one drawing layer, with its entities counted by kind."""

from dataclasses import dataclass, field


@dataclass
class GeometryLayer:
  name: str
  counts: dict[str, int] = field(default_factory=dict)   # kind (LINE, LWPOLYLINE, TEXT ...) -> entities

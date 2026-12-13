"""Build up to three meaningfully different truck routes.

TomTom does not guarantee a number of alternatives, so when it returns fewer we
force extra options through via points on either side of the straight line.
"""
from collections.abc import Iterator
from datetime import datetime
from math import cos, radians

from . import tomtom
from .geo import Point, sample

ROUTES_WANTED = 3
CELL_DEGREES = 0.05  # about 3 miles
MAX_SHARED = 0.85  # above this, two routes are effectively the same road
MAX_SPUR = 0.10  # share of a detour that may double back on itself
MAX_SLOWDOWN = 1.5  # against the fastest route
DETOUR_OFFSETS = (0.15, -0.15, 0.3, -0.3)  # fraction of the straight-line distance


def _cells(points: list[Point]) -> set[tuple[int, int]]:
    return {(round(lat / CELL_DEGREES), round(lon / CELL_DEGREES)) for _, (lat, lon) in sample(points, 1)}


def _is_distinct(route: tomtom.Route, others: list[tomtom.Route]) -> bool:
    cells = _cells(route.points)
    return all(len(cells & _cells(o.points)) / len(cells) < MAX_SHARED for o in others)


def _doubles_back(route: tomtom.Route) -> bool:
    """A via point off the main road makes the truck drive in and back out."""
    if len(route.legs) != 2:
        return False
    first, second = (_cells(leg) for leg in route.legs)
    return len(first & second) / min(len(first), len(second)) > MAX_SPUR


def _via_points(origin: Point, destination: Point) -> Iterator[Point]:
    mid_lat = (origin[0] + destination[0]) / 2
    mid_lon = (origin[1] + destination[1]) / 2
    scale = cos(radians(mid_lat))
    north = destination[0] - origin[0]
    east = (destination[1] - origin[1]) * scale
    for offset in DETOUR_OFFSETS:
        yield mid_lat + east * offset, mid_lon - north * offset / scale


def plan_routes(
    origin: Point, destination: Point, departure: datetime, load_lb: int
) -> list[tomtom.Route]:
    """Fastest first. May return fewer than three if no sensible option exists."""
    candidates = tomtom.calculate_routes([origin, destination], departure, load_lb, alternatives=4)
    if not candidates:
        return []

    chosen = [candidates[0]]
    for route in candidates[1:]:
        if len(chosen) < ROUTES_WANTED and _is_distinct(route, chosen):
            chosen.append(route)

    limit = chosen[0].duration_seconds * MAX_SLOWDOWN
    for via in _via_points(origin, destination):
        if len(chosen) == ROUTES_WANTED:
            break
        try:
            route = tomtom.calculate_routes([origin, via, destination], departure, load_lb)[0]
        except (tomtom.TomTomError, IndexError):
            continue  # this via point is unreachable, try the next one
        if route.duration_seconds <= limit and not _doubles_back(route) and _is_distinct(route, chosen):
            chosen.append(route)

    return sorted(chosen, key=lambda r: r.duration_seconds)

"""Small geometry helpers. Points are (lat, lon) tuples."""
from math import asin, cos, hypot, radians, sin, sqrt

Point = tuple[float, float]
EARTH_RADIUS_MILES = 3958.8


def haversine_miles(a: Point, b: Point) -> float:
    lat1, lon1, lat2, lon2 = map(radians, (*a, *b))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_RADIUS_MILES * asin(sqrt(h))


def sample(points: list[Point], every_miles: float) -> list[tuple[float, Point]]:
    """(mile_marker, point) every `every_miles`, plus the origin and destination."""
    if every_miles <= 0:
        raise ValueError("every_miles must be positive")

    samples = [(0.0, points[0])]
    travelled, target = 0.0, every_miles
    for start, end in zip(points, points[1:]):
        length = haversine_miles(start, end)
        while length and travelled + length >= target:
            t = (target - travelled) / length
            point = (start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t)
            samples.append((target, point))
            target += every_miles
        travelled += length

    if travelled - samples[-1][0] > 0.1 or len(samples) == 1:
        samples.append((travelled, points[-1]))
    else:
        samples[-1] = (travelled, points[-1])
    return samples


def simplify(points: list[Point], tolerance: float = 0.002) -> list[Point]:
    """Ramer-Douglas-Peucker, iterative so long routes cannot overflow the stack.

    Keeps the map payload small. Tolerance is in degrees (0.002 is about 200 m).
    """
    if len(points) < 3:
        return points

    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        (ay, ax), (by, bx) = points[first], points[last]
        dx, dy = bx - ax, by - ay
        length_sq = dx * dx + dy * dy
        farthest, distance = None, tolerance
        for i in range(first + 1, last):
            py, px = points[i]
            t = ((px - ax) * dx + (py - ay) * dy) / length_sq if length_sq else 0.0
            t = min(1.0, max(0.0, t))
            d = hypot(px - ax - t * dx, py - ay - t * dy)
            if d > distance:
                farthest, distance = i, d
        if farthest is not None:
            keep.add(farthest)
            stack += [(first, farthest), (farthest, last)]
    return [points[i] for i in sorted(keep)]

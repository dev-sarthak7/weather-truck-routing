"""Hourly weather on a grid around one route, for the map heatmap."""
from datetime import datetime, timedelta
from math import ceil, cos, floor, radians

from . import weather
from .geo import Point, haversine_miles, sample

HOURS = 48
MAX_POINTS = 150  # keeps one corridor well inside the weather API's per-minute limit
MIN_HALF_WIDTH_MILES = 30
MILES_PER_DEGREE = 69.0
FINEST_SPACING_TENTHS = 3  # 0.3 degrees, about 20 miles


def _points_near(route: list[Point], spacing: float) -> list[Point]:
    """Points of a global lat/lon grid that lie within the corridor."""
    half_width = max(MIN_HALF_WIDTH_MILES, spacing * MILES_PER_DEGREE * 1.2)
    found = set()
    for _, (lat, lon) in sample(route, half_width / 3):
        rows = half_width / MILES_PER_DEGREE
        columns = half_width / (MILES_PER_DEGREE * cos(radians(lat)))
        for i in range(ceil((lat - rows) / spacing), floor((lat + rows) / spacing) + 1):
            for j in range(ceil((lon - columns) / spacing), floor((lon + columns) / spacing) + 1):
                if haversine_miles((lat, lon), (i * spacing, j * spacing)) <= half_width:
                    found.add((i, j))
    return [(round(i * spacing, 1), round(j * spacing, 1)) for i, j in sorted(found)]


def corridor_grid(route: list[Point]) -> tuple[float, list[Point]]:
    """The finest grid that covers the corridor with at most MAX_POINTS points."""
    tenths = FINEST_SPACING_TENTHS
    while True:
        points = _points_near(route, tenths / 10)
        if len(points) <= MAX_POINTS:
            return tenths / 10, points
        tenths += 1


def corridor_forecast(route: list[Point], departure: datetime) -> dict:
    """Every hour from departure to 48 hours later, so the slider needs no requests."""
    start = departure.replace(minute=0, second=0, microsecond=0)
    times = [start + timedelta(hours=hour) for hour in range(HOURS + 1)]
    spacing, points = corridor_grid(route)
    forecasts = weather.fetch_forecasts(points, start, times[-1])

    def series(point: Point) -> dict:
        hourly = [weather.conditions_at(forecasts[weather.cell_of(point)], time) for time in times]
        return {
            "lat": point[0],
            "lon": point[1],
            "wind": [round(c.wind_mph) for c in hourly],
            "rain": [round(c.rain_in, 2) for c in hourly],
            "snow": [round(c.snow_in, 2) for c in hourly],
        }

    return {
        "spacing": spacing,
        "times": [time.isoformat() for time in times],
        "points": [series(point) for point in points],
    }

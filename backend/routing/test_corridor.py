from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from django.test import SimpleTestCase

from . import weather
from .corridor import MAX_POINTS, corridor_grid
from .geo import haversine_miles, sample
from .test_api import forecasts_with_wind

SHORT = [(35.0, -100.0), (35.0, -95.0)]
CROSS_COUNTRY = [(34.0, -118.2), (41.9, -87.6), (40.7, -74.0)]


class Grid(SimpleTestCase):
    def test_covers_the_whole_route_within_the_point_limit(self):
        for route in (SHORT, CROSS_COUNTRY):
            spacing, points = corridor_grid(route)
            self.assertLessEqual(len(points), MAX_POINTS)
            for _, on_route in sample(route, 25):
                nearest = min(haversine_miles(on_route, p) for p in points)
                self.assertLess(nearest, spacing * 69)


class Endpoint(SimpleTestCase):
    def post(self, geometry):
        body = {
            "departure": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
            "geometry": geometry,
        }
        return self.client.post("/api/corridor", body, content_type="application/json")

    def test_returns_49_hours_for_every_point(self):
        with patch.object(weather, "fetch_forecasts", forecasts_with_wind(30)):
            data = self.post([[-100, 35], [-95, 35]]).json()
        self.assertEqual(len(data["times"]), 49)
        self.assertEqual(data["points"][0]["wind"], [30] * 49)

    def test_rejects_swapped_coordinates(self):
        self.assertEqual(self.post([[35, -100], [35, -95]]).status_code, 400)

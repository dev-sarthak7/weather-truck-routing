from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import requests
from django.test import SimpleTestCase, override_settings

from . import tomtom
from .geo import sample, simplify
from .planner import plan_routes

NOW = datetime.now(timezone.utc)
START, END = (35.0, -100.0), (35.0, -95.0)


def road(lat: float, hours: float = 5) -> tomtom.Route:
    """A route that leaves START, runs east along `lat` and drops back to END."""
    points = [START, (lat, -99.0), (lat, -96.0), END]
    return tomtom.Route(280, int(hours * 3600), [points])


class Geometry(SimpleTestCase):
    def test_sampling_keeps_both_ends(self):
        samples = sample([START, END], 50)
        miles = [mile for mile, _ in samples]
        self.assertEqual(miles[:3], [0, 50, 100])
        self.assertEqual(samples[-1][1], END)
        self.assertLessEqual(miles[-1] - miles[-2], 50)

    def test_simplify_drops_straight_line_points(self):
        line = [(35.0, -100 + i / 100) for i in range(100)]
        self.assertEqual(simplify(line), [line[0], line[-1]])


class Planner(SimpleTestCase):
    @patch.object(tomtom, "calculate_routes")
    def test_duplicates_are_dropped_and_detours_fill_the_gap(self, calculate):
        calculate.side_effect = [
            [road(35.0), road(35.0, 5.1)],  # the second is the same road
            [road(36.0, 6)],
            [road(34.0, 7)],
        ]
        routes = plan_routes(START, END, NOW, 20_000)
        self.assertEqual([r.duration_seconds for r in routes], [18000, 21600, 25200])

    @patch.object(tomtom, "calculate_routes")
    def test_very_slow_detours_are_rejected(self, calculate):
        calculate.side_effect = [[road(35.0)]] + [[road(37.0, 20)]] * 4
        self.assertEqual(len(plan_routes(START, END, NOW, 20_000)), 1)


class Api(SimpleTestCase):
    def post(self, **overrides):
        body = {
            "origin": "Dallas, TX",
            "destination": "Denver, CO",
            "departure": (NOW + timedelta(hours=2)).isoformat(),
            "load_weight_lb": 35_000,
        } | overrides
        return self.client.post("/api/routes", body, content_type="application/json")

    def test_rejects_past_departure_and_bad_weight(self):
        response = self.post(departure="2020-01-01T00:00:00Z", load_weight_lb=-1)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.json()), {"departure", "load_weight_lb"})

    @patch.object(tomtom, "calculate_routes")
    @patch.object(tomtom, "geocode")
    def test_returns_labelled_routes(self, geocode, calculate):
        geocode.side_effect = [tomtom.Place("Dallas, TX", START), tomtom.Place("Denver, CO", END)]
        calculate.return_value = [road(35.0), road(36.0, 6), road(34.0, 7)]
        data = self.post().json()
        self.assertEqual([r["id"] for r in data["routes"]], ["A", "B", "C"])
        self.assertEqual(data["routes"][0]["geometry"][0], [-100.0, 35.0])
        self.assertEqual(data["warnings"], [])

    @override_settings(TOMTOM_API_KEY="secret-key")
    @patch.object(tomtom.requests, "get", side_effect=requests.ConnectionError("url?key=secret-key"))
    def test_errors_never_leak_the_api_key(self, _get):
        response = self.post()
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("secret-key", response.content.decode())

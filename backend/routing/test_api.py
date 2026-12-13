from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import requests
from django.test import SimpleTestCase, override_settings

from . import tomtom, weather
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


def forecasts_with_wind(mph: float, windy=lambda lat, lon: True):
    """Stand-in for fetch_forecasts: calm everywhere except where `windy` says."""

    def fetch(points, start, end):
        first = int(start.timestamp()) // 3600 * 3600
        times = list(range(first, int(end.timestamp()) + 7200, 3600))
        calm = [0] * len(times)
        return {
            (lat, lon): {
                "time": times,
                "wind_speed_10m": [mph if windy(lat, lon) else 5] * len(times),
                "wind_gusts_10m": calm,
                "rain": calm,
                "showers": calm,
                "snowfall": calm,
                "temperature_2m": calm,
            }
            for lat, lon in map(weather.cell_of, points)
        }

    return fetch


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

    def plan_with(self, fetch, **overrides) -> dict:
        places = [tomtom.Place("Dallas, TX", START), tomtom.Place("Denver, CO", END)]
        routes = [road(35.0), road(36.0, 6), road(34.0, 7)]
        with (
            patch.object(tomtom, "geocode", side_effect=places),
            patch.object(tomtom, "calculate_routes", return_value=routes),
            patch.object(weather, "fetch_forecasts", fetch),
        ):
            return self.post(**overrides).json()

    def test_recommends_around_the_wind(self):
        middle_of_a = lambda lat, lon: lat == 35.0 and -99 < lon < -96
        data = self.plan_with(forecasts_with_wind(47, middle_of_a))
        self.assertEqual([r["id"] for r in data["routes"]], ["A", "B", "C"])
        self.assertEqual(data["routes"][0]["geometry"][0], [-100.0, 35.0])
        self.assertGreater(data["routes"][0]["summary"]["no_travel_miles"], 0)
        self.assertEqual(data["recommended_route_id"], "B")

    def test_lighter_load_downgrades_the_same_wind(self):
        data = self.plan_with(forecasts_with_wind(47), load_weight_lb=20_000)
        self.assertEqual(data["routes"][0]["checkpoints"][0]["risk"], "SEVERE")
        self.assertEqual(data["recommended_route_id"], "A")

    def test_no_passable_route_means_delay(self):
        data = self.plan_with(forecasts_with_wind(60))
        self.assertIsNone(data["recommended_route_id"])
        self.assertIn("Delay", data["warnings"][0])

    def test_last_eta_is_departure_plus_drive_time(self):
        data = self.plan_with(forecasts_with_wind(0), interval_miles=50)
        departure = datetime.fromisoformat(data["departure"])
        arrival = datetime.fromisoformat(data["routes"][0]["checkpoints"][-1]["eta"])
        self.assertAlmostEqual((arrival - departure).total_seconds(), 5 * 3600, delta=1)

    @override_settings(TOMTOM_API_KEY="secret-key")
    @patch.object(tomtom.requests, "get", side_effect=requests.ConnectionError("url?key=secret-key"))
    def test_errors_never_leak_the_api_key(self, _get):
        response = self.post()
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("secret-key", response.content.decode())

    def test_places_short_query_returns_empty(self):
        response = self.client.get("/api/places?q=d")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"results": []})

    @patch.object(tomtom, "_get")
    def test_places_returns_deduplicated_suggestions(self, mock_get):
        mock_get.return_value = {
            "results": [
                {
                    "address": {
                        "freeformAddress": "Dallas, TX",
                        "municipality": "Dallas",
                        "countrySecondarySubdivision": "Dallas",
                        "countrySubdivisionName": "Texas",
                    },
                    "position": {"lat": 32.7767, "lon": -96.797},
                },
                {
                    "address": {
                        "freeformAddress": "Dallas, TX",
                        "municipality": "Dallas",
                        "countrySecondarySubdivision": "Dallas",
                        "countrySubdivisionName": "Texas",
                    },
                    "position": {"lat": 32.7767, "lon": -96.797},
                },
                {
                    "address": {
                        "freeformAddress": "Dallas, OR",
                        "municipality": "Dallas",
                        "countrySecondarySubdivision": "Polk",
                        "countrySubdivisionName": "Oregon",
                    },
                    "position": {"lat": 44.9193, "lon": -123.317},
                },
            ]
        }
        response = self.client.get("/api/places?q=Dall")
        self.assertEqual(response.status_code, 200)
        results = response.json()["results"]
        self.assertEqual(len(results), 2)
        self.assertEqual(results[0]["label"], "Dallas, TX")
        self.assertEqual(results[0]["subtitle"], "Texas")
        self.assertEqual(results[1]["label"], "Dallas, OR")
        self.assertEqual(results[1]["subtitle"], "Polk County, Oregon")

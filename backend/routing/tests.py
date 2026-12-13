import unittest

from .recommend import recommend, summarize
from .risk import Risk, checkpoint_risk, rain_risk, snow_risk, wind_risk


class RiskRules(unittest.TestCase):
    def test_wind_and_load_boundaries(self):
        cases = [
            (24.9, 0, Risk.LOW), (25, 0, Risk.MODERATE), (34.9, 0, Risk.MODERATE),
            (35, 40_000, Risk.HIGH), (35, 40_001, Risk.SEVERE),
            (45, 30_000, Risk.SEVERE), (45, 30_001, Risk.NO_TRAVEL),
            (55, 0, Risk.NO_TRAVEL),
        ]
        for mph, load, expected in cases:
            with self.subTest(mph=mph, load=load):
                self.assertEqual(wind_risk(mph, load), expected)

    def test_precipitation_boundaries(self):
        self.assertEqual(rain_risk(0.25), Risk.HIGH)
        self.assertEqual(rain_risk(1.00), Risk.SEVERE)
        self.assertEqual(rain_risk(1.01), Risk.NO_TRAVEL)
        self.assertEqual(snow_risk(0.49), Risk.LOW)
        self.assertEqual(snow_risk(3.0), Risk.SEVERE)

    def test_worst_condition_wins(self):
        self.assertEqual(checkpoint_risk(10, 0.6, 0, 20_000), Risk.SEVERE)


class Recommendation(unittest.TestCase):
    def route(self, route_id, middle, hours=10):
        return summarize(route_id, [(0, Risk.LOW), (50, middle), (100, Risk.LOW)], hours)

    def test_mileage_is_split_between_neighbours(self):
        self.assertEqual(self.route("a", Risk.SEVERE).severe_miles, 50)

    def test_severe_beats_no_travel(self):
        best = recommend([self.route("closed", Risk.NO_TRAVEL, 1), self.route("severe", Risk.SEVERE, 20)])
        self.assertEqual(best.route_id, "severe")

    def test_travel_time_breaks_ties(self):
        best = recommend([self.route("slow", Risk.LOW, 12), self.route("fast", Risk.LOW, 9)])
        self.assertEqual(best.route_id, "fast")

    def test_tiny_no_travel_stretch_still_blocks(self):
        route = summarize("x", [(0, Risk.LOW), (50, Risk.LOW), (50.05, Risk.NO_TRAVEL)], 1)
        self.assertFalse(route.passable)

    def test_nothing_passable(self):
        self.assertIsNone(recommend([self.route("x", Risk.NO_TRAVEL)]))

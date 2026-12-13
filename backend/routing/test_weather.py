from datetime import datetime, timezone
from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import SimpleTestCase

from . import weather

START = datetime(2026, 1, 1, 10, tzinfo=timezone.utc)
HOURS = [int(START.timestamp()) + i * 3600 for i in range(3)]


def location(snow_unit="inch", **series):
    names = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall", "temperature_2m")
    hourly = {"time": HOURS} | {name: series.get(name, [0, 0, 0]) for name in names}
    return {"hourly": hourly, "hourly_units": {"snowfall": snow_unit}}


class Forecasts(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_wind_uses_nearest_hour_and_rain_uses_the_hour_ending_after_arrival(self):
        forecast = location(
            wind_speed_10m=[10, 20, 30], rain=[0, 0.2, 0.4], showers=[0, 0.1, 0]
        )["hourly"]
        arrival = START.replace(minute=20)
        conditions = weather.conditions_at(forecast, arrival)
        self.assertEqual(conditions.wind_mph, 10)
        self.assertAlmostEqual(conditions.rain_in, 0.3)

    def test_missing_data_is_never_treated_as_calm(self):
        forecast = location(wind_speed_10m=[None, None, None])["hourly"]
        with self.assertRaises(weather.WeatherError):
            weather.conditions_at(forecast, START)

    @patch.object(weather.requests, "get")
    def test_nearby_points_share_one_request_and_repeats_are_cached(self, get):
        get.return_value = Mock(status_code=200, ok=True, json=lambda: location("cm", snowfall=[2.54] * 3))
        points = [(35.01, -100.01), (35.02, -100.02)]
        for _ in range(2):
            forecasts = weather.fetch_forecasts(points, START, START)
        self.assertEqual(get.call_count, 1)
        self.assertEqual(forecasts[(35.0, -100.0)]["snowfall"], [1, 1, 1])

"""Hourly forecasts from Open-Meteo, one per grid cell of roughly 7 miles."""
from dataclasses import dataclass
from datetime import datetime, timezone

import requests
from django.core.cache import cache

from .geo import Point

URL = "https://api.open-meteo.com/v1/forecast"
VARIABLES = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall", "temperature_2m")
CELL_DECIMALS = 1
BATCH_SIZE = 100
CACHE_SECONDS = 30 * 60
HOUR = 3600
CM_PER_INCH = 2.54

Cell = tuple[float, float]


class WeatherError(Exception):
    pass


@dataclass(frozen=True)
class Conditions:
    wind_mph: float
    gust_mph: float
    rain_in: float  # inches in one hour, including showers
    snow_in: float  # inches of snowfall in one hour
    temperature_f: float


def cell_of(point: Point) -> Cell:
    return round(point[0], CELL_DECIMALS), round(point[1], CELL_DECIMALS)


def _hour_label(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, timezone.utc).strftime("%Y-%m-%dT%H:%M")


def _parse(location: dict) -> dict:
    hourly = dict(location["hourly"])
    if location["hourly_units"]["snowfall"] == "cm":
        hourly["snowfall"] = [v if v is None else v / CM_PER_INCH for v in hourly["snowfall"]]
    return hourly


def _limit_reason(response: requests.Response) -> str:
    """Says whether the minute, hour or day limit was hit, if the service tells us."""
    try:
        return str(response.json()["reason"])
    except (ValueError, KeyError, TypeError):
        return "Try again in a minute."


def _request(cells: list[Cell], first: int, last: int) -> list[dict]:
    params = {
        "latitude": ",".join(str(lat) for lat, _ in cells),
        "longitude": ",".join(str(lon) for _, lon in cells),
        "hourly": ",".join(VARIABLES),
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "temperature_unit": "fahrenheit",
        "timeformat": "unixtime",
        "timezone": "GMT",
        "start_hour": _hour_label(first),
        "end_hour": _hour_label(last),
    }
    try:
        response = requests.get(URL, params=params, timeout=30)
    except requests.RequestException:
        raise WeatherError("Could not reach the weather service.") from None
    if response.status_code == 429:
        raise WeatherError(f"Weather service limit reached. {_limit_reason(response)}")
    if not response.ok:
        raise WeatherError(f"Weather request failed with status {response.status_code}.")

    data = response.json()
    return [_parse(item) for item in (data if isinstance(data, list) else [data])]


def fetch_forecasts(points: list[Point], start: datetime, end: datetime) -> dict[Cell, dict]:
    """Forecasts covering start..end. Nearby points share a cell, and cells are cached."""
    first = int(start.timestamp()) // HOUR * HOUR
    last = (int(end.timestamp()) // HOUR + 1) * HOUR
    cells = sorted({cell_of(point) for point in points})
    keys = {cell: f"wx:{cell[0]}:{cell[1]}:{first}:{last}" for cell in cells}

    cached = cache.get_many(keys.values())
    forecasts = {cell: cached[key] for cell, key in keys.items() if key in cached}
    missing = [cell for cell in cells if cell not in forecasts]
    for i in range(0, len(missing), BATCH_SIZE):
        batch = missing[i : i + BATCH_SIZE]
        fetched = dict(zip(batch, _request(batch, first, last), strict=True))
        cache.set_many({keys[cell]: forecast for cell, forecast in fetched.items()}, CACHE_SECONDS)
        forecasts |= fetched
    return forecasts


def conditions_at(forecast: dict, when: datetime) -> Conditions:
    """Weather at the moment of arrival.

    Wind speed and temperature are instant readings, so take the nearest hour.
    Rain, snow and gusts describe the hour *before* their timestamp, so take the
    first timestamp after arrival. Missing data is an error, never "calm".
    """
    timestamp = int(when.timestamp())
    nearest = (timestamp + HOUR // 2) // HOUR * HOUR
    ending = (timestamp // HOUR + 1) * HOUR
    times = forecast["time"]

    def at(name: str, hour: int) -> float:
        index = (hour - times[0]) // HOUR
        value = forecast[name][index] if 0 <= index < len(times) else None
        if value is None:
            raise WeatherError("No forecast is available for part of this trip.")
        return value

    return Conditions(
        wind_mph=at("wind_speed_10m", nearest),
        gust_mph=at("wind_gusts_10m", ending),
        rain_in=at("rain", ending) + at("showers", ending),
        snow_in=at("snowfall", ending),
        temperature_f=at("temperature_2m", nearest),
    )

"""Thin TomTom client: geocoding and truck routing.

Error messages never include the request URL, because the API key is in it.
"""
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import requests
from django.conf import settings

from .geo import Point

BASE_URL = "https://api.tomtom.com"
TRUCK_EMPTY_WEIGHT_LB = 35_000  # typical tractor plus 53 ft dry van
TRUCK_MAX_SPEED_KMH = 105  # about 65 mph, so ETAs are not car ETAs
KG_PER_LB = 0.45359237


class TomTomError(Exception):
    pass


class LocationNotFound(Exception):
    pass


@dataclass(frozen=True)
class Place:
    label: str
    point: Point


@dataclass(frozen=True)
class Route:
    distance_miles: float
    duration_seconds: int
    legs: list[list[Point]]

    @property
    def points(self) -> list[Point]:
        return [point for leg in self.legs for point in leg]


def _get(path: str, params: dict) -> dict:
    if not settings.TOMTOM_API_KEY:
        raise TomTomError("TOMTOM_API_KEY is not set on the server.")

    for attempt in range(2):
        try:
            response = requests.get(
                BASE_URL + path, params={**params, "key": settings.TOMTOM_API_KEY}, timeout=30
            )
        except requests.RequestException:
            raise TomTomError("Could not reach TomTom.") from None
        if response.status_code == 429 and attempt == 0:
            time.sleep(1)  # free tier allows only a few requests per second
            continue
        break

    if not response.ok:
        raise TomTomError(f"TomTom request failed with status {response.status_code}.")
    return response.json()


def geocode(query: str) -> Place:
    data = _get(f"/search/2/geocode/{quote(query, safe='')}.json", {"limit": 1, "countrySet": "US"})
    if not data["results"]:
        raise LocationNotFound(query)
    best = data["results"][0]
    return Place(best["address"]["freeformAddress"], (best["position"]["lat"], best["position"]["lon"]))


def suggest(query: str, limit: int = 5) -> list[dict]:
    data = _get(
        f"/search/2/geocode/{quote(query, safe='')}.json",
        {"limit": limit + 3, "countrySet": "US", "typeahead": "true"},
    )
    suggestions: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for item in data.get("results", []):
        address = item.get("address") or {}
        label = address.get("freeformAddress")
        position = item.get("position")
        if not label or not position:
            continue
        county = address.get("countrySecondarySubdivision")
        state = address.get("countrySubdivisionName")
        municipality = address.get("municipality")
        parts = []
        if county and county != municipality:
            parts.append(f"{county} County" if "County" not in county else county)
        if state:
            parts.append(state)
        subtitle = ", ".join(parts) or "United States"
        key = (label, subtitle)
        if key in seen:
            continue
        seen.add(key)
        suggestions.append({
            "label": label,
            "subtitle": subtitle,
            "lat": position["lat"],
            "lon": position["lon"],
        })
        if len(suggestions) >= limit:
            break
    return suggestions


def calculate_routes(
    stops: list[Point], departure: datetime, load_lb: int, alternatives: int = 0
) -> list[Route]:
    locations = ":".join(f"{lat},{lon}" for lat, lon in stops)
    leaving_now = departure <= datetime.now(timezone.utc) + timedelta(minutes=1)
    params = {
        "travelMode": "truck",
        "vehicleCommercial": "true",
        "vehicleWeight": round((load_lb + TRUCK_EMPTY_WEIGHT_LB) * KG_PER_LB),
        "vehicleMaxSpeed": TRUCK_MAX_SPEED_KMH,
        "departAt": "now" if leaving_now else departure.isoformat(timespec="seconds"),
    }
    if alternatives:
        params["maxAlternatives"] = alternatives

    data = _get(f"/routing/1/calculateRoute/{locations}/json", params)
    return [
        Route(
            distance_miles=route["summary"]["lengthInMeters"] / 1609.344,
            duration_seconds=route["summary"]["travelTimeInSeconds"],
            legs=[[(p["latitude"], p["longitude"]) for p in leg["points"]] for leg in route["legs"]],
        )
        for route in data["routes"]
    ]

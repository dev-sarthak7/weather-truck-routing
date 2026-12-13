from django.core.cache import cache
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from . import tomtom
from .assessment import AssessedRoute, Checkpoint, assess_routes
from .corridor import corridor_forecast
from .geo import haversine_miles, simplify
from .planner import ROUTES_WANTED, plan_routes
from .recommend import explain, rank, recommend
from .serializers import CorridorRequestSerializer, PlanRequestSerializer
from .weather import WeatherError


def _error(detail: str, status: int) -> Response:
    return Response({"detail": detail}, status=status)


def _place(place: tomtom.Place) -> dict:
    return {"label": place.label, "lat": place.point[0], "lon": place.point[1]}


def _checkpoint(checkpoint: Checkpoint) -> dict:
    conditions = checkpoint.conditions
    return {
        "mile": round(checkpoint.mile, 1),
        "lat": round(checkpoint.point[0], 5),
        "lon": round(checkpoint.point[1], 5),
        "eta": checkpoint.eta.isoformat(timespec="seconds"),
        "risk": checkpoint.risk.name,
        "hazards": {name: level.name for name, level in checkpoint.hazards.items()},
        "wind_mph": round(conditions.wind_mph, 1),
        "gust_mph": round(conditions.gust_mph, 1),
        "rain_in": round(conditions.rain_in, 3),
        "snow_in": round(conditions.snow_in, 3),
        "temperature_f": round(conditions.temperature_f),
    }


def _route(assessed: AssessedRoute) -> dict:
    route, summary = assessed.route, assessed.summary
    return {
        "id": summary.route_id,
        "distance_miles": round(route.distance_miles, 1),
        "duration_hours": round(summary.duration_hours, 2),
        # GeoJSON order is [lon, lat]
        "geometry": [[round(lon, 5), round(lat, 5)] for lat, lon in simplify(route.points)],
        "summary": {
            "no_travel_miles": summary.no_travel_miles,
            "severe_miles": summary.severe_miles,
            "high_miles": summary.high_miles,
            "average_risk": summary.average_risk,
        },
        "checkpoints": [_checkpoint(c) for c in assessed.checkpoints],
    }


@api_view(["POST"])
def plan(request: Request) -> Response:
    serializer = PlanRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    trip = serializer.validated_data

    try:
        origin = tomtom.geocode(trip["origin"])
        destination = tomtom.geocode(trip["destination"])
        if haversine_miles(origin.point, destination.point) < 1:
            return _error("Origin and destination are the same place.", 400)

        routes = plan_routes(
            origin.point, destination.point, trip["departure"], trip["load_weight_lb"]
        )
        if not routes:
            return _error("No truck route was found between these places.", 502)

        assessed = assess_routes(
            {chr(ord("A") + i): route for i, route in enumerate(routes)},
            trip["departure"],
            trip["interval_miles"],
            trip["load_weight_lb"],
        )
    except tomtom.LocationNotFound as error:
        return _error(f'Could not find "{error}" in the US.', 400)
    except (tomtom.TomTomError, WeatherError) as error:
        return _error(str(error), 502)

    summaries = [a.summary for a in assessed]
    best = recommend(summaries)
    warnings = []
    if len(assessed) < ROUTES_WANTED:
        warnings.append(f"Only {len(assessed)} distinct truck route(s) exist for this trip.")
    if best is None:
        warnings.append("Every route hits No Travel conditions. Delay the departure.")

    return Response({
        "origin": _place(origin),
        "destination": _place(destination),
        "departure": trip["departure"].isoformat(),
        "interval_miles": trip["interval_miles"],
        "recommended_route_id": best.route_id if best else None,
        "ranking": [summary.route_id for summary in rank(summaries)],
        "reasons": explain(summaries),
        "routes": [_route(a) for a in assessed],
        "warnings": warnings,
    })


class PlacesThrottle(AnonRateThrottle):
    scope = "places"


@api_view(["GET"])
@throttle_classes([PlacesThrottle])
def places(request: Request) -> Response:
    query = str(request.query_params.get("q", "")).strip()
    if len(query) < 2:
        return Response({"results": []})
    if len(query) > 120:
        return _error("Query is too long.", 400)

    cache_key = f"places:v1:{query.lower()}"
    if (cached := cache.get(cache_key)) is not None:
        return Response({"results": cached})

    try:
        results = tomtom.suggest(query)
    except tomtom.TomTomError as error:
        return _error(str(error), 502)

    cache.set(cache_key, results, timeout=3600)
    return Response({"results": results})


@api_view(["POST"])
def corridor(request: Request) -> Response:
    serializer = CorridorRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data

    try:
        return Response(corridor_forecast(data["geometry"], data["departure"]))
    except WeatherError as error:
        return _error(str(error), 502)

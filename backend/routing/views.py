from rest_framework.decorators import api_view
from rest_framework.request import Request
from rest_framework.response import Response

from . import tomtom
from .geo import simplify
from .planner import ROUTES_WANTED, plan_routes
from .serializers import PlanRequestSerializer


def _place(place: tomtom.Place) -> dict:
    return {"label": place.label, "lat": place.point[0], "lon": place.point[1]}


def _route(route_id: str, route: tomtom.Route) -> dict:
    return {
        "id": route_id,
        "distance_miles": round(route.distance_miles, 1),
        "duration_hours": round(route.duration_seconds / 3600, 2),
        # GeoJSON order is [lon, lat]
        "geometry": [[round(lon, 5), round(lat, 5)] for lat, lon in simplify(route.points)],
    }


@api_view(["POST"])
def plan(request: Request) -> Response:
    serializer = PlanRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    trip = serializer.validated_data

    try:
        origin = tomtom.geocode(trip["origin"])
        destination = tomtom.geocode(trip["destination"])
        routes = plan_routes(origin.point, destination.point, trip["departure"], trip["load_weight_lb"])
    except tomtom.LocationNotFound as error:
        return Response({"detail": f'Could not find "{error}" in the US.'}, status=400)
    except tomtom.TomTomError as error:
        return Response({"detail": str(error)}, status=502)

    warnings = []
    if len(routes) < ROUTES_WANTED:
        warnings.append(f"Only {len(routes)} distinct truck route(s) exist for this trip.")

    return Response({
        "origin": _place(origin),
        "destination": _place(destination),
        "departure": trip["departure"].isoformat(),
        "routes": [_route(chr(ord("A") + i), route) for i, route in enumerate(routes)],
        "warnings": warnings,
    })

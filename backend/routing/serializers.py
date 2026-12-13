from datetime import datetime, timedelta, timezone

from rest_framework import serializers

from .geo import haversine_miles

MAX_DAYS_AHEAD = 10  # leaves forecast room for a multi-day trip
MAX_ROUTE_MILES = 6000


def _check_departure(value: datetime, grace: timedelta) -> datetime:
    now = datetime.now(timezone.utc)
    if value < now - grace:
        raise serializers.ValidationError("Departure cannot be in the past.")
    if value > now + timedelta(days=MAX_DAYS_AHEAD):
        raise serializers.ValidationError(f"Departure must be within {MAX_DAYS_AHEAD} days.")
    return value


class PlanRequestSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=200)
    destination = serializers.CharField(max_length=200)
    departure = serializers.DateTimeField()
    load_weight_lb = serializers.IntegerField(min_value=0, max_value=60_000)
    interval_miles = serializers.ChoiceField(choices=[10, 25, 50], default=25)

    def validate_departure(self, value: datetime) -> datetime:
        return _check_departure(value, grace=timedelta(minutes=5))


class CorridorRequestSerializer(serializers.Serializer):
    departure = serializers.DateTimeField()
    geometry = serializers.ListField(  # [lon, lat] pairs, as returned by the route planner
        child=serializers.ListField(child=serializers.FloatField(), min_length=2, max_length=2),
        min_length=2,
        max_length=5000,
    )

    def validate_departure(self, value: datetime) -> datetime:
        # A trip planned a while ago can still be explored.
        return _check_departure(value, grace=timedelta(days=1))

    def validate_geometry(self, value: list[list[float]]) -> list[tuple[float, float]]:
        if not all(-180 <= lon <= 180 and -90 < lat < 90 for lon, lat in value):
            raise serializers.ValidationError("Coordinates must be [longitude, latitude].")
        points = [(lat, lon) for lon, lat in value]
        if sum(map(haversine_miles, points, points[1:])) > MAX_ROUTE_MILES:
            raise serializers.ValidationError("Route is too long.")
        return points

"""Turn checkpoint risks into route mileage summaries and pick a route."""
from dataclasses import dataclass

from .risk import Risk


@dataclass(frozen=True)
class RouteSummary:
    route_id: str
    no_travel_miles: float
    severe_miles: float
    high_miles: float
    average_risk: float  # distance-weighted, 0 (Low) to 4 (No Travel)
    duration_hours: float
    passable: bool  # from the checkpoints, so rounding can never hide a No Travel


def summarize(route_id: str, checkpoints: list[tuple[float, Risk]], duration_hours: float) -> RouteSummary:
    """checkpoints: (mile_marker, risk), sorted, including origin and destination.

    Each checkpoint owns half the distance to each neighbour, so a short final
    gap is not counted as a full sampling interval.
    """
    if len(checkpoints) < 2:
        raise ValueError("a route needs at least an origin and a destination")

    miles = {risk: 0.0 for risk in Risk}
    for (start, start_risk), (end, end_risk) in zip(checkpoints, checkpoints[1:]):
        half = (end - start) / 2
        miles[start_risk] += half
        miles[end_risk] += half

    total = sum(miles.values())
    average = sum(risk * m for risk, m in miles.items()) / total if total else 0.0
    return RouteSummary(
        route_id,
        round(miles[Risk.NO_TRAVEL], 1),
        round(miles[Risk.SEVERE], 1),
        round(miles[Risk.HIGH], 1),
        round(average, 3),
        duration_hours,
        passable=all(risk < Risk.NO_TRAVEL for _, risk in checkpoints),
    )


def rank(routes: list[RouteSummary]) -> list[RouteSummary]:
    """Best first. No Travel miles outrank everything: the brief's list starts at
    Severe, but a closed-road condition can never be preferable to a Severe one.
    """
    return sorted(routes, key=lambda r: (
        r.no_travel_miles, r.severe_miles, r.high_miles, r.average_risk, r.duration_hours,
    ))


def recommend(routes: list[RouteSummary]) -> RouteSummary | None:
    """None means every option hits No Travel: tell the driver to delay."""
    return next((r for r in rank(routes) if r.passable), None)

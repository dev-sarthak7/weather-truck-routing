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


def _miles(value: float) -> str:
    return f"{value:.0f}" if value >= 1 else f"{value:.1f}"


def _duration(hours: float) -> str:
    whole_hours, minutes = divmod(round(hours * 60), 60)
    return f"{whole_hours} h {minutes} min" if whole_hours else f"{minutes} min"


def explain(routes: list[RouteSummary]) -> list[str]:
    """Plain sentences saying why the winner won. Empty if nothing is passable."""
    best = recommend(routes)
    if best is None:
        return []

    others = [r for r in rank(routes) if r != best]
    reasons = [
        f"Route {r.route_id} is ruled out because it hits No Travel conditions."
        for r in others
        if not r.passable
    ]
    rivals = [r for r in others if r.passable]
    if not rivals:
        return [f"Route {best.route_id} is the only route you can drive.", *reasons]

    # Compare with the runner-up on the first rule that separates them.
    second = rivals[0]
    pair = f"Route {best.route_id}", f"route {second.route_id}"
    if best.severe_miles < second.severe_miles:
        gap = _miles(second.severe_miles - best.severe_miles)
        reasons.append(f"{pair[0]} has {gap} fewer Severe miles than {pair[1]}.")
    elif best.high_miles < second.high_miles:
        gap = _miles(second.high_miles - best.high_miles)
        reasons.append(f"{pair[0]} has {gap} fewer High miles than {pair[1]}.")
    elif best.average_risk < second.average_risk:
        reasons.append(
            f"{pair[0]} has a lower average risk than {pair[1]} "
            f"({best.average_risk:.2f} against {second.average_risk:.2f}, on a scale of 0 to 4)."
        )
    else:
        reasons.append(f"{pair[0]} and {pair[1]} carry the same weather risk, so travel time decides.")

    fastest = min([best, *rivals], key=lambda r: r.duration_hours)
    if fastest != best:
        extra = _duration(best.duration_hours - fastest.duration_hours)
        reasons.append(f"It takes {extra} longer than route {fastest.route_id}, the fastest you can drive.")
    return reasons

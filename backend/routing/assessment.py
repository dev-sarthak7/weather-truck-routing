"""Walk each route: where the truck will be, when, and the weather at that moment."""
from dataclasses import dataclass
from datetime import datetime, timedelta

from . import tomtom, weather
from .geo import Point, sample
from .recommend import RouteSummary, summarize
from .risk import Risk, checkpoint_risk, rain_risk, snow_risk, wind_risk


@dataclass(frozen=True)
class Checkpoint:
    mile: float
    point: Point
    eta: datetime
    conditions: weather.Conditions
    hazards: dict[str, Risk]  # which condition is driving the risk
    risk: Risk


@dataclass(frozen=True)
class AssessedRoute:
    route: tomtom.Route
    checkpoints: list[Checkpoint]
    summary: RouteSummary


Timeline = list[tuple[float, Point, datetime]]


def _timeline(route: tomtom.Route, departure: datetime, interval_miles: int) -> Timeline:
    """ETAs assume a steady pace: TomTom's travel time spread evenly over distance."""
    samples = sample(route.points, interval_miles)
    total = samples[-1][0]
    return [
        (mile, point, departure + timedelta(seconds=route.duration_seconds * mile / total))
        for mile, point in samples
    ]


def _checkpoint(mile: float, point: Point, eta: datetime, forecast: dict, load_lb: int) -> Checkpoint:
    now = weather.conditions_at(forecast, eta)
    return Checkpoint(
        mile=mile,
        point=point,
        eta=eta,
        conditions=now,
        hazards={
            "wind": wind_risk(now.wind_mph, load_lb),
            "rain": rain_risk(now.rain_in),
            "snow": snow_risk(now.snow_in),
        },
        risk=checkpoint_risk(now.wind_mph, now.rain_in, now.snow_in, load_lb),
    )


def assess_routes(
    routes: dict[str, tomtom.Route], departure: datetime, interval_miles: int, load_lb: int
) -> list[AssessedRoute]:
    timelines = {key: _timeline(route, departure, interval_miles) for key, route in routes.items()}
    # One fetch for all routes, so shared stretches of road are requested once.
    forecasts = weather.fetch_forecasts(
        [point for timeline in timelines.values() for _, point, _ in timeline],
        departure,
        max(timeline[-1][2] for timeline in timelines.values()),
    )

    assessed = []
    for route_id, route in routes.items():
        checkpoints = [
            _checkpoint(mile, point, eta, forecasts[weather.cell_of(point)], load_lb)
            for mile, point, eta in timelines[route_id]
        ]
        summary = summarize(
            route_id, [(c.mile, c.risk) for c in checkpoints], route.duration_seconds / 3600
        )
        assessed.append(AssessedRoute(route, checkpoints, summary))
    return assessed

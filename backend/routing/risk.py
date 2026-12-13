"""Weather risk rules. Pure functions: no Django, no network.

Band edges: a value on a shared edge goes to the higher band (rain 0.25 is HIGH).
The exception is the top edge, because the brief says rain > 1.00 and snow > 3.0.
"""
from enum import IntEnum


class Risk(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


def wind_risk(mph: float, load_lb: float) -> Risk:
    if mph >= 55:
        return Risk.NO_TRAVEL
    if mph >= 45:
        return Risk.NO_TRAVEL if load_lb > 30_000 else Risk.SEVERE
    if mph >= 35:
        return Risk.SEVERE if load_lb > 40_000 else Risk.HIGH
    if mph >= 25:
        return Risk.MODERATE
    return Risk.LOW


def _precip_risk(rate: float, moderate: float, high: float, severe: float, stop: float) -> Risk:
    if rate > stop:
        return Risk.NO_TRAVEL
    if rate >= severe:
        return Risk.SEVERE
    if rate >= high:
        return Risk.HIGH
    if rate >= moderate:
        return Risk.MODERATE
    return Risk.LOW


def rain_risk(in_per_hr: float) -> Risk:
    return _precip_risk(in_per_hr, 0.10, 0.25, 0.50, 1.00)


def snow_risk(in_per_hr: float) -> Risk:
    return _precip_risk(in_per_hr, 0.5, 1.0, 2.0, 3.0)


def checkpoint_risk(wind_mph: float, rain_in: float, snow_in: float, load_lb: float) -> Risk:
    """A checkpoint is as dangerous as its worst condition."""
    return max(wind_risk(wind_mph, load_lb), rain_risk(rain_in), snow_risk(snow_in))

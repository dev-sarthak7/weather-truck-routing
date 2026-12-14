# Truck route weather

Helps a truck driver pick the safest of up to three routes, using the weather forecast
for the time the truck will actually be at each point. React, Django REST Framework,
TomTom (geocoding and truck routing) and Open-Meteo (forecasts).

- Live app: https://weather-truck-routing-wuh8.onrender.com/ (free hosting: the first visit can take about a minute)
- Walkthrough (project): https://www.loom.com/share/82386e4c8eeb4ca481f8c187ea22a184
- Walkthrough (codebase): https://www.loom.com/share/94a93d8a83f540d49049d5f79fd8dc5f

## What it does

- Takes origin and destination (with US typeahead suggestions via `/api/places`), departure date/time, and cargo load weight.
- Builds up to three distinct truck routes.
- Checks the weather every 10, 25 or 50 miles at the estimated arrival time.
- Rates each checkpoint and recommends a route, saying why.
- Shows routes, checkpoints, arrival times and risk summaries on a map with Light and Dark modes.
- Draws a wind, rain or snow heatmap along the selected route, 0 to 48 hours from departure.

## How a request flows

```mermaid
flowchart LR
  A[React form] --> B[POST /api/routes]
  B --> C[TomTom: geocode and truck routes]
  C --> D[Checkpoints and arrival times]
  D --> E[Open-Meteo forecasts]
  E --> F[Risk rules and ranking]
  F --> G[Map and route comparison]
  G --> H[POST /api/corridor: heatmap data]
```

## Risk and recommendation

A checkpoint takes the worst of its wind, rain and snow levels, then the load rules apply to wind.
Routes are ordered by:

1. Fewest No Travel miles
2. Fewest Severe miles
3. Fewest High miles
4. Lowest average risk (weighted by distance, 0 to 4)
5. Shortest travel time

Choices made where the brief leaves room:

- **No Travel comes first.** A route with a No Travel stretch is never recommended. If every
  route has one, the app says to delay departure.
- **Shared band edges go to the higher level.** 0.25 in/hr of rain is High.
- **Miles are split between neighbouring checkpoints,** so a short last gap is not counted
  as a full interval.
- **Forecast timing.** Wind is read from the hour nearest arrival. Rain and snow are hourly
  totals, so the hour that covers arrival is used. Rain includes showers.
- **Missing forecast data is an error,** never treated as calm.

## Design notes

- **Three routes.** TomTom does not guarantee alternatives. When it returns fewer than three
  distinct ones, the app routes through points either side of the direct line, and rejects
  results that mostly repeat another route, double back, or take over 1.5 times as long.
- **Weather requests.** Forecasts are fetched in batches for cells of about 7 miles, shared
  between routes and cached for 30 minutes.
- **Heatmap.** One request returns all 49 hours on a grid of at most 150 points. The browser
  works out the pixel geometry once, so the slider only recolours an image.
- **Map payload.** Route lines are simplified on the server.
- **Secrets.** The TomTom key stays on the server and is kept out of error messages.

## Assumptions and limitations

- Arrival times assume a steady pace. **Rest breaks and hours-of-service limits are not
  modelled**, so long trips arrive later in practice.
- Wind risk uses sustained speed. Gusts are shown but do not change the rating.
- Gross weight is taken as cargo plus a 35,000 lb tractor and trailer. Top speed is about
  65 mph. Vehicle height, length and hazardous loads are not considered.
- US locations only. Departure can be up to 10 days ahead.
- Times are shown in the viewer's time zone.
- Some trips have fewer than three sensible truck routes, and the app says so.
- Long trips use a coarser heatmap grid.
- Open-Meteo's free tier limits requests by IP address, which shared hosting can exhaust.

## Run locally

Needs Python 3.10+, Node 20.19+ or 22.12+, and a free TomTom API key.

```bash
# API on http://127.0.0.1:8000
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # add TOMTOM_API_KEY
python manage.py runserver

# App on http://localhost:5173 (second terminal)
cd frontend
npm install
npm run dev
```

Tests (no API key or network needed): `python manage.py test routing`

## Deploy

The `Dockerfile` builds the React app and serves it from Django, so there is one service and
no CORS setup. On Render, create a Blueprint from this repository (`render.yaml`) and enter
`TOMTOM_API_KEY`.

## Layout

```
backend/routing/
  risk.py, recommend.py   risk rules and route ranking (pure Python)
  planner.py              up to three distinct routes
  assessment.py           checkpoints, arrival times, risk
  corridor.py             heatmap grid and hourly series
  tomtom.py, weather.py   third-party API clients
frontend/src/
  components/             form, autocomplete, glass date picker, routes, checkpoints, map, weather HUD
  heatmap.ts              grid to image (light and dark palettes)
  theme.ts                light/dark theme state and system sync
```

"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeftRight, CalendarDays, Search, ArrowRight } from "lucide-react";
import { PlaceField, normalizePlace, type PlaceOption } from "@/components/trips/PlaceField";
import { apiFetch } from "@/lib/client/api";
import type { TripDTO } from "@/lib/types";

type RouteInfo = { departure: string; destination: string; upcoming: number };

/** Routes for the suggestions; falls back to the trip list when the backend has no /api/routes yet. */
let routesRequest: Promise<RouteInfo[]> | null = null;
function loadRoutes() {
  routesRequest ??= apiFetch<{ routes: RouteInfo[] }>("/api/routes")
    .then((data) => data.routes)
    .catch(async () => {
      const data = await apiFetch<{ trips: TripDTO[] }>("/api/trips");
      const byRoute = new Map<string, RouteInfo>();
      for (const trip of data.trips) {
        const key = `${trip.departure}|${trip.destination}`;
        const route = byRoute.get(key) ?? { departure: trip.departure, destination: trip.destination, upcoming: 0 };
        if (trip.status === "planifie" && new Date(trip.departAt).getTime() > Date.now()) route.upcoming += 1;
        byRoute.set(key, route);
      }
      return [...byRoute.values()];
    })
    .catch(() => {
      routesRequest = null; // try again next time the form mounts
      return [];
    });
  return routesRequest;
}

/** Places on one side of the routes, with their number of upcoming departures. */
function placesOf(routes: RouteInfo[], side: "departure" | "destination"): PlaceOption[] {
  const counts = new Map<string, number>();
  for (const route of routes) counts.set(route[side], (counts.get(route[side]) ?? 0) + route.upcoming);
  return [...counts].map(([name, upcoming]) => ({ name, upcoming }));
}

export function SearchForm({
  initial = {},
  variant = "panel",
}: {
  initial?: { departure?: string; destination?: string; date?: string };
  variant?: "panel" | "inline";
}) {
  const router = useRouter();
  const [departure, setDeparture] = useState(initial.departure ?? "");
  const [destination, setDestination] = useState(initial.destination ?? "");
  const [date, setDate] = useState(initial.date ?? "");
  const [routes, setRoutes] = useState<RouteInfo[]>([]);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let active = true;
    loadRoutes().then((list) => { if (active) setRoutes(list); });
    return () => { active = false; };
  }, []);

  // Once one side is a known city, the other side only suggests cities it has a route with.
  const suggestions = useMemo(() => {
    const knownDeparture = routes.find((route) => normalizePlace(route.departure) === normalizePlace(departure))?.departure;
    const knownDestination = routes.find((route) => normalizePlace(route.destination) === normalizePlace(destination))?.destination;
    const toDestination = knownDestination ? routes.filter((route) => route.destination === knownDestination) : [];
    const fromDeparture = knownDeparture ? routes.filter((route) => route.departure === knownDeparture) : [];
    return {
      departures: placesOf(toDestination.length ? toDestination : routes, "departure"),
      departureHeading: toDestination.length ? `Départs vers ${knownDestination}` : "Villes de départ",
      destinations: placesOf(fromDeparture.length ? fromDeparture : routes, "destination"),
      destinationHeading: fromDeparture.length ? `Destinations depuis ${knownDeparture}` : "Destinations",
    };
  }, [routes, departure, destination]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (departure.trim()) params.set("departure", departure.trim());
    if (destination.trim()) params.set("destination", destination.trim());
    if (date) params.set("date", date);
    router.push(`/trips${params.toString() ? `?${params}` : ""}`);
  }

  return (
    <form className={variant === "panel" ? "search-panel" : "search-panel search-panel-inline"} onSubmit={submit} role="search" aria-label="Rechercher un trajet">
      <div className="search-place-pair">
        <PlaceField
          id="departure"
          label="Départ"
          placeholder="Tapez une ville, ex. T…"
          value={departure}
          onChange={setDeparture}
          options={suggestions.departures}
          heading={suggestions.departureHeading}
          iconColor="var(--teal)"
        />
        <button
          type="button"
          className="search-swap"
          aria-label="Inverser départ et destination"
          title="Inverser départ et destination"
          onClick={() => { setDeparture(destination); setDestination(departure); }}
        >
          <ArrowLeftRight size={15} />
        </button>
        <PlaceField
          id="destination"
          label="Destination"
          placeholder="Où allez-vous ?"
          value={destination}
          onChange={setDestination}
          options={suggestions.destinations}
          heading={suggestions.destinationHeading}
          iconColor="var(--amber)"
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="travel-date">Date</label>
        <div style={{ position: "relative" }}>
          <CalendarDays size={16} style={{ position: "absolute", left: 13, top: 14, color: "var(--muted)" }} />
          <input id="travel-date" type="date" min={today} className="input" style={{ paddingLeft: 36 }} value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
      </div>
      <button className="btn btn-accent btn-lg" type="submit"><Search size={17} /> Rechercher</button>
      {variant === "panel" ? <span style={{ gridColumn: "1 / -1", fontSize: "0.75rem", color: "var(--muted)", display: "flex", alignItems: "center", gap: 6 }}><ArrowRight size={13} /> Tapez la première lettre d&apos;une ville pour voir les suggestions, ou laissez vide pour voir tous les trajets.</span> : null}
    </form>
  );
}

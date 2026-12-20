import Link from "next/link";
import { ArrowDownWideNarrow, SearchX } from "lucide-react";
import { SearchForm } from "@/components/trips/SearchForm";
import { requestTime } from "@/lib/format";
import { TripGroupCard, groupTripsByRouteAndDay, sortGroupsOpenFirst } from "@/components/trips/TripGroupCard";
import { EmptyState } from "@/components/ui/Primitives";
import { Reveal } from "@/components/ui/Reveal";
import { serverApi } from "@/lib/server-api";
import type { TripDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function TripsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  if (params.departure) query.set("departure", params.departure);
  if (params.destination) query.set("destination", params.destination);
  if (params.date) query.set("date", params.date);
  let trips: TripDTO[] = [];
  try {
    const data = await serverApi<{ trips: TripDTO[] }>(`/api/trips${query.size ? `?${query}` : ""}`);
    trips = data.trips;
  } catch {}
  const sort = params.sort === "destination" ? "destination" : params.sort === "departure" ? "departure" : "date";
  const sorted: TripDTO[] = [...trips].sort((a, b) => {
    if (sort === "date") return a.departAt.localeCompare(b.departAt);
    if (sort === "departure") return a.departure.localeCompare(b.departure, "fr");
    return a.destination.localeCompare(b.destination, "fr");
  });
  const now = requestTime();
  const groups = sortGroupsOpenFirst(groupTripsByRouteAndDay(sorted), now);
  const hasFilters = !!(params.departure || params.destination || params.date);

  return (
    <>
    <section className="page-band has-search">
      <div className="shell page-band-inner">
        <div className="eyebrow">Recherche de trajets</div>
        <h1 className="page-title">Trouvez votre prochain départ</h1>
        <p className="page-band-lede">Horaires du jour et places libres en temps réel, d&apos;après les réservations confirmées.</p>
        <div className="page-band-search">
          <SearchForm variant="inline" initial={{ departure: params.departure, destination: params.destination, date: params.date }} />
        </div>
      </div>
    </section>
    <div className="shell page-band-after">
      <div className="list-head-row" style={{ marginBottom: 18 }}>
        <div style={{ fontSize: "0.88rem", color: "var(--ink-soft)" }}>
          <strong className="mono">{groups.length}</strong> trajet{groups.length > 1 ? "s" : ""} trouvé{groups.length > 1 ? "s" : ""} · <span className="mono">{sorted.length}</span> départ{sorted.length > 1 ? "s" : ""}
          {hasFilters ? " pour ces critères" : ""}
        </div>
        <form method="get" action="/trips" className="sort-form">
          {["departure", "destination", "date"].map((key) => params[key] ? <input type="hidden" key={key} name={key} value={params[key]} /> : null)}
          <label className="label" htmlFor="sort" style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}><ArrowDownWideNarrow size={14} /> Trier</label>
          <select className="select" id="sort" name="sort" defaultValue={sort} style={{ width: "auto", minHeight: 38, padding: "7px 32px 7px 10px" }}>
            <option value="date">Date de départ</option>
            <option value="departure">Point de départ</option>
            <option value="destination">Destination</option>
          </select>
          <button className="btn btn-outline btn-sm" type="submit">Appliquer</button>
        </form>
      </div>

      {sorted.length ? (
        <Reveal stagger={0.05} style={{ display: "grid", gap: 12 } as React.CSSProperties}>
          {groups.map((group) => <TripGroupCard key={group.key} group={group} now={now} />)}
        </Reveal>
      ) : (
        <EmptyState
          icon={<SearchX size={28} />}
          title="Aucun trajet ne correspond à votre recherche"
          description="Essayez une autre destination, une autre date ou élargissez les critères de recherche."
          action={<Link className="btn btn-outline" href="/trips">Effacer les filtres</Link>}
        />
      )}
    </div>
    </>
  );
}

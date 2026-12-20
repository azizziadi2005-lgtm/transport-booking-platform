import Link from "next/link";
import { Armchair, ArrowRight, ArrowUpRight, BusFront, CircleCheck, Clock3, QrCode, Route, Search, ShieldCheck, TicketCheck } from "lucide-react";
import { SearchForm } from "@/components/trips/SearchForm";
import { TripCard, formatDateTime, isDepartureOpen } from "@/components/trips/TripCard";
import { Reveal } from "@/components/ui/Reveal";
import { formatPrice, requestTime } from "@/lib/format";
import { serverApi } from "@/lib/server-api";
import type { TripDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams;
  let trips: TripDTO[] = [];
  try {
    const data = await serverApi<{ trips: TripDTO[] }>("/api/trips");
    trips = data.trips;
  } catch {}
  // Departures that can still be booked come first; past or full ones only fill an empty list.
  const now = requestTime();
  const open = trips.filter((trip) => isDepartureOpen(trip, now));
  const upcoming = (open.length ? open : trips).slice(0, 3);
  const next = open[0];
  const withVehicle = open.filter((trip) => trip.bus).length;
  const availableSeats = open.reduce((sum, trip) => sum + trip.availableSeats, 0);

  return (
    <>
      {denied ? (
        <div className="access-notice" role="alert">
          <div className="shell">Cet espace est réservé aux administrateurs. Vous avez été redirigé vers l&apos;espace passager.</div>
        </div>
      ) : null}

      <section className="home-hero" aria-labelledby="home-title">
        <div className="hero-livery" aria-hidden="true"><span /><span /></div>
        <div className="shell hero-inner">
          <Reveal className="hero-copy" delay={0.08}>
            <div className="hero-kicker"><span className="hero-kicker-line" /> Une autre façon de prendre la route</div>
            <h1 className="display" id="home-title">La route,<br /><em>sans détour.</em></h1>
            <p className="hero-lede">
              Le bon trajet. Le siège que vous choisissez. Votre billet dans la poche. Tout commence ici, simplement.
            </p>
            <div className="hero-actions">
              <Link href="#recherche" className="btn btn-accent btn-lg">Trouver un trajet <ArrowRight size={17} /></Link>
              <Link href="/reservations" className="hero-secondary">Mes réservations <ArrowUpRight size={16} /></Link>
            </div>
            <ul className="hero-perks" aria-label="Avantages">
              <li className="hero-perk"><Armchair size={15} aria-hidden="true" /> Siège au choix</li>
              <li className="hero-perk"><ShieldCheck size={15} aria-hidden="true" /> Paiement sécurisé</li>
              <li className="hero-perk"><QrCode size={15} aria-hidden="true" /> Billet QR</li>
            </ul>
          </Reveal>
          <div className="hero-visual">
            <span className="hero-window-pill" aria-hidden="true"><i /> Billet 100 % mobile</span>
            <div className="hero-window" role="img" aria-label="Un voyageur montre son billet TRANSTU sur son téléphone devant un bus jaune" />
            <div className="hero-aside" aria-label="Prochain départ">
              <div className="hero-aside-top"><span>Prochain départ</span>{next && next.price > 0 ? <span className="hero-aside-price">{formatPrice(next.price)}</span> : <BusFront size={17} />}</div>
              {next ? (
                <>
                  <div className="hero-aside-route"><span>{next.departure}</span><span className="hero-aside-dots" /><span>{next.destination}</span></div>
                  <div className="hero-aside-bottom"><span><Clock3 size={14} /> {formatDateTime(next.departAt)}</span><Link href={`/trips/${next.id}`} aria-label={`Voir le trajet ${next.departure} vers ${next.destination}`}><ArrowUpRight size={17} /></Link></div>
                </>
              ) : <p className="hero-aside-empty">Les prochains départs seront affichés ici dès leur publication.</p>}
            </div>
          </div>
        </div>
      </section>

      <section className="shell home-search" id="recherche" aria-label="Rechercher un trajet">
        <div className="home-search-heading"><span className="eyebrow">Votre voyage commence ici</span><span className="home-search-hint">01 <span className="hint-divider" /> 03</span></div>
        <SearchForm />
      </section>

      <section className="shell home-stats-section" aria-label="Disponibilité des trajets">
        <div className="home-stats">
          {[
            { icon: Route, tone: "green", value: open.length, label: "Départs à venir", sub: "encore réservables" },
            { icon: BusFront, tone: "yellow", value: withVehicle, label: "Bus affectés", sub: "aux prochains départs" },
            { icon: Armchair, tone: "blue", value: availableSeats, label: "Places disponibles", sub: "à réserver maintenant" },
          ].map((item) => (
            <div className="home-stat" data-tone={item.tone} key={item.label}>
              <span className="home-stat-icon" aria-hidden="true"><item.icon size={21} strokeWidth={1.9} /></span>
              <div>
                <div className="home-stat-value mono">{item.value}</div>
                <div className="home-stat-label">{item.label}</div>
                <div className="home-stat-sub">{item.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="shell home-departures" id="trajets">
        <div className="section-heading-row">
          <div>
            <div className="eyebrow">Sur le réseau TRANSTU</div>
            <h2 className="section-title">Les prochains départs<span className="heading-period">.</span></h2>
            <p className="muted" style={{ margin: "9px 0 0", fontSize: "0.9rem" }}>Des horaires et des places mis à jour depuis les réservations confirmées.</p>
          </div>
          <Link href="/trips" className="btn btn-outline">Explorer tous les trajets <ArrowUpRight size={16} /></Link>
        </div>
        {upcoming.length ? (
          <Reveal stagger={0.04} className="home-trip-list">
            {upcoming.map((trip) => <TripCard key={trip.id} trip={trip} />)}
          </Reveal>
        ) : (
          <div className="empty-state">
            <Search size={26} style={{ color: "var(--teal)", marginBottom: 10 }} />
            <h3 className="section-title" style={{ fontSize: "1.15rem" }}>Aucun trajet publié pour le moment</h3>
            <p className="muted">Les prochains départs apparaîtront ici dès leur planification.</p>
          </div>
        )}
      </section>

      <section className="shell home-steps" aria-labelledby="steps-title">
        <div className="home-steps-intro">
          <div className="eyebrow">Le voyage, simplifié</div>
          <h2 className="section-title" id="steps-title">Trois étapes.<br />Une place à vous<span className="heading-period">.</span></h2>
          <p className="muted">De la recherche au billet QR, vous gardez toujours le contrôle sur votre réservation.</p>
          <Link href="/trips" className="text-link">Découvrir les trajets <ArrowRight size={16} /></Link>
        </div>
        <div className="home-steps-list">
          {[
            { icon: Search, title: "Trouvez le bon départ", text: "Précisez votre point de départ, votre destination et votre date." },
            { icon: TicketCheck, title: "Choisissez votre place", text: "Visualisez les sièges disponibles et confirmez votre réservation." },
            { icon: CircleCheck, title: "Prenez la route", text: "Présentez votre billet QR directement lors du contrôle." },
          ].map((step, index) => (
            <div className="home-step" key={step.title}>
              <span className="home-step-number mono">0{index + 1}</span>
              <div className="home-step-icon"><step.icon size={19} strokeWidth={1.8} /></div>
              <div><h3>{step.title}</h3><p>{step.text}</p></div>
              <ArrowUpRight size={15} className="home-step-arrow" />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function ActivityChart({ data }: { data: { date: string; reservations: number; cancellations: number }[] }) {
  const items = data.slice(-14);
  if (!items.length) {
    return <div className="empty-state" style={{ padding: 28 }}><p className="muted" style={{ margin: 0 }}>Aucune activité de réservation sur la période.</p></div>;
  }
  const max = Math.max(...items.map((item) => item.reservations), 1);
  const width = 640;
  const height = 200;
  const step = width / items.length;
  const barWidth = Math.min(26, step * 0.3);
  return (
    <div>
      <div className="chart-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Graphique des réservations par date">
        <g className="chart-grid">
          {[0, 0.5, 1].map((ratio) => <line key={ratio} x1={0} x2={width} y1={20 + ratio * 140} y2={20 + ratio * 140} />)}
        </g>
        {items.map((item, index) => {
          const x = index * step + step / 2;
          const h = (item.reservations / max) * 140;
          const ch = (item.cancellations / max) * 140;
          return (
            <g key={item.date}>
              <rect className="chart-bar" x={x - barWidth - 2} y={160 - h} width={barWidth} height={Math.max(h, item.reservations ? 2 : 0)} rx={3} />
              <rect className="chart-bar cancel" x={x + 2} y={160 - ch} width={barWidth} height={Math.max(ch, item.cancellations ? 2 : 0)} rx={3} />
              <text className="chart-label" x={x} y={184} textAnchor="middle">{item.date.slice(8)}/{item.date.slice(5, 7)}</text>
            </g>
          );
        })}
      </svg>
      </div>
      <div className="legend-row">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i style={{ width: 9, height: 9, borderRadius: 2, background: "var(--teal)" }} /> Réservations</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i style={{ width: 9, height: 9, borderRadius: 2, background: "#e4b7b1" }} /> Annulations</span>
      </div>
    </div>
  );
}

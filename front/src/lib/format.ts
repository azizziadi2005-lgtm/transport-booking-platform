const priceFormatter = new Intl.NumberFormat("fr-TN", {
  style: "currency",
  currency: "TND",
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

/** Formats an amount in Tunisian dinars, e.g. 12.5 → "12,500 DT". */
export function formatPrice(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return priceFormatter.format(value);
}

/** Time of the current request. Server components render once per request, so this is stable for the page. */
export function requestTime() {
  return Date.now();
}

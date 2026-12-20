/** Content of a driver login badge: TRANSTU-CHAUFFEUR:v1|<account id>|<signature>. Checked by the server. */
export const DRIVER_BADGE_PREFIX = "TRANSTU-CHAUFFEUR:v1|";

export function isDriverBadge(text: string) {
  return text.trim().startsWith(DRIVER_BADGE_PREFIX);
}

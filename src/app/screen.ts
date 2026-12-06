// What counts as a phone: narrow (portrait) or short (landscape). The same query as the phone
// rules in styles.css, so the layout and the code agree.
export const PHONE_QUERY = "(max-width: 760px), (max-height: 500px)";

export function isPhone(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.(PHONE_QUERY).matches;
}

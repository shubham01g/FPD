/* The address to put in links that other people open: invites, partner and
   affiliate links, legacy-claim links, email previews.

   On our own hosts (finalpassdown.com, its subdomains, and the fpd*.vercel.app
   deployment addresses) this is always https://finalpassdown.com, so a link
   copied on a preview or on the old vercel.app address still points at the
   real site. Anywhere else (localhost while developing) it is the current
   origin, so links keep working on the machine that made them.

   Auth redirects (password reset for the signed-in user, sign-up
   confirmation) should keep using window.location.origin: they must come back
   to the site the session lives on. */

export const PUBLIC_SITE = "https://finalpassdown.com";

export function isOwnHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "finalpassdown.com" ||
    h.endsWith(".finalpassdown.com") ||
    (h.startsWith("fpd") && h.endsWith(".vercel.app"))
  );
}

export function publicOrigin(): string {
  if (typeof window === "undefined") return PUBLIC_SITE;
  return isOwnHost(window.location.hostname) ? PUBLIC_SITE : window.location.origin;
}

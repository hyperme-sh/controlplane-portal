/** Product aliases on the public Hypermesh portal; platform console URLs stay unchanged elsewhere. */
export function hypermeshPortalDestination(hostname: string, pathname: string, search = ""): string | null {
  if (!["portal.hyperme.sh", "portal.test.hyperme.sh"].includes(hostname.toLowerCase())) return null;
  // Existing platform Checkout returns must finish their original billing flow.
  if (pathname.replace(/\/$/, "") === "/dashboard/payments" && new URLSearchParams(search).has("checkout")) return null;
  const aliases: Record<string, string> = {
    "/dashboard": "/dashboard/hypermesh",
    "/dashboard/register": "/dashboard/hypermesh/account",
    "/dashboard/settings": "/dashboard/hypermesh/account",
    "/dashboard/marketplace": "/dashboard/hypermesh/renter/catalog",
    "/dashboard/payments": "/dashboard/hypermesh/renter/receipts",
  };
  return aliases[pathname.replace(/\/$/, "")] ?? null;
}

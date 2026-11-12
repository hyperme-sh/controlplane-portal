export const metadata = { title: "Host connection approval" };

import { notFound } from "next/navigation";
import { HostSetupConnect } from "./host-setup-connect";

export default async function Page({ params }: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await params;
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(requestId)) notFound();
  // Use the portal's trusted issuer, never a redirect target supplied in a URL.
  const issuer = new URL(process.env.AUTH_KEYCLOAK_ISSUER ?? "http://localhost:8081/realms/controlplane");
  const local = ["localhost", "127.0.0.1"].includes(issuer.hostname);
  if ((issuer.protocol !== "https:" && !(local && issuer.protocol === "http:")) ||
      issuer.username || issuer.password || issuer.search || issuer.hash) {
    throw new Error("Host setup requires a trusted issuer URL");
  }
  return <HostSetupConnect key={requestId} requestId={requestId} verificationUrl={`${issuer.href.replace(/\/$/, "")}/device`} />;
}

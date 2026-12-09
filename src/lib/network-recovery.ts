import { lengthPrefixed } from "sociacl-ids";
import { getAclServiceBaseUrl, getUserServiceBaseUrl } from "./service-urls";
import { serviceFetch } from "./service-connectivity";

export type NetworkNotice = {
  principal: string;
  founderKey: string;
  headId: string;
  headSeq: number;
  genesis: unknown;
  entries: unknown[];
  recovery: {status: "frozen"} | {
    status: "pending" | "cancelled" | "effective";
    pendingId: string;
    recordedAt: number;
    endsAt: number;
  } | null;
};

function endpoint(principal: string, operation: "recovery" | "records") {
  return getAclServiceBaseUrl() + "/api/v1/acl/networks/" + encodeURIComponent(principal) + "/" + operation;
}

export async function readNetworkNotice(principal: string, signal?: AbortSignal): Promise<NetworkNotice | null> {
  const response = await serviceFetch("acl", endpoint(principal, "recovery"), {
    credentials: "omit", cache: "no-store", redirect: "error", signal,
  });
  if (response.status === 404) return null;
  if (!response.ok) throw Error("Network recovery history is unavailable.");
  const notice: NetworkNotice = await response.json();
  if (notice.principal !== principal || !Array.isArray(notice.entries) || !notice.genesis ||
      !Number.isSafeInteger(notice.headSeq) || !/^[0-9a-f]{64}$/.test(notice.headId)) {
    throw Error("Invalid network recovery history.");
  }
  return notice;
}

// WebCrypto emits fixed-width ECDSA r||s. SociACL requires the low-S representation.
function compactSignature(raw: ArrayBuffer) {
  const sig = new Uint8Array(raw);
  if (sig.length !== 96) throw Error("Invalid cancel signature.");
  const order = BigInt("0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973");
  const s = BigInt("0x" + Array.from(sig.subarray(48), b => b.toString(16).padStart(2, "0")).join(""));
  if (s > order / BigInt(2)) {
    const low = (order - s).toString(16).padStart(96, "0");
    for (let i = 0; i < 48; i++) sig[48 + i] = Number.parseInt(low.slice(i * 2, i * 2 + 2), 16);
  }
  return btoa(String.fromCharCode(...sig)).replaceAll("+", "-").replaceAll("/", "_").replaceAll('=', '');
}

export async function signedCancel(notice: NetworkNotice, subject: string) {
  if (notice.recovery?.status !== "pending" || !subject) throw Error("No pending recovery to cancel.");
  const pair = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-384"}, false, ["sign", "verify"]);
  const pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const row = {v: 1, kind: "network-cancel", principal: notice.principal, alg: "ES384", seq: notice.headSeq + 1,
    prevId: notice.headId, pendingId: notice.recovery.pendingId, signer: pub.x + "." + pub.y, subject};
  const encoded = lengthPrefixed(["sociacl-network-chain-v1", row.kind, row.principal, row.alg, String(row.seq),
    row.prevId, row.pendingId, row.signer, row.subject]);
  if (!encoded.ok) throw Error("Could not encode the cancellation.");
  const sig = await crypto.subtle.sign({name: "ECDSA", hash: "SHA-384"}, pair.privateKey, new Uint8Array(encoded.value));
  return {...row, sig: compactSignature(sig)};
}

export async function cancelRecovery(notice: NetworkNotice, subject: string, token: string) {
  const record = await signedCancel(notice, subject);
  const response = await serviceFetch("acl", endpoint(notice.principal, "records"), {
    method: "POST", credentials: "omit", redirect: "error", headers: {
      Authorization: "Bearer " + token, "Content-Type": "application/json",
    }, body: JSON.stringify({record}),
  });
  if (!response.ok) throw Error(response.status === 403 ? "Current network-admin access is required." :
    "The cancellation was refused. Refresh the recovery history before retrying.");
}

export async function currentRecoveryAdmin(principal: string, subject: string, token: string, signal: AbortSignal) {
  const response = await serviceFetch("user", getUserServiceBaseUrl() + "/api/v1/authority/check", {
    method: "POST", cache: "no-store", credentials: "omit", redirect: "error", signal,
    headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
    body: JSON.stringify({version: 1, request_id: crypto.randomUUID(), action: "network.admin", network: principal}),
  });
  if (!response.ok) return false;
  const decision = await response.json();
  return decision.allowed === true && decision.network === principal && decision.subject === subject;
}

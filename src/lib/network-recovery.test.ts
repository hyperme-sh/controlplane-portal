// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createPublicKey, verify } from "node:crypto";
import { lengthPrefixed } from "sociacl-ids";
import { currentRecoveryAdmin, signedCancel } from "./network-recovery";

it("signs the cancel with its authenticated subject and exact pending journal head", async () => {
  const notice = {principal:"example.network",founderKey:"",headSeq:2,headId:"1".repeat(64),genesis:{},entries:[],
    recovery:{status:"pending" as const,pendingId:"2".repeat(64),recordedAt:1,endsAt:259201}};
  const record = await signedCancel(notice, "current-admin");
  expect(record.alg).toBe("ES384");
  expect(Buffer.from(record.sig,"base64url")).toHaveLength(96);
  const [x,y] = record.signer.split(".");
  const bytes = lengthPrefixed(["sociacl-network-chain-v1","network-cancel",notice.principal,"ES384","3",notice.headId,
    notice.recovery.pendingId,record.signer,"current-admin"]);
  if (!bytes.ok) throw Error("invalid test input");
  expect(verify("sha384", bytes.value, {key:createPublicKey({key:{kty:"EC",crv:"P-384",x,y},format:"jwk"}),
    dsaEncoding:"ieee-p1363"}, Buffer.from(record.sig,"base64url"))).toBe(true);
});

it("checks the notice network through User's current network.admin contract", async () => {
  const {serviceFetch} = await import("./service-connectivity");
  const read = vi.mocked(serviceFetch);
  read.mockResolvedValueOnce(Response.json({allowed: true, network: "other.network", subject: "admin"}));
  expect(await currentRecoveryAdmin("other.network", "admin", "session", new AbortController().signal)).toBe(true);
  const init = read.mock.calls[0][2];
  expect(JSON.parse(String(init?.body))).toEqual({
    version: 1, request_id: expect.any(String), action: "network.admin", network: "other.network",
  });
});

vi.mock("./service-urls", () => ({getUserServiceBaseUrl: () => "https://user.example", getAclServiceBaseUrl: () => "https://acl.example"}));
vi.mock("./service-connectivity", () => ({serviceFetch: vi.fn()}));

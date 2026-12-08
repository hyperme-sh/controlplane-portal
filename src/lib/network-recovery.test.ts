// @vitest-environment node
import { expect, it } from "vitest";
import { createPublicKey, verify } from "node:crypto";
import { lengthPrefixed } from "sociacl-ids";
import { signedCancel } from "./network-recovery";

it("signs the cancel with its authenticated subject and exact pending journal head", async () => {
  const notice = {principal:"example.network",founderKey:"",headSeq:2,headId:"1".repeat(64),genesis:{},entries:[],
    recovery:{status:"pending" as const,pendingId:"2".repeat(64),recordedAt:1,endsAt:259201}};
  const record = await signedCancel(notice, "current-admin");
  const [x,y] = record.signer.split(".");
  const bytes = lengthPrefixed(["sociacl-network-chain-v1","network-cancel",notice.principal,"3",notice.headId,
    notice.recovery.pendingId,record.signer,"current-admin"]);
  if (!bytes.ok) throw Error("invalid test input");
  expect(verify("sha256", bytes.value, {key:createPublicKey({key:{kty:"EC",crv:"P-256",x,y},format:"jwk"}),
    dsaEncoding:"ieee-p1363"}, Buffer.from(record.sig,"base64url"))).toBe(true);
});

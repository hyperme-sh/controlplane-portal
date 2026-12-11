import { createHash } from 'node:crypto';

const base = 'https://raw.githubusercontent.com/FyberLabs/SociACL/ids-v0.12.0/vectors/';
const vectors = [
  ['encrypted-discovery/browser-keyring.json', 'af15c25fc08186236e6108c4569bab2baf46da07dd93f9704308c5be393100ef'],
  ['encrypted-discovery/account-keyring.json', 'a598da46f8fbb6edc626c61121b83451d70bb64e6428794e36191d87b0052df6'],
  ['ids/records.json', '0f62393adfaa76ffe36353903dd75d3ab6e3840fe09628dcd90d62c79bcbda4e'],
];

async function fetchVector(source, expected) {
  const response = await fetch(base + source, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok || !response.body) throw Error('Public synthetic vectors unavailable');

  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > 4 * 1024 * 1024) throw Error('Oversized fixture');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, length);
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('Fixture digest mismatch');
  return JSON.parse(bytes.toString('utf8'));
}

export async function loadPairingVectors() {
  if (process.env.GITHUB_ACTIONS !== 'true') throw Error('CI only');
  const [browserKeyring, accountKeyring, records] = await Promise.all(
    vectors.map(([source, expected]) => fetchVector(source, expected)),
  );
  return { browserKeyring, accountKeyring, records };
}

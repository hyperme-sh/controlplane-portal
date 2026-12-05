import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

if (process.env.GITHUB_ACTIONS !== 'true') throw Error('CI only');

const base = 'https://raw.githubusercontent.com/FyberLabs/SociACL/16ee447e4ca21b98d1c2042eb33133b3a3785b03/vectors/';
const target = new URL('../src/lib/.pairing-test-vectors/', import.meta.url);
const vectors = [
  ['browser-keyring', 'encrypted-discovery/browser-keyring.json', '85fbb689c2e65519d30f7c3f7ac2ba23de38563f71dec99dce98b7d341cec117'],
  ['account-keyring', 'encrypted-discovery/account-keyring.json', '4b28eb12cf94765868700d0636c413d41ff3649e5df5552608b93d79ba5e0396'],
  ['records', 'ids/records.json', '59587a62aaec7e80d77f4cfcb79129ce9def841ad7f5bb87c8befc38e81b714e'],
];

await mkdir(target, { recursive: true });
for (const [name, source, expected] of vectors) {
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
  await writeFile(new URL(name + '.json', target), bytes, { mode: 0o600 });
}

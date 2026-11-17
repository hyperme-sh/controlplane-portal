import assert from 'node:assert/strict';
import test from 'node:test';
import { crashOrigin, openCrashPage } from './browser-crash-context.mjs';
test('only accepts a credential-free HTTPS fixture origin', () => {
  assert.equal(crashOrigin('https://127.0.0.1:443'), 'https://127.0.0.1');
  for (const origin of ['http://host', 'https://user:secret@host', 'https://host/path', 'https://host/?q=x', 'https://host/#fragment']) assert.throws(() => crashOrigin(origin));
});
test('uses certificate validation and closes the context on TLS refusal', async () => {
  let closed = false, waited = false;
  const context = { addCookies: async () => {}, close: async () => { closed = true; }, newPage: async () => ({ setDefaultTimeout: () => {}, goto: async () => { throw Error('TLS refused'); }, getByRole: () => ({ waitFor: async () => { waited = true; } }) }) };
  const browser = { newContext: async options => { assert.deepEqual(options, { ignoreHTTPSErrors: false }); return context; } };
  await assert.rejects(openCrashPage(browser, 'https://fixture.test', {}), /TLS refused/);
  assert.equal(closed, true); assert.equal(waited, false);
});

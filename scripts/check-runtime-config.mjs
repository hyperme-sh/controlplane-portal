// Qualify one standalone build under two runtime configurations, including hydration.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, readFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { once } from 'node:events';
import { chromium } from '@playwright/test';
import { encode } from 'next-auth/jwt';

const standalone = path.resolve(process.argv[2] || '.next/standalone');
if (!process.argv[2]) {
  await cp('public', path.join(standalone, 'public'), { recursive: true });
  await cp('.next/static', path.join(standalone, '.next/static'), { recursive: true });
}
const buildIdPath = path.join(standalone, '.next/BUILD_ID');
const buildId = await readFile(buildIdPath, 'utf8');
const secret = 'runtime-qualification-only-never-a-deployment-secret';
const browser = await chromium.launch();
try {
  for (const channel of ['test', 'prod']) {
    const socket = net.createServer();
    socket.listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    await new Promise((resolve) => socket.close(resolve));
    const origin = `http://127.0.0.1:${port}`;
    const edge = `https://api.${channel}.invalid`;
    const chat = `https://chat.${channel}.invalid`;
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('NEXT_PUBLIC_')));
    const child = spawn(process.execPath, [path.join(standalone, 'server.js')], {
      env: { ...env, HOSTNAME: '127.0.0.1', PORT: String(port), AUTH_SECRET: secret,
        AUTH_TRUST_HOST: 'true', NEXT_PUBLIC_CPEDGE_URL: edge,
        NEXT_PUBLIC_HYPERMESH_CHAT_URL: chat,
        NEXT_PUBLIC_AUTH_SCOPES_REQUIRED: channel === 'test' ? 'true' : 'false',
        NEXT_PUBLIC_KEYCLOAK_ISSUER: `https://auth.${channel}.invalid/realms/controlplane`,
        NEXT_PUBLIC_UNAPPROVED_SECRET: 'must-not-reach-browser' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    const stopped = once(child, 'exit');
    try {
      let ready = false;
      for (let attempt = 0; attempt < 120; attempt++) {
        if (child.exitCode !== null) throw new Error(output);
        try { ready = (await fetch(`${origin}/api/health`)).ok; } catch {}
        if (ready) break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      assert(ready, `Standalone server did not start: ${output}`);
      const context = await browser.newContext();
      try {
        const cookie = 'authjs.session-token';
        const token = await encode({ secret, salt: cookie, token: { sub: 'synthetic-runtime-check', name: 'Runtime check' } });
        await context.addCookies([{ name: cookie, value: token, url: origin, httpOnly: true }]);
        const tenant = '00000000-0000-0000-0000-000000000001';
        const organization = '00000000-0000-0000-0000-000000000011';
        if (channel === 'test') await context.addInitScript(id => localStorage.setItem('spanopticon.current_tenant_id', id), tenant);
        // Keep qualification isolated: no real API or identity-provider calls.
        await context.route('**/*', async (route) => {
          const url = new URL(route.request().url());
          if (channel === 'test' && url.origin === edge) {
            if (url.pathname === '/api/v1/authority/contexts') return route.fulfill({ json: { tenants: [{ id: tenant, name: 'Local qualification', network_id: 'local-network', network_admin: false }] } });
            if (url.pathname === '/api/v1/organizations') return route.fulfill({ json: { items: [{ id: organization, tenant_id: tenant, legal_name: 'Local qualification org' }], total: 1 } });
            if (url.pathname === '/auth/scoped-session') {
              assert.deepEqual(route.request().postDataJSON(), { tenant_id: tenant, organization_id: organization });
              return route.fulfill({ json: { access_token: 'synthetic-scoped-session', expires_in: 300 } });
            }
            assert.notEqual(url.pathname, '/auth/switch-tenant', 'Configured scope mode cannot use legacy switching');
          }
          if (url.origin !== origin) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
          if (url.pathname === '/api/auth/session') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { name: 'Runtime check' }, expires: '2099-01-01', accessToken: 'synthetic', accountSubject: 'synthetic-runtime-check' }) });
          return route.continue();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('console', (message) => {
          if (message.type() === 'error' && /hydration|hydrating|Minified React error/i.test(message.text())) errors.push(message.text());
        });
        page.on('pageerror', (error) => errors.push(error.message));
        const hydratedSession = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/auth/session');
        const response = await page.goto(`${origin}/dashboard/hypermesh/renter/access`);
        assert.equal(response.status(), 200);
        await hydratedSession;
        const html = await response.text();
        assert(!html.includes(secret));
        assert(!html.includes('must-not-reach-browser'));
        const config = JSON.parse(await page.locator('#portal-public-config').textContent());
        assert.equal(config.NEXT_PUBLIC_CPEDGE_URL, edge);
        assert.equal(config.NEXT_PUBLIC_AUTH_SCOPES_REQUIRED, channel === 'test' ? 'true' : 'false');
        if (channel === 'test') {
          try { await page.getByRole('option', { name: 'Local qualification org' }).waitFor({ state: 'attached', timeout: 10000 }); } catch (error) { console.error('Scoped qualification UI:', await page.locator('body').innerText()); console.error('Browser errors:', errors); throw error; }
          const exchange = page.waitForRequest(request => new URL(request.url()).pathname === '/auth/scoped-session');
          await page.getByRole('combobox', { name: 'Current scope' }).selectOption(organization);
          await exchange;
        }
        assert.equal(config.NEXT_PUBLIC_HYPERMESH_CHAT_URL, chat);
        assert(!('NEXT_PUBLIC_UNAPPROVED_SECRET' in config));
        // Actual client component consumes the runtime URL after hydration.
        await page.getByRole('heading', { name: 'Call your lease' }).waitFor();
        await page.locator(`a[href="${chat}"]`).waitFor();
        assert((await page.locator('body').innerText()).includes(`${chat}/v1/chat/completions`));
        assert.deepEqual(errors, [], 'Browser hydration must succeed');
        assert.equal(await readFile(buildIdPath, 'utf8'), buildId);
        console.log(`${channel}: unchanged build ${buildId.trim()}, runtime URLs rendered, secrets excluded`);
      } finally { await context.close(); }
    } finally {
      if (child.exitCode === null) child.kill('SIGTERM');
      await stopped;
    }
  }
} finally { await browser.close(); }

// Qualify one standalone build under two runtime configurations, including hydration.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, readFile, mkdtemp, writeFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { once } from 'node:events';
import { chromium } from '@playwright/test';
import { encode } from 'next-auth/jwt';

const standalone = path.resolve(process.argv[2] || '.next/standalone');
const image = process.env.PORTAL_QUALIFICATION_IMAGE;
if (image) assert.match(image, /^sha256:[a-f0-9]{64}$/, "Use an immutable local image ID");
if (!image && !process.argv[2]) {
  await cp('public', path.join(standalone, 'public'), { recursive: true });
  await cp('.next/static', path.join(standalone, '.next/static'), { recursive: true });
}
const buildIdPath = path.join(standalone, '.next/BUILD_ID');
const readBuildId = () => image
  ? execFileSync('docker', ['run', '--rm', image, 'cat', '/app/.next/BUILD_ID'], { encoding: 'utf8' })
  : readFile(buildIdPath, 'utf8');
const buildId = await readBuildId();
const secret = 'runtime-qualification-only-never-a-deployment-secret';
const secretDir = await mkdtemp(path.join(tmpdir(), 'portal-runtime-secrets-'));
await chmod(secretDir, 0o755);
await writeFile(path.join(secretDir, 'portal_auth'), secret, { mode: 0o444 });
const browser = await chromium.launch();
try {
  for (const channel of ['test', 'prod', 'missing-router', 'closure']) {
    const socket = net.createServer();
    socket.listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    await new Promise((resolve) => socket.close(resolve));
    const origin = `http://127.0.0.1:${port}`;
    const edge = `https://api.${channel}.invalid`;
    const chat = `https://chat.${channel}.invalid`;
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('NEXT_PUBLIC_')));
    const tenant = '00000000-0000-0000-0000-000000000001';
    const container = `portal-runtime-check-${randomUUID()}`;
    const runtime = { HOSTNAME: image ? '0.0.0.0' : '127.0.0.1', PORT: image ? '8080' : String(port), PORTAL_SECRETS_DIR: image ? '/run/secrets' : secretDir,
        AUTH_URL: origin, AUTH_KEYCLOAK_ID: 'isolated-portal',
        AUTH_KEYCLOAK_ISSUER: `https://auth.${channel}.invalid/realms/controlplane`,
        AUTH_TRUST_HOST: 'true', NEXT_PUBLIC_CPEDGE_URL: edge,
        NEXT_PUBLIC_HYPERMESH_CHAT_URL: chat,
        ...(channel === 'missing-router' ? {} : { NEXT_PUBLIC_HYPERMESH_GATEWAY_URL: chat }),
        NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED: channel === 'closure' ? 'true' : 'false',
        NEXT_PUBLIC_AUTH_SCOPES_REQUIRED: channel === 'test' ? 'true' : 'false',
        ...(channel === 'test' ? { NEXT_PUBLIC_LOGIN_TENANT_ID: tenant } : {}),
        NEXT_PUBLIC_KEYCLOAK_ISSUER: `https://auth.${channel}.invalid/realms/controlplane`,
        NEXT_PUBLIC_UNAPPROVED_SECRET: 'must-not-reach-browser' };
    const child = spawn(image ? 'docker' : process.execPath, image
      ? ['run', '--rm', '--name', container, '-p', `127.0.0.1:${port}:8080`,
        '--mount', `type=bind,src=${secretDir},dst=/run/secrets,readonly`,
        ...Object.entries(runtime).flatMap(([key, value]) => ['-e', `${key}=${value}`]), image]
      : [path.join(standalone, 'server.js')], {
      env: image ? process.env : { ...env, ...runtime },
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
      const license = await fetch(`${origin}/third-party/shadcn/LICENSE.txt`);
      assert.equal(license.status, 200, 'Distributed CSS must retain its license notice');
      assert((await license.text()).includes('Copyright (c) 2023 shadcn'));
      const context = await browser.newContext();
      try {
        const cookie = 'authjs.session-token';
        const token = await encode({ secret, salt: cookie, token: { sub: 'synthetic-runtime-check', name: 'Runtime check' } });
        await context.addCookies([{ name: cookie, value: token, url: origin, httpOnly: true }]);

        const organization = '00000000-0000-0000-0000-000000000011';
        const profile = '00000000-0000-0000-0000-000000000022';
        let profileReads = 0;
        let legacyRequests = 0;
        await context.addInitScript(id => localStorage.setItem('spanopticon.current_tenant_id', id), tenant);
        // Keep qualification isolated: no real API or identity-provider calls.
        await context.route('**/*', async (route) => {
          const url = new URL(route.request().url());
          if (url.origin === edge) {
            if (url.pathname === '/api/v1/me/profile') {
              assert.equal(channel, 'test');
              assert.equal(route.request().headers().authorization, 'Bearer synthetic-scoped-session');
              assert.equal(route.request().headers()['x-tenant-id'], tenant);
              profileReads++;
              return route.fulfill({ json: { id: profile, tenant_id: tenant, email: 'isolated@example.invalid', first_name: 'Isolated', last_name: 'Profile', gender: 'unspecified', is_active: true } });
            }
            if (['/api/v1/account/me', '/api/v1/app_configuration/', '/api/v1/acl/policies'].includes(url.pathname)) legacyRequests++;
            if (url.pathname === '/api/v1/me/account-closure') {
              assert.equal(channel, 'closure');
              assert.equal(route.request().headers().authorization, 'Bearer synthetic');
              assert.equal(route.request().headers()['x-tenant-id'], undefined);
              assert.deepEqual(route.request().postDataJSON(), { confirmation: 'CLOSE MY ACCOUNT' });
              return route.fulfill({ status: 202, json: { subject: 'synthetic-runtime-check', state: 'closing', requested_at: '2026-11-09T00:00:00Z', source: 'self_service', closed_at: null, profile_deleted_at: null, financial_deleted_at: null, financial_hold: false } });
            }

            if (url.pathname === '/api/v1/hypermesh/leases') return route.fulfill({ json: [{ id: 'isolated-rental', status: 'active', catalog_id: 'isolated-model' }] });
            if (url.pathname === '/api/v1/me/portal-controls') return route.fulfill({ json: { org_admin: false, groups: [], can_invite_members: false, can_assign_group: false, can_mint_keys: false, can_checkout: false, can_see_host_status: false, can_see_leases: true, can_use_ir_door: false, can_export_ir_receipts: true } });
            if (channel !== 'test' && url.pathname === '/auth/switch-tenant') return route.fulfill({ json: { access_token: 'synthetic-tenant-session', expires_in: 300 } });
            if (url.pathname === '/api/v1/authority/contexts') return route.fulfill({ json: { tenants: [{ id: tenant, name: 'Local qualification', network_id: 'local-network', network_admin: false }] } });
            if (url.pathname === '/api/v1/authority/organizations') {
              assert.equal(channel, 'test');
              assert.equal(route.request().method(), 'GET');
              assert.equal(route.request().headers().authorization, 'Bearer synthetic');
              assert.equal(route.request().headers()['x-tenant-id'], undefined);
              assert.deepEqual(Object.fromEntries(url.searchParams), { tenant_id: tenant, limit: '500', offset: '0' });
              return route.fulfill({ json: { items: [{ id: organization, tenant_id: tenant, legal_name: 'Local qualification org' }], total: 1, limit: 500, offset: 0 } });
            }
            if (url.pathname === '/auth/scoped-session') {
              assert.deepEqual(route.request().postDataJSON(), { tenant_id: tenant, organization_id: organization });
              return route.fulfill({ json: { access_token: 'synthetic-scoped-session', expires_in: 300 } });
            }
            assert.notEqual(url.pathname, '/auth/switch-tenant', 'Configured scope mode cannot use legacy switching');
          }
          if (url.pathname === '/v1/ir/receipts') {
            assert.notEqual(channel, 'missing-router', 'Missing router must not issue a receipt request');
            assert.equal(url.origin, chat, 'Receipts must use the configured public owner');
            return route.fulfill({ json: { receipts: [{ receipt_id: 'isolated-receipt', who: 'Isolated exporter', class: 'local-check', decision: 'allow', time: '2026-11-09T00:00:00Z' }] } });
          }
          if (url.origin !== origin) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
          if (channel === 'closure' && url.pathname === '/signout/keycloak') return route.fulfill({ contentType: 'text/html', body: '<h1>Isolated signed out</h1>' });
          if (url.pathname === '/api/auth/session') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { name: 'Runtime check' }, expires: '2099-01-01', accessToken: 'synthetic', accountSubject: 'synthetic-runtime-check' }) });
          return route.continue();
        });
        const page = await context.newPage();
        const errors = [];
        const failedAssets = [];
        page.on('requestfailed', (request) => {
          const url = new URL(request.url());
          if (url.origin === origin && url.pathname.startsWith('/_next/')) {
            failedAssets.push(`${url.pathname}: ${request.failure()?.errorText}`);
          }
        });
        page.on('response', (response) => {
          const url = new URL(response.url());
          if (url.origin === origin && url.pathname.startsWith('/_next/') && response.status() >= 400) {
            failedAssets.push(`${url.pathname}: HTTP ${response.status()}`);
          }
        });
        page.on('console', (message) => {
          if (message.type() === 'error' && /hydration|hydrating|Minified React error/i.test(message.text())) errors.push(message.text());
        });
        page.on('pageerror', (error) => errors.push(error.stack || error.message));
        function defaultScopeExchange() {
          return page.waitForRequest(request => new URL(request.url()).pathname === '/auth/scoped-session');
        }
        const initialScope = channel === 'test' ? defaultScopeExchange() : null;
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
        if (initialScope) {
          await initialScope;
          assert.equal(await page.getByRole('combobox', { name: 'Current scope' }).inputValue(), organization);
        }
        assert.equal(config.NEXT_PUBLIC_HYPERMESH_CHAT_URL, chat);
        assert(!('NEXT_PUBLIC_UNAPPROVED_SECRET' in config));
        // Actual client component consumes the runtime URL after hydration.
        await page.getByRole('heading', { name: 'Call your lease' }).waitFor();
        await page.locator(`a[href="${chat}"]`).waitFor();
        assert((await page.locator('body').innerText()).includes(`${chat}/v1/chat/completions`));
        if (channel === 'test') {
          const settingsScope = defaultScopeExchange();
          await page.goto(`${origin}/dashboard/settings`);
          await settingsScope;
          await page.getByText(profile, { exact: true }).waitFor();
          assert(profileReads > 0, 'Settings must use the persisted owner profile');
          await page.goto(`${origin}/dashboard/acl`);
          await page.getByRole('heading', { name: 'Feature unavailable' }).waitFor();
          assert.equal(legacyRequests, 0, 'Scoped pages must not send legacy owner requests');
        }
        const receiptsScope = channel === 'test' ? defaultScopeExchange() : null;
        await page.goto(`${origin}/dashboard/aiuditor/receipts`);
        if (receiptsScope) await receiptsScope;
        if (channel === 'missing-router') {
          await page.getByRole('alert').filter({ hasText: 'IR records could not be loaded' }).waitFor();
          assert.equal(await page.getByRole('button', { name: 'Export JSON' }).count(), 0);
        } else {
          await page.getByText('Isolated exporter', { exact: true }).waitFor();
          const downloadEvent = page.waitForEvent('download');
          await page.getByRole('button', { name: 'Export JSON' }).click();
          const download = await downloadEvent;
          const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
          assert.equal(exported[0].receipt_id, 'isolated-receipt');
        }
        assert.equal(config.NEXT_PUBLIC_ACCOUNT_CLOSURE_ENABLED, channel === 'closure' ? 'true' : 'false');
        if (channel === 'closure') {
          await page.goto(`${origin}/dashboard/hypermesh/account`);
          await page.getByLabel('Type CLOSE MY ACCOUNT to confirm').fill('CLOSE MY ACCOUNT');
          await page.getByRole('button', { name: 'Close my account', exact: true }).click();
          await page.getByRole('heading', { name: 'Isolated signed out' }).waitFor();
          assert(!(await context.cookies()).some(value => value.name === cookie && value.value), 'Accepted closure must clear the actual local Auth.js session cookie');
        }
        assert.deepEqual(errors, [], `Browser hydration must succeed in ${channel}. Failed assets: ${failedAssets.join(', ')}`);
        assert.equal(await readBuildId(), buildId);
        console.log(`${channel}: unchanged build ${buildId.trim()}, runtime URLs rendered, secrets excluded`);
      } finally { await context.close(); }
    } finally {
      if (image) {
        try { execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' }); } catch {}
      }
      if (child.exitCode === null) child.kill('SIGTERM');
      await stopped;
    }
  }
} finally { await browser.close(); await rm(secretDir, { recursive: true }); }

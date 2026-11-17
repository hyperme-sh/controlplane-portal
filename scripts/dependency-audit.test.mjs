import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mayProceed } from './dependency-audit.mjs';
const until = '2026-11-24T00:00:00Z', now = Date.parse('2026-11-17T18:00:00Z');
const advisory = { name: 'picomatch', source: 1247710, url: 'https://github.com/advisories/GHSA-fc5q-39xc-vjpf', range: '<=4.0.7', severity: 'high' };
function fixture() {
  return { report: { auditReportVersion: 2, vulnerabilities: {
    picomatch: { name: 'picomatch', severity: 'high', nodes: ['node_modules/picomatch'], via: [advisory] },
    tool: { name: 'tool', severity: 'high', nodes: ['node_modules/tool'], via: ['picomatch'] },
  } }, lock: { packages: { 'node_modules/picomatch': { dev: true }, 'node_modules/tool': { dev: true } } } };
}
test('permits only exact dev advisory and propagated nodes within authorized interval', () => {
  const { report, lock } = fixture();
  assert(mayProceed(report, lock, until, now));
  assert(!mayProceed(report, lock, undefined, now));
  assert(!mayProceed(report, lock, until, Date.parse(until)));
  assert(!mayProceed(report, lock, '2027-01-01', now));
});
test('production or missing lock nodes refuse even on propagated dependencies', () => {
  for (const node of ['node_modules/picomatch', 'node_modules/tool']) for (const value of [false, undefined]) {
    const { report, lock } = fixture(); lock.packages[node].dev = value;
    assert(!mayProceed(report, lock, until, now));
  }
});
test('other advisories and critical severities remain failures', () => {
  for (const change of [{ source: 1 }, { range: '*' }, { severity: 'critical' }, { url: 'https://example.test' }, { name: 'other' }]) {
    const { report, lock } = fixture(); report.vulnerabilities.picomatch.via = [{ ...advisory, ...change }];
    assert(!mayProceed(report, lock, until, now));
  }
  const { report, lock } = fixture(); report.vulnerabilities.tool.severity = 'critical'; assert(!mayProceed(report, lock, until, now));
});
test('mixed advisory paths, cycles and missing dependencies refuse', () => {
  for (const via of [['picomatch', 'missing'], ['tool'], ['picomatch', { ...advisory, name: 'other' }]]) {
    const { report, lock } = fixture(); report.vulnerabilities.tool.via = via;
    assert(!mayProceed(report, lock, until, now));
  }
});
test('errors and malformed reports cannot pass', () => {
  const { report, lock } = fixture();
  for (const changed of [{}, { ...report, error: {} }, { ...report, vulnerabilities: [] }, { ...report, vulnerabilities: { tool: null } }]) assert(!mayProceed(changed, lock, until, now));
  for (const row of [{ name: 'wrong' }, { severity: 'unknown' }, { via: [] }, { nodes: [] }]) {
    const changed = structuredClone(report); Object.assign(changed.vulnerabilities.tool, row);
    assert(!mayProceed(changed, lock, until, now));
  }
});
test('clean audits do not need the exception', () => {
  assert(mayProceed({ auditReportVersion: 2, vulnerabilities: {} }, { packages: {} }, undefined, now));
});

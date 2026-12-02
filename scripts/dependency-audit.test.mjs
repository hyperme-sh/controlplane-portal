import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mayProceed } from './dependency-audit.mjs';

function fixture(severity) {
  const advisory = { name: 'tool', source: 1, url: 'https://example.test/advisory', range: '*', severity };
  return {
    auditReportVersion: 2,
    vulnerabilities: {
      tool: { name: 'tool', severity, nodes: ['node_modules/tool'], via: [advisory] },
      wrapper: { name: 'wrapper', severity, nodes: ['node_modules/wrapper'], via: ['tool'] },
    },
  };
}

test('rejects high and critical findings, including transitive findings', () => {
  for (const severity of ['high', 'critical']) {
    const report = fixture(severity);
    assert.equal(mayProceed(report), false);
    delete report.vulnerabilities.wrapper;
    assert.equal(mayProceed(report), false);
  }
});

test('rejects errors and malformed reports', () => {
  const report = fixture('moderate');
  for (const malformed of [{}, { ...report, error: {} }, { ...report, vulnerabilities: [] }, { ...report, vulnerabilities: { tool: null } }]) {
    assert.equal(mayProceed(malformed), false);
  }
  for (const row of [{ name: 'wrong' }, { severity: 'unknown' }, { via: [] }, { nodes: [] }]) {
    const malformed = structuredClone(report);
    Object.assign(malformed.vulnerabilities.tool, row);
    assert.equal(mayProceed(malformed), false);
  }
});

test('accepts clean audits and findings below high severity', () => {
  assert.equal(mayProceed({ auditReportVersion: 2, vulnerabilities: {} }), true);
  assert.equal(mayProceed(fixture('moderate')), true);
});

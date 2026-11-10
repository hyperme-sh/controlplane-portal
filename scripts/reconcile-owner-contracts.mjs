import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const methods = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);
const matches = (path, prefix) => path.replace(/\/$/, '') === prefix.replace(/\/$/, '') || path.startsWith(prefix.replace(/\/$/, '') + '/');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Project a complete owner aggregation onto the edge's declared public routes.
 * Internal paths and unreferenced internal models never become Portal API types.
 */
export function publicContract(envelope) {
  const { configured_sources: sources, public_routes: routes, spec } = envelope;
  if (!Array.isArray(sources) || !sources.length || new Set(sources).size !== sources.length || !sources.every(s => typeof s === 'string' && /^[a-z][a-z0-9_-]*$/.test(s))) throw Error('Explicit configured owners required');
  const meta = spec?.['x-controlplane-edge-meta'];
  if (!spec?.openapi?.startsWith('3.') || !spec.paths || meta?.fetch_errors?.length || !Array.isArray(meta?.sources) || meta.sources.length !== sources.length + 1 || !['controlplane-edge', ...sources].every(s => meta.sources.includes(s))) throw Error('Complete owner aggregation required');
  if (!Array.isArray(routes) || !routes.length || routes.some(r => typeof r.prefix !== 'string' || !r.prefix.startsWith('/') || !sources.includes(r.service_id)) || new Set(routes.map(r => r.prefix)).size !== routes.length) throw Error('Unique declared public routes required');
  const ranked = [...routes].sort((a, b) => b.prefix.length - a.prefix.length);
  const output = { openapi: spec.openapi, info: { title: 'Portal public owner API', version: '1.0.0' }, paths: {}, components: Object.create(null), 'x-owner-contracts': Object.create(null) };
  const selectedOwners = new Set();
  for (const [aggregatePath, item] of Object.entries(spec.paths)) {
    const match = /^\/_upstream\/([^/]+)(\/.*)$/.exec(aggregatePath);
    // Local edge handlers are deliberately not inferred from remote schemas.
    if (!match) continue;
    const [, owner, path] = match;
    const route = ranked.find(r => matches(path, r.prefix));
    if (!route || route.service_id !== owner) continue;
    if (output.paths[path]) throw Error('Ambiguous public owner path');
    const copy = structuredClone(item);
    for (const [method, operation] of Object.entries(copy)) {
      if (!methods.has(method)) continue;
      if (operation.operationId) operation.operationId = `${owner}__${operation.operationId}`;
      delete operation.servers;
    }
    delete copy.servers;
    output.paths[path] = copy;
    selectedOwners.add(owner);
  }
  if (!Object.keys(output.paths).length) throw Error('No public owner paths');

  const visiting = new Set();
  const copyComponent = ref => {
    if (typeof ref !== 'string' || !/^#\/components\/[^/]+\/[^/]+$/.test(ref)) throw Error('Only local component references are permitted');
    if (visiting.has(ref)) return;
    visiting.add(ref);
    const [, , category, encodedName] = ref.split('/');
    const name = encodedName.replace(/~1/g, '/').replace(/~0/g, '~');
    const bucket = spec.components?.[category];
    if (!bucket || !Object.hasOwn(bucket, name)) throw Error('Missing owner component');
    const value = bucket[name];
    output.components[category] ??= Object.create(null);
    output.components[category][name] = structuredClone(value);
    walk(value);
  };
  const walk = value => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    if ('$ref' in value) copyComponent(value.$ref);
    if (value.discriminator?.mapping) Object.values(value.discriminator.mapping).forEach(copyComponent);
    if (Array.isArray(value.security)) for (const requirement of value.security) for (const name of Object.keys(requirement)) copyComponent(`#/components/securitySchemes/${name.replace(/~/g, '~0').replace(/\//g, '~1')}`);
    Object.values(value).forEach(walk);
  };
  walk(output.paths);
  for (const owner of [...selectedOwners].sort()) {
    const paths = Object.fromEntries(Object.entries(spec.paths).filter(([p]) => p.startsWith(`/_upstream/${owner}/`)));
    output['x-owner-contracts'][owner] = { complete_aggregated_paths_sha256: digest(paths) };
  }
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw Error('Usage: node scripts/reconcile-owner-contracts.mjs PRIVATE_EXPORT PUBLIC_OUTPUT');
  writeFileSync(output, JSON.stringify(publicContract(JSON.parse(readFileSync(input, 'utf8'))), null, 2) + '\n', { flag: 'wx' });
}

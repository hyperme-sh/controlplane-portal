import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const methods = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);
const matches = (path, prefix) => path.replace(/\/$/, '') === prefix.replace(/\/$/, '') || path.startsWith(prefix.replace(/\/$/, '') + '/');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const escape = value => value.replace(/~/g, '~0').replace(/\//g, '~1');
const unescape = value => value.replace(/~1/g, '/').replace(/~0/g, '~');
const componentKinds = { schemas:'schema', responses:'response', parameters:'parameter', examples:'example', requestBodies:'body', headers:'parameter', links:'link', callbacks:'callback', pathItems:'path', securitySchemes:'securityScheme' };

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
  if (Object.hasOwn(spec, 'security')) output.security = structuredClone(spec.security);
  const pathOwners = new Map(), publicPaths = new Map();
  for (const [aggregatePath, item] of Object.entries(spec.paths)) {
    const match = /^\/_upstream\/([^/]+)(\/.*)$/.exec(aggregatePath);
    // Local edge handlers are deliberately not inferred from remote schemas.
    if (!match) continue;
    const [, owner, path] = match;
    // Broad product prefixes also contain service-only callbacks. Those are
    // never consumer SDK routes, even when present in an owner's OpenAPI.
    if (/(?:^|\/)(?:internal|_internal|__owners)(?:\/|$)/.test(path)) continue;
    const route = ranked.find(r => matches(path, r.prefix));
    if (!route || route.service_id !== owner) continue;
    if (Object.hasOwn(output.paths, path)) throw Error('Ambiguous public owner path');
    output.paths[path] = structuredClone(item);
    pathOwners.set(path, owner);
    publicPaths.set(aggregatePath, path);
  }
  if (!Object.keys(output.paths).length) throw Error('No public owner paths');

  const visited = new Map(), operationIds = new Map(), links = [];
  function component(ref, owner) {
    if (typeof ref !== 'string' || !/^#\/components\/[^/]+\/[^/]+$/.test(ref)) throw Error('Only local component references are permitted');
    const [, , category, encodedName] = ref.split('/');
    const kind = Object.hasOwn(componentKinds, category) ? componentKinds[category] : null;
    if (!kind) throw Error('Unknown owner component category');
    if (visited.has(ref)) {
      if (visited.get(ref) !== owner && !['schema','example','securityScheme'].includes(kind)) throw Error('Cross-owner component operation binding is ambiguous');
      return;
    }
    visited.set(ref, owner);
    const name = unescape(encodedName), bucket = spec.components?.[category];
    if (!bucket || !Object.hasOwn(bucket, name)) throw Error(`Missing owner component: ${ref} (${owner})`);
    output.components[category] ??= Object.create(null);
    const copy = structuredClone(bucket[name]);
    output.components[category][name] = copy;
    walk(copy, kind, owner);
  }
  function security(requirements, owner) {
    if (!Array.isArray(requirements)) throw Error('Security requirement array required');
    for (const requirement of requirements) for (const name of Object.keys(requirement)) component(`#/components/securitySchemes/${escape(name)}`, owner);
  }
  const list = (values, kind, owner) => { for (const value of Object.values(values ?? {})) walk(value, kind, owner); };
  function walk(value, kind, owner) {
    if (!value || typeof value !== 'object') return;
    if (Object.hasOwn(value, '$ref')) component(value.$ref, owner);
    // Interpret structural fields by OpenAPI context. Example/default/enum/const
    // values and extension payloads are application data, even with a $ref key.
    if (kind === 'schema') {
      if (Object.hasOwn(value, '$dynamicRef') || Object.hasOwn(value, '$recursiveRef')) throw Error('Dynamic schema references require explicit reconciliation');
      for (const key of ['properties','patternProperties','$defs','definitions','dependentSchemas']) list(value[key], 'schema', owner);
      for (const key of ['allOf','oneOf','anyOf','prefixItems']) list(value[key], 'schema', owner);
      for (const key of ['items','additionalItems','additionalProperties','unevaluatedProperties','unevaluatedItems','not','contains','propertyNames','if','then','else','contentSchema']) walk(value[key], 'schema', owner);
      for (const [tag, target] of Object.entries(value.discriminator?.mapping ?? {})) {
        if (typeof target !== 'string') throw Error('Discriminator target must be a string');
        let ref = target.startsWith('#/') ? target : `#/components/schemas/${escape(target)}`;
        // Older edge aggregation rewrote $refs but left discriminator strings
        // at their upstream names. Resolve only an absent local schema in the
        // known owner's exact namespace; never guess another owner's type.
        const match = /^#\/components\/schemas\/([^/]+)$/.exec(ref);
        if (match) {
          const name = unescape(match[1]), schemas = spec.components?.schemas ?? {};
          if (!Object.hasOwn(schemas, name) && Object.hasOwn(schemas, `${owner}__${name}`))
            ref = `#/components/schemas/${escape(`${owner}__${name}`)}`;
        }
        component(ref, owner);
        value.discriminator.mapping[tag] = ref;
      }
    } else if (kind === 'path') {
      delete value.servers;
      for (const method of methods) walk(value[method], 'operation', owner);
      list(value.parameters, 'parameter', owner);
    } else if (kind === 'operation') {
      delete value.servers;
      if (value.operationId) {
        const key = owner + '\0' + value.operationId;
        if (operationIds.has(key)) throw Error('Duplicate owner operation ID');
        const renamed = `${owner}__${value.operationId}`;
        operationIds.set(key, renamed);
        value.operationId = renamed;
      }
      if (Object.hasOwn(value, 'security')) security(value.security, owner);
      list(value.parameters, 'parameter', owner);
      walk(value.requestBody, 'body', owner);
      list(value.responses, 'response', owner);
      list(value.callbacks, 'callback', owner);
    } else if (kind === 'response') {
      list(value.content, 'media', owner);
      list(value.headers, 'parameter', owner);
      list(value.links, 'link', owner);
    } else if (kind === 'body') list(value.content, 'media', owner);
    else if (kind === 'parameter' || kind === 'media') {
      walk(value.schema, 'schema', owner);
      list(value.examples, 'example', owner);
      if (kind === 'parameter') list(value.content, 'media', owner);
      else for (const encoding of Object.values(value.encoding ?? {})) list(encoding.headers, 'parameter', owner);
    } else if (kind === 'callback') {
      for (const [expression, path] of Object.entries(value)) if (expression !== '$ref' && !expression.startsWith('x-')) walk(path, 'path', owner);
    } else if (kind === 'link' && !Object.hasOwn(value, '$ref')) links.push({ value, owner });
  }
  for (const [path, item] of Object.entries(output.paths)) walk(item, 'path', pathOwners.get(path));
  if (Object.hasOwn(output, 'security')) security(output.security, 'controlplane-edge');
  for (const { value, owner } of links) {
    if (value.operationId) {
      const renamed = operationIds.get(owner + '\0' + value.operationId);
      if (!renamed) throw Error('Link target is not an included owner operation');
      value.operationId = renamed;
    }
    if (value.operationRef) {
      const parts = value.operationRef.split('/');
      const path = parts.length === 4 && parts[0] === '#' && parts[1] === 'paths' ? publicPaths.get(unescape(parts[2])) : null;
      if (!path || !methods.has(parts[3]) || !output.paths[path]?.[parts[3]]) throw Error('Link reference is not an included public operation');
      value.operationRef = `#/paths/${escape(path)}/${parts[3]}`;
    }
  }
  for (const owner of [...new Set(pathOwners.values())].sort((a, b) => a < b ? -1 : Number(a > b))) {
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

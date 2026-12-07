// Build-only, pure. Validates src/data/platform.json. The id helpers shared by
// the catalog and the page live in src/lib/platform-ids.mjs. Never imported
// from worker/.

import { connectionId } from '../src/lib/platform-ids.mjs';

export { approachUrl, connectionId, IDS, SITE, stepId } from '../src/lib/platform-ids.mjs';
export const FIXED_NODES = ['cluster', 'site'];
export const ACTORS = ['human', 'agent', 'automation'];
export const STEP_COUNT = 10;


function fail(where, message) {
  throw new Error(`build-platform-data: ${where}: ${message}`);
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function exactKeys(value, allowed, where) {
  if (!isObject(value)) fail(where, 'expected object');
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fail(where, `unknown key "${key}"`);
  }
}

function text(value, where) {
  if (typeof value !== 'string' || value.trim() === '') fail(where, 'expected a non-blank string');
}

function pair(value, where) {
  exactKeys(value, ['en', 'ru'], where);
  text(value.en, `${where}.en`);
  text(value.ru, `${where}.ru`);
}

/**
 * @param {unknown} data parsed src/data/platform.json
 * @param {{ cycleNodes: { en: string[], ru: string[] }, projects: { slug: string, group: string, private?: boolean }[] }} ctx
 */
export function validatePlatform(data, { cycleNodes, projects }) {
  exactKeys(data, ['devloop', 'architecture'], 'platform');
  exactKeys(data.devloop, ['steps'], 'devloop');
  exactKeys(data.architecture, ['components', 'connections'], 'architecture');

  const { steps } = data.devloop;
  if (!Array.isArray(steps) || steps.length !== STEP_COUNT) fail('devloop.steps', `expected exactly ${STEP_COUNT} steps`);
  for (const lang of ['en', 'ru']) {
    if (!Array.isArray(cycleNodes?.[lang]) || cycleNodes[lang].length !== STEP_COUNT) {
      fail(`cycleNodes.${lang}`, `expected exactly ${STEP_COUNT} names`);
    }
  }
  const keys = new Set();
  steps.forEach((s, i) => {
    const where = `devloop.steps[${i}]`;
    exactKeys(s, ['key', 'gate', 'actor', 'actor_name', 'record'], where);
    if (typeof s.key !== 'string' || !/^[a-z0-9-]+$/.test(s.key)) fail(`${where}.key`, 'bad key');
    if (keys.has(s.key)) fail(`${where}.key`, `duplicate key "${s.key}"`);
    keys.add(s.key);
    if (typeof s.gate !== 'boolean') fail(`${where}.gate`, 'expected boolean');
    if (!ACTORS.includes(s.actor)) fail(`${where}.actor`, `expected one of ${ACTORS.join(', ')}`);
    if (s.actor === 'agent') text(s.actor_name, `${where}.actor_name`);
    else if (s.actor_name !== undefined) fail(`${where}.actor_name`, 'only an agent step has actor_name');
    pair(s.record, `${where}.record`);
  });

  const bySlug = new Map(projects.map((p) => [p.slug, p]));
  const { components, connections } = data.architecture;
  if (!Array.isArray(components) || components.length === 0) fail('architecture.components', 'expected a non-empty array');
  const seen = new Set();
  components.forEach((slug, i) => {
    const where = `architecture.components[${i}]`;
    const p = bySlug.get(slug);
    if (!p) fail(where, `unknown project "${slug}"`);
    if (p.group !== 'platform') fail(where, `"${slug}" is not a platform project`);
    if (p.private) fail(where, `"${slug}" is private`);
    if (seen.has(slug)) fail(where, `duplicate component "${slug}"`);
    seen.add(slug);
  });

  if (!Array.isArray(connections) || connections.length === 0) fail('architecture.connections', 'expected a non-empty array');
  const nodes = new Set([...components, ...FIXED_NODES]);
  const pairs = new Set();
  connections.forEach((c, i) => {
    const where = `architecture.connections[${i}]`;
    exactKeys(c, ['from', 'to', 'text'], where);
    for (const end of ['from', 'to']) {
      if (!nodes.has(c[end])) fail(`${where}.${end}`, `"${c[end]}" is not a component, cluster or site`);
      if (bySlug.get(c[end])?.private) fail(`${where}.${end}`, `"${c[end]}" is private`);
    }
    if (c.from === c.to) fail(where, 'from and to are the same');
    const id = connectionId(c);
    if (pairs.has(id)) fail(where, `duplicate connection ${c.from} -> ${c.to}`);
    pairs.add(id);
    pair(c.text, `${where}.text`);
  });
}

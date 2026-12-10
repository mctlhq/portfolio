// Compatibility rule of ADR-0007 (issue #250): what a previous release's
// tools/list declared may not be removed, retyped or made required.
// Not a test file.

type Schema = Record<string, any>;
type ToolsList = { tools: { name: string; inputSchema?: Schema; outputSchema?: Schema }[] };

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const typeOf = (s: Schema) => JSON.stringify(asArray(s.type).slice().sort());

/** `anyOf` branches are looked at as alternatives of the same property. */
function variants(s: Schema): Schema[] {
  return Array.isArray(s.anyOf) ? s.anyOf : [s];
}

function walk(
  where: string,
  before: Schema | undefined,
  after: Schema | undefined,
  direction: 'input' | 'output',
  out: string[],
): void {
  if (!before) return;
  if (!after) {
    out.push(`${where}: removed`);
    return;
  }
  if (!Array.isArray(before.anyOf) && !Array.isArray(after.anyOf)) {
    if (before.type !== undefined && typeOf(before) !== typeOf(after)) {
      out.push(`${where}: type changed from ${typeOf(before)} to ${typeOf(after)}`);
      return;
    }
  } else {
    const had = new Set(variants(before).map(typeOf));
    const has = new Set(variants(after).map(typeOf));
    for (const t of had) if (!has.has(t)) out.push(`${where}: type ${t} is no longer accepted or produced`);
  }
  if (before.enum) {
    const was = new Set(before.enum.map((v: unknown) => JSON.stringify(v)));
    const is = new Set(asArray(after.enum).map((v) => JSON.stringify(v)));
    if (!after.enum) {
      if (direction === 'output') out.push(`${where}: enum dropped`);
    } else if (direction === 'input') {
      for (const v of was) if (!is.has(v)) out.push(`${where}: enum lost ${v}`);
    } else {
      for (const v of is) if (!was.has(v)) out.push(`${where}: enum gained ${v}`);
    }
  }
  for (const [key, child] of Object.entries<Schema>(before.properties ?? {})) {
    walk(`${where}.${key}`, child, after.properties?.[key], direction, out);
  }
  if (before.items) walk(`${where}[]`, before.items, after.items, direction, out);
  if (Array.isArray(before.anyOf) && Array.isArray(after.anyOf)) {
    before.anyOf.forEach((b: Schema, i: number) => {
      const match = after.anyOf.find((a: Schema) => typeOf(a) === typeOf(b));
      if (match) walk(`${where}|${i}`, b, match, direction, out);
    });
  }
  if (direction === 'input') {
    const was = new Set(asArray(before.required));
    for (const name of asArray(after.required) as string[]) {
      if (!was.has(name)) out.push(`${where}.${name}: is required now`);
    }
  }
}

/** Problems that make `current` incompatible with `previous`; empty when compatible. */
export function compatProblems(previous: ToolsList, current: ToolsList): string[] {
  const out: string[] = [];
  for (const old of previous.tools) {
    const now = current.tools.find((t) => t.name === old.name);
    if (!now) {
      out.push(`${old.name}: tool removed`);
      continue;
    }
    walk(`${old.name} input`, old.inputSchema, now.inputSchema, 'input', out);
    walk(`${old.name} output`, old.outputSchema, now.outputSchema, 'output', out);
  }
  return out;
}

/**
 * Deep copy of a JSON Schema with the `additionalProperties` keyword removed
 * from every schema node (ADR-0007: an output property added since a recorded
 * release is allowed). Schema-aware: it recurses into `properties` values,
 * `items` and `anyOf` branches, so a property that is merely *named*
 * `additionalProperties` is kept. Every other keyword is copied unchanged.
 */
export function withoutAdditionalProperties<T extends Schema>(schema: T): T {
  const node = (s: any): any => {
    if (Array.isArray(s)) return s.map(node);
    if (s === null || typeof s !== 'object') return s;
    const out: Record<string, any> = {};
    for (const [key, value] of Object.entries(s)) {
      if (key === 'additionalProperties') continue;
      if (key === 'properties' && value && typeof value === 'object') {
        out[key] = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, node(v)]));
      } else if (key === 'items' || key === 'anyOf') {
        out[key] = node(value);
      } else {
        out[key] = JSON.parse(JSON.stringify(value));
      }
    }
    return out;
  };
  return node(schema);
}

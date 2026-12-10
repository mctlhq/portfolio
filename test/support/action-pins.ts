// Shape-not-value checks for pinned actions: the rule is "a full commit SHA
// with a version comment, the same one everywhere", never one particular SHA.
import assert from 'node:assert/strict';

const APP_TOKEN = /^actions\/create-github-app-token@[0-9a-f]{40} # v\d+\.\d+\.\d+$/;
const TRAILER = /^uses: mctlhq\/\.github\/\.github\/workflows\/agent-trailer\.yml@[0-9a-f]{40}$/;

/** Every App-token reference of every file: full SHA, a vX.Y.Z comment, one pin. Returns it. */
export function checkAppTokenPins(files: Record<string, string>): string {
  const seen = new Map<string, string[]>();
  for (const [name, text] of Object.entries(files)) {
    const refs = (text.match(/actions\/create-github-app-token.*$/gm) ?? []).map((r) => r.trim());
    if (refs.length === 0) assert.fail(`${name}: no actions/create-github-app-token reference`);
    for (const ref of refs) {
      if (!APP_TOKEN.test(ref)) assert.fail(`${name}: malformed pin: ${ref}`);
      seen.set(ref, [...(seen.get(ref) ?? []), name]);
    }
  }
  if (seen.size > 1) {
    const list = [...seen].map(([ref, names]) => `${names.join(', ')}: ${ref}`).join('\n');
    assert.fail(`App-token pins differ:\n${list}`);
  }
  return [...seen.keys()][0];
}

/** Exactly one `uses:` line, the agent-trailer workflow at a full SHA. Returns it. */
export function checkTrailerPin(workflow: string): string {
  const uses = (workflow.match(/^\s*uses:.*$/gm) ?? []).map((u) => u.trim());
  if (uses.length !== 1) assert.fail(`expected exactly one uses: line, found ${uses.length}`);
  if (!TRAILER.test(uses[0])) assert.fail(`malformed trailer pin: ${uses[0]}`);
  return uses[0];
}

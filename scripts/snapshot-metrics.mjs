#!/usr/bin/env node
// Produces src/data/metrics.json, the single file every number on the site
// is read from (AGENTS.md: "Every number shown on the site comes from
// src/data/metrics.json ... Numbers are never typed into templates or
// content."). Run by hand or by a DevLoop cycle as `npm run metrics`; never
// part of `prebuild` or the Docker build, which have neither GH_TOKEN nor a
// guaranteed network.
//
// Split into two layers so the shape and determinism of the file are
// testable offline, without a network or a token (test/metrics-build.test.ts
// exercises buildMetrics() directly, which is the same split
// scripts/vendor-assets.mjs and scripts/check-dist.mjs use for their own
// pure/impure halves):
//
//   buildMetrics({ github, mctl, previous }, now) -- pure, no I/O. Shapes the
//   final object, sums totals from per_repo, sorts per_repo keys, and stamps
//   the three timestamps from the injected `now`.
//
//   main() -- collects `github` and `mctl` over the network (GH_TOKEN
//   required, and the only credential), then calls buildMetrics and
//   writes the file, refusing to write anything a failed collection or a
//   failed metricProblems validation would make partial or invalid.
//
// GitHub collection needs only GH_TOKEN. Repositories counted: every
// public, non-archived repository of the mctlhq org (selectCountedRepos()
// below). A private repository is never counted: the token may see it, but
// the snapshot is published on the public site, which must not name it or
// fold its numbers into the totals. For a
// fork, only commits authored by the owner's GitHub identities are counted,
// so the upstream history the fork inherited (possibly tens of thousands of
// commits) is excluded; OWNER_IDENTITIES documents which logins that means
// and why.
//
// mctl collection needs only GH_TOKEN too. devloop_proposals is a directory
// count over mctlhq/mctl-gitops via the contents API. services counts
// platform-gitops/services/<team>/<app>/values.yaml in the same repository
// via the git trees API. mctl-api's GET /api/v1/services
// (mctl_list_services) reads exactly this set (internal/gitops/reader.go
// ListServices), and for an admin caller its `count` is the size of the
// whole set, so the number matches without an mctl credential. See
// buildMetrics() for the carry-forward branch kept for an undefined
// `services`.

import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { metricProblems } from '../src/lib/metrics.ts';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const METRICS_PATH = path.join(ROOT, 'src', 'data', 'metrics.json');

const GITHUB_API = 'https://api.github.com';
const ORG = 'mctlhq';

// The issue says "repos of org mctlhq" without qualifying archived status.
// Proceeding with every non-archived repository -- flip this to `true` to
// also count archived repositories, a one-constant change (see
// requirements.md "Open questions").
const INCLUDE_ARCHIVED = false;

// The owner's GitHub identities, used to filter every counted mctlhq-org
// fork's commit history down to commits the owner actually authored
// (excluding the history each fork inherited from upstream -- the general
// "excluding the upstream history of forks" acceptance criterion in
// requirements.md). Determined empirically while implementing this script:
// querying the GitHub API showed the org forks' own commits are authored
// under the login "mashkovd", while "mashkoffdmitry" had authored none on
// them. The forks have since left the org; the filter stays for any
// future fork. Both logins are
// kept here because the owner commits under either identity depending on
// the repository; adding a third identity later is a one-line change.
const OWNER_IDENTITIES = ['mashkovd', 'mashkoffdmitry'];

const GITHUB_METHOD =
  'gh api: public repos of org mctlhq; commits and releases per repository via the REST API';
const MCTL_METHOD =
  'count of platform-gitops/services/*/*/values.yaml (the set mctl_list_services reads) and of platform-gitops/agents-state/*/proposals directories in mctlhq/mctl-gitops';

const RELEASE_TAG_RE = /^\d+\.\d+\.\d+$/;

class GhFetchError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * Fetches `url` with GH_TOKEN, retrying a bounded number of times on a
 * network error or a 5xx response with a fixed backoff. Throws GhFetchError,
 * naming the URL and status, on anything else it cannot recover from. When
 * `allow404` is set, a 404 response resolves to `null` instead of throwing
 * (used for "this directory does not exist", a legitimate outcome, not a
 * failure). When `allowEmptyRepo` is set, a 409 ("Git Repository is empty",
 * the shape GitHub's commits endpoint returns for a repository with no
 * commits at all) resolves to `null` instead of throwing.
 */
async function ghFetch(
  url,
  { allow404 = false, allowEmptyRepo = false, retries = 3, backoffMs = 300 } = {},
) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    let res;
    try {
      res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${process.env.GH_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      lastErr = new GhFetchError(`${url}: network error: ${err.message}`, null);
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, backoffMs));
      }
      continue;
    }

    if (res.status === 404 && allow404) {
      return { json: null, headers: res.headers, status: 404 };
    }

    if (res.status === 409 && allowEmptyRepo) {
      return { json: null, headers: res.headers, status: 409 };
    }

    if (res.ok) {
      const json = await res.json();
      return { json, headers: res.headers, status: res.status };
    }

    if (res.status >= 500 && attempt < retries) {
      lastErr = new GhFetchError(`${url}: HTTP ${res.status}`, res.status);
      await new Promise((r) => setTimeout(r, backoffMs));
      continue;
    }

    throw new GhFetchError(`${url}: HTTP ${res.status}`, res.status);
  }
  throw lastErr ?? new GhFetchError(`${url}: failed after ${retries} attempts`, null);
}

/** Follows Link: rel="next" until exhausted, concatenating every page's
 * JSON array. */
async function ghFetchAllPages(url) {
  let next = url;
  const all = [];
  while (next) {
    const { json, headers } = await ghFetch(next);
    all.push(...json);
    next = nextLink(headers.get('link'));
  }
  return all;
}

function nextLink(linkHeader) {
  if (!linkHeader) return null;
  const match = /<([^>]+)>;\s*rel="next"/.exec(linkHeader);
  return match ? match[1] : null;
}

function lastPageNumber(linkHeader) {
  if (!linkHeader) return null;
  const match = /<([^>]+)>;\s*rel="last"/.exec(linkHeader);
  if (!match) return null;
  const pageMatch = /[?&]page=(\d+)/.exec(match[1]);
  return pageMatch ? Number(pageMatch[1]) : null;
}

/** Commit count and first/last commit timestamp for one repository, one
 * author filter (or no filter). Reads the page count out of the per_page=1
 * request's Link header's rel="last" URL instead of walking every page --
 * one or two requests per repository instead of hundreds. A repository with
 * NO Link header at all has zero or one commit (per_page=1 never paginates
 * below that), so the exact count is read from a per_page=100 fallback
 * fetch. A repository with no commits at all (a freshly created, still-empty
 * repo) has GitHub's commits endpoint answer 409 "Git Repository is empty"
 * instead of an empty array -- treated the same as zero commits found.
 *
 * A Link header that IS present but whose rel="last" URL cannot be parsed is
 * a different, unexpected case -- not "zero or one commit" -- and is not
 * treated the same: guessing there would silently cap the count at whatever
 * one per_page=100 fetch returns, undercounting any repository with more
 * than 100 commits. That case walks every page explicitly instead, trading
 * the one/two-request fast path for an exact count. */
async function commitsForAuthor(owner, name, defaultBranch, author) {
  const authorQs = author ? `&author=${encodeURIComponent(author)}` : '';
  const firstPageUrl = `${GITHUB_API}/repos/${owner}/${name}/commits?sha=${encodeURIComponent(defaultBranch)}&per_page=1${authorQs}`;
  const { json: firstPage, headers, status } = await ghFetch(firstPageUrl, { allowEmptyRepo: true });

  if (status === 409) {
    return { commits: 0, first_commit_at: null, last_commit_at: null };
  }

  const linkHeader = headers.get('link');

  if (linkHeader === null) {
    // No Link header at all: per_page=1 never needed one below two total
    // commits, so this is genuinely zero or one commit.
    const fallbackUrl = `${GITHUB_API}/repos/${owner}/${name}/commits?sha=${encodeURIComponent(defaultBranch)}&per_page=100${authorQs}`;
    const { json: all } = await ghFetch(fallbackUrl);
    if (all.length === 0) {
      return { commits: 0, first_commit_at: null, last_commit_at: null };
    }
    const date = all[0].commit.committer.date;
    return { commits: all.length, first_commit_at: date, last_commit_at: date };
  }

  const lastPage = lastPageNumber(linkHeader);

  if (lastPage === null) {
    // A Link header is present but its rel="last" URL did not parse --
    // pagination parsing failed, not "zero or one commit". Walk every page
    // via the Link header's rel="next" instead of guessing, so the count
    // stays exact rather than silently capping at 100.
    const walkUrl = `${GITHUB_API}/repos/${owner}/${name}/commits?sha=${encodeURIComponent(defaultBranch)}&per_page=100${authorQs}`;
    const all = await ghFetchAllPages(walkUrl);
    if (all.length === 0) {
      return { commits: 0, first_commit_at: null, last_commit_at: null };
    }
    const lastCommitAt = all[0].commit.committer.date;
    const firstCommitAt = all[all.length - 1].commit.committer.date;
    return { commits: all.length, first_commit_at: firstCommitAt, last_commit_at: lastCommitAt };
  }

  const lastCommitAt = firstPage[0].commit.committer.date;
  const lastPageUrl = `${firstPageUrl}&page=${lastPage}`;
  const { json: lastPageJson } = await ghFetch(lastPageUrl);
  const firstCommitAt = lastPageJson[0].commit.committer.date;

  return { commits: lastPage, first_commit_at: firstCommitAt, last_commit_at: lastCommitAt };
}

/** Commit count and commit-window for one repository, applying
 * OWNER_IDENTITIES for any repository the GitHub API reports as a fork (so
 * the upstream history it inherited is excluded) and no filter for every
 * other repository. When multiple identities apply, their per-identity
 * counts are summed and their windows combined (earliest first_commit_at,
 * latest last_commit_at). */
async function collectRepoCommits(owner, name, defaultBranch, isFork) {
  const authors = isFork ? OWNER_IDENTITIES : [null];
  let commits = 0;
  let firstCommitAt = null;
  let lastCommitAt = null;
  for (const author of authors) {
    const result = await commitsForAuthor(owner, name, defaultBranch, author);
    commits += result.commits;
    if (result.first_commit_at && (firstCommitAt === null || result.first_commit_at < firstCommitAt)) {
      firstCommitAt = result.first_commit_at;
    }
    if (result.last_commit_at && (lastCommitAt === null || result.last_commit_at > lastCommitAt)) {
      lastCommitAt = result.last_commit_at;
    }
  }
  return { commits, first_commit_at: firstCommitAt, last_commit_at: lastCommitAt };
}

/** Release count for one repository: git tags matching semver without a `v`
 * prefix (AGENTS.md), not the GitHub Releases API. `applyForkFilter` is the
 * same condition collectRepoCommits uses to exclude a fork's inherited
 * upstream history; when set, a tag only counts if the commit it points at
 * was authored by one of OWNER_IDENTITIES, so a release cut by the upstream
 * project before the fork existed cannot silently count as this repo's own. */
async function collectRepoReleases(owner, name, applyForkFilter) {
  const tags = await ghFetchAllPages(`${GITHUB_API}/repos/${owner}/${name}/tags?per_page=100`);
  const semverTags = tags.filter((tag) => RELEASE_TAG_RE.test(tag.name));
  if (!applyForkFilter) {
    return semverTags.length;
  }
  let count = 0;
  for (const tag of semverTags) {
    const { json: commit } = await ghFetch(`${GITHUB_API}/repos/${owner}/${name}/commits/${tag.commit.sha}`);
    if (commit.author?.login && OWNER_IDENTITIES.includes(commit.author.login)) {
      count += 1;
    }
  }
  return count;
}

/** Pure half of listCountedRepos(): picks the repositories this snapshot
 * counts out of the org's repository listing and sorts them by full_name for
 * stable downstream iteration. A private repository is excluded whatever the
 * token can read (the file is published); an archived one is excluded unless
 * INCLUDE_ARCHIVED. A repository whose `private`, `archived` or `fork` flag
 * is not a boolean is a malformed listing, not a public repository, so it
 * throws instead of being counted or skipped on a guess. */
export function selectCountedRepos(orgRepos) {
  const filtered = orgRepos.filter((r) => {
    for (const field of ['full_name', 'default_branch']) {
      if (typeof r[field] !== 'string' || r[field].trim() === '') {
        throw new Error(`repository listing entry has no "${field}": ${JSON.stringify(r.full_name ?? null)}`);
      }
    }
    for (const flag of ['private', 'archived', 'fork']) {
      if (typeof r[flag] !== 'boolean') {
        throw new Error(`${r.full_name}: repository listing has no boolean "${flag}" field`);
      }
    }
    return !r.private && (INCLUDE_ARCHIVED || !r.archived);
  });
  filtered.sort((a, b) => (a.full_name < b.full_name ? -1 : a.full_name > b.full_name ? 1 : 0));
  return filtered;
}

/** Lists the repositories counted by this snapshot (selectCountedRepos). */
async function listCountedRepos() {
  const orgRepos = await ghFetchAllPages(`${GITHUB_API}/orgs/${ORG}/repos?per_page=100&type=all`);
  return selectCountedRepos(orgRepos);
}

/** Collects the whole GitHub half of the snapshot: the counted repository
 * list and, per repository, its commit count/window and release count. */
async function collectGithub() {
  const repos = await listCountedRepos();
  const perRepo = {};
  for (const repo of repos) {
    const [owner, name] = repo.full_name.split('/');
    const applyForkFilter = Boolean(repo.fork);
    const [commitStats, releases] = await Promise.all([
      collectRepoCommits(owner, name, repo.default_branch, applyForkFilter),
      collectRepoReleases(owner, name, applyForkFilter),
    ]);
    perRepo[repo.full_name] = {
      commits: commitStats.commits,
      releases,
      first_commit_at: commitStats.first_commit_at,
      last_commit_at: commitStats.last_commit_at,
    };
  }
  return { perRepo };
}

/** Counts DevLoop proposal directories: one contents-API call over
 * platform-gitops/agents-state in mctlhq/mctl-gitops to list per-service
 * directories, then one contents-API call per service's own `proposals`
 * directory (a service with no such directory -- e.g. _mentor -- counts
 * zero, not an error). GitHub token only, no mctl credential. */
async function collectDevloopProposals() {
  const { json: top } = await ghFetch(
    `${GITHUB_API}/repos/mctlhq/mctl-gitops/contents/platform-gitops/agents-state`,
  );
  const serviceDirs = top.filter((entry) => entry.type === 'dir');

  let total = 0;
  for (const dir of serviceDirs) {
    const { json: entries } = await ghFetch(
      `${GITHUB_API}/repos/mctlhq/mctl-gitops/contents/platform-gitops/agents-state/${dir.name}/proposals`,
      { allow404: true },
    );
    if (entries) {
      total += entries.filter((entry) => entry.type === 'dir').length;
    }
  }
  return total;
}

/** Pure half of collectServices(): counts `<team>/<app>/values.yaml` blobs
 * in a recursive git-trees response for platform-gitops/services -- the
 * set mctl-api's ListServices reads. Deeper values.yaml files, other files
 * at the app level, and tree (directory) entries do not count. Throws on a
 * truncated tree, which would otherwise undercount silently. */
export function countServiceValuesFiles(tree) {
  if (tree.truncated) {
    throw new Error('platform-gitops/services tree is truncated');
  }
  return tree.tree.filter(
    (entry) => entry.type === 'blob' && /^[^/]+\/[^/]+\/values\.yaml$/.test(entry.path),
  ).length;
}

/** Counts deployed services: one contents-API call to resolve the tree sha
 * of platform-gitops/services in mctlhq/mctl-gitops, then one recursive
 * git-trees call under it, counted by countServiceValuesFiles(). */
async function collectServices() {
  const { json: top } = await ghFetch(`${GITHUB_API}/repos/mctlhq/mctl-gitops/contents/platform-gitops`);
  const servicesDir = top.find((entry) => entry.type === 'dir' && entry.name === 'services');
  if (!servicesDir) {
    throw new GhFetchError('mctlhq/mctl-gitops: platform-gitops/services not found', 404);
  }
  const { json: tree } = await ghFetch(
    `${GITHUB_API}/repos/mctlhq/mctl-gitops/git/trees/${servicesDir.sha}?recursive=1`,
  );
  return countServiceValuesFiles(tree);
}

/** Collects the mctl half of the snapshot, both fields from mctlhq/mctl-gitops. */
async function collectMctl() {
  const [devloopProposals, services] = await Promise.all([collectDevloopProposals(), collectServices()]);
  return { devloopProposals, services };
}

/**
 * Pure assembly: shapes the final metrics object from already-collected
 * data, with no I/O of its own. `github` is `{ perRepo }`; `mctl` is
 * `{ devloopProposals, services }`; `previous` is the parsed contents of
 * the existing src/data/metrics.json. collectMctl() always yields a number
 * for `services` or aborts the run, so main() never passes `undefined`; the
 * carry-forward-and-mark-stale branch for that case is kept only as the
 * pure contract of this function (sources.mctl.stale stays in the schema
 * src/lib/metrics.ts validates) and is exercised by
 * test/metrics-build.test.ts; `now` is an injected Date, stamped (via
 * toISOString(), UTC ending in "Z") onto generated_at and both collected_at
 * fields.
 *
 * Deterministic given the same inputs and independent of `now` beyond the
 * three timestamp fields: calling this twice with one fixture and two
 * different `now` values produces two objects that differ only in
 * generated_at, sources.github.collected_at and sources.mctl.collected_at --
 * exactly the criterion test/metrics-build.test.ts checks.
 */
export function buildMetrics({ github, mctl, previous }, now) {
  const timestamp = now.toISOString();

  const perRepo = {};
  for (const key of Object.keys(github.perRepo).sort()) {
    perRepo[key] = github.perRepo[key];
  }

  let commits = 0;
  let releases = 0;
  for (const entry of Object.values(perRepo)) {
    commits += entry.commits ?? 0;
    releases += entry.releases ?? 0;
  }

  const servicesCollected = mctl.services !== undefined && mctl.services !== null;
  const services = servicesCollected
    ? mctl.services
    : (previous?.sources?.mctl?.services ?? null);

  return {
    generated_at: timestamp,
    sources: {
      github: {
        collected_at: timestamp,
        method: GITHUB_METHOD,
        repos: Object.keys(perRepo).length,
        commits,
        releases,
        per_repo: perRepo,
      },
      mctl: {
        collected_at: timestamp,
        method: MCTL_METHOD,
        services,
        devloop_proposals: mctl.devloopProposals,
        stale: !servicesCollected,
      },
    },
  };
}

function serialize(metrics) {
  return JSON.stringify(metrics, null, 2) + '\n';
}

async function main() {
  if (!process.env.GH_TOKEN) {
    console.error('snapshot-metrics: GH_TOKEN is not set; refusing to run');
    process.exitCode = 1;
    return;
  }

  const previousRaw = await readFile(METRICS_PATH, 'utf8');
  const previous = JSON.parse(previousRaw);

  let github;
  let mctl;
  try {
    [github, mctl] = await Promise.all([collectGithub(), collectMctl()]);
  } catch (err) {
    console.error(`snapshot-metrics: collection failed, ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const metrics = buildMetrics({ github, mctl, previous }, new Date());

  const problems = metricProblems(metrics);
  if (problems.length > 0) {
    console.error('snapshot-metrics: assembled snapshot failed validation, not writing:');
    for (const problem of problems) {
      console.error(`  - ${problem}`);
    }
    process.exitCode = 1;
    return;
  }

  await writeFile(METRICS_PATH, serialize(metrics), 'utf8');
  console.log(
    `snapshot-metrics: wrote ${path.relative(ROOT, METRICS_PATH)} -- ` +
      `${metrics.sources.github.repos} repos, ${metrics.sources.github.commits} commits, ` +
      `${metrics.sources.github.releases} releases, ${metrics.sources.mctl.services ?? 'null'} services ` +
      `(stale=${metrics.sources.mctl.stale}), ${metrics.sources.mctl.devloop_proposals} devloop proposals`,
  );
}

/**
 * True when this module is being run directly (as a CLI entry point)
 * rather than imported, e.g. by a test -- same hybrid form (B1) as
 * scripts/check-contrast.mjs, scripts/check-links.mjs,
 * scripts/check-headers.mjs and scripts/check-no-metrics.mjs:
 * import.meta.main where defined, falling back to a realpathSync()
 * comparison so a symlinked checkout does not silently skip the check.
 */
function isEntryPoint() {
  if (typeof import.meta.main !== 'undefined') {
    return import.meta.main;
  }
  if (!process.argv[1]) {
    return false;
  }
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  await main();
}

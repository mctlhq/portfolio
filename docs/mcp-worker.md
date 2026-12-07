# Public MCP Worker

The Cloudflare Worker `portfolio-mcp` serves `https://dmitriimashkov.com/mcp`
(issue #231, ADR-0007). It is anonymous, read-only and stateless. The site stays
static behind nginx; the Worker and the site are built from the same sources
through `scripts/build-mcp-catalog.mjs`.

## Owner prerequisites

These are owner actions and are not done by this repository:

1. The Worker `portfolio-mcp` exists, with exactly two routes:
   `dmitriimashkov.com/mcp` and `dmitriimashkov.com/mcp/`. Routes stay
   owner-managed.
2. An API token with the `Editor` role on the specified Worker `portfolio-mcp`
   only.
3. A GitHub environment `cloudflare-production` holding that token as the
   secret `CLOUDFLARE_API_TOKEN` and the account id as the variable
   `CLOUDFLARE_ACCOUNT_ID`.
4. Deployment-ref rules on that environment that allow release tags
   (pattern `*.*.*`, used by the release trigger) and `main` (used by the
   manual rollback).
5. `workers_dev` and `preview_urls` are off. `worker/wrangler.json` says so,
   but only `wrangler deploy` and `wrangler triggers deploy` apply them, and the
   workflow never runs those. Apply them once with an owner credential or in the
   dashboard, then check that no `workers.dev` or version URL is reachable.

## Deploy

`.github/workflows/mcp-worker.yml` runs when a release is published. It checks
out the release tag, generates the catalog, runs the MCP tests, then runs
`wrangler versions upload` followed by `wrangler versions deploy <id>@100%`.
It never runs `wrangler deploy` or `wrangler triggers deploy`, so routes are
not touched.

The version id is printed by the upload step ("Uploaded Worker version ...")
and is also listed by `wrangler versions list --config worker/wrangler.json`.

## Post-deploy digest check

The last step of the deploy job reads `content_digest` from the Worker
(`portfolio_overview`), then polls `https://dmitriimashkov.com/mcp-catalog.json`
every 30 seconds for at most 30 minutes, waiting for the site to roll out the
same tag. It succeeds when the SHA-256 of the published catalog equals the
Worker's digest. On a timeout it prints both digests and fails.

On a mismatch, check whether the site's `release-deploy` for the same tag
finished. If the site is the one that is behind, wait for it or roll the site
back with `mctl_rollback_service`. If the Worker is the one that is behind, roll
it back as below.

## Rollback

Run the `mcp-worker` workflow with `workflow_dispatch` and the previous
`version_id`. It validates the id as a UUID and runs only
`wrangler versions deploy "$VERSION_ID@100%"`. It touches neither the site nor
gitops. To disable the endpoint entirely, the owner detaches the two routes in
the Cloudflare dashboard; `/mcp` then falls back to the site's 404.

## Rate limit caveat

The Workers Rate Limiting binding (60 requests per 60 seconds per client
address) is approximate and counted per Cloudflare location. It is an abuse
brake, not a strict global quota. The design relies on the Workers Free limits
of 100,000 requests per day and 10 ms of CPU per invocation.

## Reading CPU time after a deploy

The Workers Free plan allows 10 ms of CPU per invocation (ADR-0007). After a
release, send traffic for at least ten minutes, then read CPU time for the new
version from the Cloudflare GraphQL Analytics API
(`https://api.cloudflare.com/client/v4/graphql`) with a token that has
`Account Analytics: Read`. The version id is the one the upload step printed.

```graphql
query WorkerCpu($accountTag: string!, $version: string!, $since: Time!, $until: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      workersInvocationsAdaptive(
        limit: 10
        filter: {
          scriptName: "portfolio-mcp"
          scriptVersion: $version
          datetime_geq: $since
          datetime_leq: $until
        }
      ) {
        dimensions { scriptVersion }
        sum { requests errors }
        quantiles { cpuTimeP50 cpuTimeP90 cpuTimeP99 }
      }
    }
  }
}
```

`cpuTimeP*` are in microseconds: 10 ms is 10000. The goal is met when
`cpuTimeP99` stays under 10000 over at least 200 requests. A cold isolate is
the expensive case, so spread the requests out rather than sending them in one
burst.

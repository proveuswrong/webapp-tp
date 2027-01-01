# Truth Post webapp

The interface of the Truth Post reference implementation, with the local stack that runs the
whole system on one machine and the end-to-end tests.

Truth Post is a news-curation protocol that keeps accuracy and relevance apart: authors bond
content-addressed claims with ether, challengers dispute them before an external decentralized
dispute resolution (DDR) provider, and drafted curators who stake a utility token score relevance
in a commit and reveal game.

This is a research prototype for local development. Running it validates nothing about the
protocol's incentives, decentralization, security or readiness for production. It uses synthetic
accounts, a test token and a mock arbitrator that is not decentralized adjudication.

## Specification

The implementation follows two repositories, each at one pinned revision:

- [manuscript-decentralized-curation](https://github.com/0xferit/manuscript-decentralized-curation/tree/1960ff081da98a731bee1cae9866a1644c87a932), the specification
- [decentralized-curation](https://github.com/0xferit/decentralized-curation/tree/e215218413c052747bc9f3a7205a094d434fa6dc), the workshop demonstration, simplified and not normative

Within the specification repository, the foundational paper governs shared mechanism rules, the
Truth Post blueprint governs news-specific rules, and the public-goods companion manuscript with
its source record governs public-goods rules only and is consulted for shared decisions. The
report on the 2023 deployment is historical context, not the target.

## The three repositories

The reference implementation is three repositories: the contracts (with the protocol documents:
requirement traceability, open questions and limitations), the indexer (the read service and the
origin of the shared client library), and this one.

`packages/sdk` and `packages/content` are a copy of the indexer repository's packages.
`packages/shared-code.json` records the commit the copy was taken at and the git tree of each
package there, and a test fails when the copy no longer matches that record or, when
`TRUTH_POST_INDEXER_DIR` is set, its origin.
Change shared code in the indexer repository, then run
`pnpm --filter @truth-post/stack shared-code:sync` here.

## Requirements

pnpm 10, Foundry, and a checkout of each of the other two repositories. The local stack finds
them through the `TRUTH_POST_CONTRACTS_DIR` and `TRUTH_POST_INDEXER_DIR` environment variables;
the README of each of those repositories says what to set its variable to. Install the indexer
checkout as its README describes, then here:

```sh
pnpm install --frozen-lockfile
pnpm --filter @truth-post/e2e exec playwright install chromium
```

The last line downloads the browser the end-to-end tests drive; reading the application needs
only your own browser.

## Run it locally

```sh
pnpm dev
```

This starts a local chain, deploys the contracts, starts two content gateways and two indexers,
seeds a synthetic scenario of 24 claims across three newspapers, and serves the interface. It prints
the addresses when everything is ready and stops everything it started on Ctrl-C.

| Service | Default address |
|---|---|
| Interface | http://127.0.0.1:28570 |
| Chain | http://127.0.0.1:28545 |
| Content gateways | http://127.0.0.1:28551 and 28552 |
| Indexers | http://127.0.0.1:28561 and 28562 |

`TRUTH_POST_PORT_OFFSET` shifts every port by the same amount. `pnpm dev --reset` discards the
previous local state first, as `pnpm --filter @truth-post/stack stack:reset` does on its own;
`--once` starts, seeds and exits; `--no-seed`, `--no-indexers` and `--no-web` leave a part out.

To read a deployment on another chain, such as the public test network, name its record and an endpoint;
no chain is started and nothing is deployed or seeded:

```sh
pnpm dev --deployment "$DEPLOYMENT_RECORD" --rpc-url "$RPC_URL"
```

Its gateways hold only the newspapers' policies and what you publish. The court's jurors read those documents on public
IPFS, so name a pinning service in a private JSON file with `kind` (`pinata` or `ipfs-rpc`), `endpoint` and `token`,
and add `--pinning-service "$FILE"`; a second file, for a service on another host, adds an
independent copy. Each file goes to one gateway, and whatever that gateway accepts is public; a gateway without a
file stays local. With a service, the interface files a
challenge only when jurors can open every document. Signing on a public network needs a browser wallet.

While it runs, from another terminal:

```sh
pnpm --filter @truth-post/stack stack:time 3600        # advance local chain time by an hour
pnpm --filter @truth-post/stack stack:fault idx1 fail   # make the first indexer fail
pnpm --filter @truth-post/stack stack:fault idx1 stale 5
pnpm --filter @truth-post/stack stack:fault gw1 corrupt # make the first gateway return wrong bytes
pnpm --filter @truth-post/stack stack:fault idx1 reset  # clear the faults of one service
```

Reading needs no wallet. To act, connect an injected wallet on the local chain or, on the local
chain only, pick one of the synthetic accounts the interface offers.

## Tests

```sh
pnpm test:ts                                 # packages, interface logic and stack tooling
pnpm --filter @truth-post/e2e test:protocol  # indexer answers against direct chain reads
pnpm test:e2e                                # browser journeys on a seeded stack
pnpm typecheck && pnpm lint
```

The protocol and browser suites start and stop their own local stack on separate ports. Tests
that need the other two checkouts are skipped by name when no checkout resolves, which in this
repository means the variables are unset.

## Words

The [glossary](docs/glossary.md) gives the one word the interface uses for each thing and each act, and the
labels that show it. It is generated: edit [its source](docs/glossary.source.md) or the label in
`apps/web/src/copy`, then run `pnpm glossary:render`. `pnpm lint` fails while the two differ.

## Why these tools

- A pnpm workspace of TypeScript that Node runs directly: no build step between packages, one
  lockfile, exact pins and a release-age gate on every dependency.
- React with Vite for the interface, and no router, wallet or component library: the application
  owns those few hundred lines instead of tracking three more dependencies.
- viem as the only chain library, shared by the client library, indexer and interface.
- Playwright for browser tests, because it owns the browser process it starts.

[ARCHITECTURE.md](ARCHITECTURE.md) maps the parts. [docs/traceability-evidence.csv](docs/traceability-evidence.csv)
lists, by requirement identifier, the modules and tests here that the traceability matrix kept
with the contracts counts as evidence; evidence in the two shared packages is indexed at their
origin, the indexer repository.

## Licence

[MIT](LICENSE), except the Texturina typeface, which is under the
[SIL Open Font License](apps/web/public/fonts/texturina/OFL.txt).

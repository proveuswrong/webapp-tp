# Shared library and content

Part of the [architecture map](../../ARCHITECTURE.md).

## Content

`packages/content` owns deterministic RFC 8785 canonical JSON, Web Crypto SHA-256 hashing,
IPFS CIDv1 (raw codec, sha2-256 multihash, lowercase base32), single-source schemas and validators for the policy stack and claim documents, the
default news pool policy bundle, non-blocking semantic linting, verified multi-gateway
fetch/publish (`@truth-post/content`), and the local HTTP content gateway
(`@truth-post/content/gateway`). The root export is browser-safe and consumed by `apps/web`,
the indexer, `packages/sdk` and `scripts`. Each local gateway stores blobs in its configured
filesystem directory (identified by a store identifier it persists there) and holds opt-in fault switches in
per-process memory. A gateway given a pinning service file (`--pinning-service`: `kind`, `endpoint`, `token`)
confirms an upload only once Pinata, or an IPFS node interface such as Filebase's, has put it on public IPFS under
the same identifier; the token goes to that service only, never to an uploader. It refuses documents over `MAX_PUBLIC_DOCUMENT_BYTES`. Gateways whose services
share a host name count as one pin. At its boundary,
every stored blob is keyed strictly by the CID of its bytes, publish redundancy groups receipts
sharing any resolved endpoint, `storeId`, `gatewayId` or public service into one independent pin, and semantic lint
warnings never block publication. Evidence policies, claims, articles, evidence and challenge
statements are published as plain text with everything jurors need, and the whole document as data at the end
(`readable.ts`, `policyText.ts` and `caseText.ts` in `packages/content/src`). The text is generated from the data, and reading refuses a document
where the two disagree. What a party wrote stands in text blocks, whose formatting Kleros's page ignores, with long lines wrapped; a source's kind is spelled as policies
spell it, and its address holds no spaces, so none of it can pass for a heading or a rule. Evidence can hold the text of its source; reading and
publishing refuse it when that does not match the content hash given, or the identifier where the address is one of the kind
this library makes. Nothing checks what any other address serves. A pool package is refused
when its claim template does not allow every source the evidence policy accepts. Under a policy with the default
burden of proof, the lint warns an author unless a record from an accepted source contains the passage quoted from it, ignoring line breaks and
spacing. Whether the passage concerns the claim is for jurors.

## Off-chain read path

`packages/sdk` (`@truth-post/sdk`, browser-safe root export plus `@truth-post/sdk/node` for file
loading) owns deployment-keyed read-model types, `DeploymentConfig` validation, protocol constants
(news-pool defaults synced into `packages/sdk/src/generated-news-profiles.json` by
`packages/sdk/scripts/sync-news-profiles.ts` from the shared profiles and the policy each profile pins, resolved
beside `TRUTH_POST_CONTRACTS_DIR`),
exact-fraction arithmetic, the single feed eligibility, confidence percentile and ranking
implementation (emitting `feedId`, filter and ranking policy versions, and per-deployment
`generatedAt`), the versioned indexer HTTP API contract (`INDEXER_ROUTES`) with a bigint-preserving
wire codec, typed HTTP and in-memory `ReadSource` implementations (isolating each deployment's head
block and snapshot timestamp in multi-deployment datasets, with nullable `PoolRecord.health` for
direct-chain readers), and multi-source failover with provenance (fresh indexers first, direct-chain
fallback unless indexer-only, then stale indexers labelled stale, preserving source-reported
`lagBlocks` alongside head delta and exporting `provenanceAtBlock` to recompute lag and staleness
at a response's block). A handle from `createIndexerSourceHandle` is stale past `maxIndexerLagBlocks(chainId)`,
which allows more blocks on chains with fast ones.

The browser-safe event projection module lives in `packages/sdk/src/projection` (exported via
`@truth-post/sdk` and `@truth-post/sdk/projection`). Its pure core decodes protocol logs against the
generated ABI types in `@truth-post/sdk/abis`, orders logs deterministically by
`(blockNumber, logIndex)` with idempotent deduplication, folds events into deployment-scoped
datasets with exact `bigint` appeal-payout math, recomputes live 1-based queue positions for
non-mooted queued challenges per claim, and records per-deployment snapshot timestamps. Alongside that pure core, `readDeploymentEvents` provides the bounded `getLogs` and block-clock
RPC reader over a supplied viem client (used by the indexer follower and exported for browser-safe
callers). `readBlockClock` gives the timestamp and the block number contracts read in a block. On
Arbitrum that is an Ethereum number. Confidence is evaluated once, where a claim is read or projected,
against that number less the blocks of emergency stops; feeds and claim pages use the evaluated value. RPC reads, logs, heads and lag use
the chain's own number.

Module deadlines run on the protocol's clock, which stands still during an emergency stop. Confidence
counts no block between the start of a stop and its settlement, which can come after the stop expired. `packages/sdk/src/projection/protocol-clock.ts` derives both from the safeguards' and release directory's
events, because past state is often unavailable; direct-chain reads ask the safeguards contract.
`readSafeguards` reports pause, stop, deposit caps and how far that clock lies behind the calendar.

The direct-chain fallback lives in `packages/sdk/src/chain`: given a `DeploymentConfig` and a viem
public client, it rebuilds pools and claims from contract views and event queries, with no indexer.
Every call reads at one block height (head by default, fetched uncached), so the fields of a result
agree with each other unless a reorganization replaces that block during the call. Paged reads take an id range of at most `MAX_CHAIN_PAGE` ids, and event queries run from
the deployment block in windows of `LOG_WINDOW_BLOCKS`. Derived fields follow the contracts: the
confidence integral is evaluated at the read block, and a queued relevance round time is reported
only for a live claim, because the scheduler parks items that fall due outside `Live`. An appeal
level whose jury could not be drawn is final: the appealed score stands and its contributions are
refunds, from which fully funded positions bear what the draws cost. A withdrawal that a challenge interrupts reports the wait that will resume. Entitlement
reads take record ids from exported id functions that every read source shares, so sources yield
equal records; a
locked appeal contribution, which owes nothing yet, appears only as a payment, never as an
entitlement. Challenge, dispute and evidence records come from the challenge manager's views
rather than its events, so a dispute's phase is the arbitrator's at the read block even when no
event has recorded it. `evidenceForChallenge` is the one definition of which items a dispute's jurors
should see, including what the author added to the same claim revision before the challenge. `createChainSourceHandle` offers these reads to failover as a source of kind
`chain` whose freshness is the chain head; a pool record from it has no health, which summarizes
indexed history, and reads that need an indexer reject with `IndexerRequiredError`. Its claim
details take rounds, appeal chains and the confidence percentile from the event projection, folded
over the deployment's logs up to the block the views were read at. Its tests
deploy the protocol onto a fresh anvil from the contracts directory, configurable through
`TRUTH_POST_CONTRACTS_DIR`.

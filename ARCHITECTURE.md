# Architecture

Truth Post reference implementation: bonded news claims whose accuracy is settled by external
decentralized dispute resolution (DDR) and whose relevance is scored by drafted, staked curators.
The specification revisions it implements are pinned in the README.

This repository holds the interface, the local stack and the end-to-end tests, with a copy of the
two shared libraries. This file is the map; each part's invariants, boundary guarantees and
rationale are in the linked document.

## Parts

| Part | Location | Owns | Detail |
|---|---|---|---|
| Interface | `apps/web` | The reader, author, challenger, curator and sponsor product; readable without a wallet | [interface](docs/architecture/interface.md) |
| Local stack | `scripts`, `fixtures` | Orchestration of the chain, deployment, gateways, indexers and interface; the one definition of local ports and paths; the seeded synthetic scenario | [stack](docs/architecture/stack.md) |
| End-to-end tests | `e2e` | Browser journeys and the comparison of indexer answers with direct chain reads, against the local stack | [stack](docs/architecture/stack.md) |
| Content (copy) | `packages/content` | Canonical JSON, content identifiers, the policy and manifest schemas, linting, local gateways | [shared library](docs/architecture/shared-library.md) |
| Client library (copy) | `packages/sdk` | Contract bindings, chain reads, transaction preparation, the projection of chain events into the read model, and the single definition of feed eligibility and ranking | [shared library](docs/architecture/shared-library.md) |

## What talks to what

The interface and the local stack depend on the client library and on content. Packages import
one another by package name only. The interface never imports the stack: it reads a generated
runtime configuration file, so one build can read any deployment of the contract
version its bindings cover, through indexers of that version.

Two other repositories surround this one. The local stack builds and deploys the contracts from
a contracts checkout named by `TRUTH_POST_CONTRACTS_DIR`, where the pool policies and profiles
also live, and starts indexers from an indexer checkout named by `TRUTH_POST_INDEXER_DIR`. The
two libraries under `packages` originate in the indexer repository; `packages/shared-code.json`
records the origin commit and the tree of each copied package, and `scripts/shared-code.ts`
checks and renews the copy. They are committed copies, not a published package or a submodule, so that
this repository installs, type checks and builds without the other two, which only the local
stack and the suites driven through it need; the cost is that the code exists in two places,
which the record and its check bound: a change is made at the origin and copied here.

The chain holds all canonical protocol state. Content gateways hold documents addressed by the
hash recorded on chain. An indexer holds a disposable projection. Browser storage holds only the
reader's own local data, such as the theme choice, the wallet account in use, an unpublished claim and a
curator's encrypted ballot openings. The
local stack keeps its generated configuration and the records of the processes it supervises in
its runtime directory.

## Interface

`apps/web` is a single-page application. Reading needs no wallet and does not depend on the
action code; a wallet used before is taken up again without a prompt if the same
account is still in use there, on the right network. Actions are registered as extensions of the reading pages. The endpoints come from
the runtime configuration file; reading pages then take their data through the failover reader
and the verifying content client, and each result names its source. Action panels also check
their target and quote costs against the chain directly. The shell reads the newspaper an address
names, for the masthead and the newspaper's own pages. It also reads the pause, stop and
protocol time from the chain on every page, to announce them and to put deadlines on the calendar.
With a wallet connected, and while an up-to-date indexer and the chain answer, every page also names the votes its curator still owes.

Feed eligibility and ranking are computed by one function in the client library, from claims whose
confidence is already evaluated at the read block, so sources given the same chain state return the same feed. Single records fall back to direct chain reads
when no indexer is healthy; feed listings are indexer-only. After a transaction the interface
watches an indexer for a limited time and reads again if that reaches its block. Every fetched document is verified
against its identifier before use, from any gateway. A gateway can front a service that puts documents on
public IPFS, where the court's jurors read them; it then
refuses documents over `MAX_PUBLIC_DOCUMENT_BYTES`, which such services would store under another identifier. The evidence policy, claims, articles, evidence and challenge statements are plain text that jurors read. They carry their content as data
and are refused when the two disagree. Where a
public gateway is configured, the interface sends a challenge only after opening every document jurors need there. It refuses to publish
a claim without a quoted passage found in a record from an accepted source, where the pool's policy lets such a claim fail; the contracts do not.

## Local stack

`scripts` starts the local chain, deploys the contracts, runs two independent gateways, two
independent indexers and the interface, and seeds the synthetic scenario in `fixtures/scenario`.
Pointed at a deployment on another chain, it starts only the gateways, indexers and interface.
It is the only part that knows local ports and paths.

## Decisions

Choices for these parts are in `docs/decisions`, and the words the interface uses in
`docs/glossary.md`, generated from the interface's labels. The protocol documents (requirement
traceability, open questions, limitations) are kept with the contracts.

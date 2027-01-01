# Interface

Part of the [architecture map](../../ARCHITECTURE.md).

`apps/web` is a Vite single-page application. Its development and preview servers serve
`/runtime-config.json` from the file named by `TRUTH_POST_RUNTIME_CONFIG`, which the local stack
generates.
`apps/web/src/router` owns browser history: it matches the patterns in `apps/web/src/routes.ts`
and is the only code that touches `window.history`. `apps/web/src/shell/theme.ts` owns the
reader's light, dark or system theme choice, light until they pick another: it alone reads and writes it in
local storage and sets the document root's theme. `apps/web/src/styles/tokens.css` owns the palette of both
themes, the type scale and the ruled eye that divides pages. The woodcuts in `apps/web/src/assets` are masks, so
they print in the colour of the text around them; the town has a colour of its own in the palette. The site serves its
typeface itself, from `apps/web/public/fonts`, so a page asks no other host for its look.
`apps/web/src/shell/ShellContext.tsx` loads the deployment record once:
`useRead` goes through `readWithFailover` over the configured indexers and then, when the
deployment names an RPC endpoint, the chain itself; `useContent` goes through
the content client over the configured gateways, and each result names the source that answered.
`apps/web/src/App.tsx` composes them: no page renders until that record has loaded and validated;
otherwise the reader sees why and how the stack provides it. `NewspaperProvider` (`apps/web/src/shell/Newspaper.tsx`)
reads the newspaper an address names, in its path or its query, for the masthead, the browser's title, its lists of claims and its pages on
policies and on budget and curators; the pages of a claim and a round get it again with the claim. With no indexer
answering, a list of claims or a page on budget and curators says so instead of assembling a partial chain view. Documents are
fetched by the identifiers on the chain record; one that cannot be fetched and verified is
reported in place and never hides that record. The contracts only require a pool's policy
references to be non-empty, so the reader checks each against itself and against the fetched
document's version, and shows a contradicting document only as a contradiction, never as the
pool's policy. The system status page and a newspaper's page on budget and curators
probe every configured indexer and gateway on its own, outside failover, so a reader can see
which one is not answering.

`apps/web/src/shell/Safeguards.tsx` reads the pause, stop, deposit caps and protocol time from the
chain, again every minute, and announces them above every page. It also gives `Time` the distance between that clock and
the calendar, so a deadline ahead shows the date it falls on if no further stop follows;
`CalendarTime` shows the times a stop does not move, such as a court's. Without an RPC endpoint
neither the notices nor that correction appear.

`apps/web/src/actions/index.ts` registers wallet and transaction providers, pool creation,
authoring and curation routes, and contextual pool, claim, challenge, round and appeal panels
via `ActionExtension`. A shared dialog shows signer, network, costs
and consequences before upload or signature and tracks receipts across navigation. After a receipt it refreshes
the page, and once more if an indexer it watches gets to that block before a limited number of checks runs out.
`apps/web/src/actions/Votes.tsx` shows a connected curator, on every page, the votes due in all pools, or that no up-to-date indexer answered. It asks an indexer for
each pool, again and again; nothing reaches a curator who has the site closed except a calendar file they add.
The browser keeps what a reload would lose: local storage holds the wallet account in use, which
`apps/web/src/wallet/connect.ts` restores without a wallet prompt only if it is still the one in use, on the right network,
and the pool last chosen in `PoolPicker` (`apps/web/src/actions/Fields.tsx`); session storage holds the texts of an
unpublished claim (`apps/web/src/actions/Draft.tsx`), never its files.
Reading pages and actions both build on `apps/web/src/ui`, the shared accessible primitives; its
`ToastProvider` owns the transient notifications and their expiry.
A claim's page shows each piece of evidence as its author described it, with the text of a source kept on IPFS
if it is a plain text, Markdown or CSV file in UTF-8 (`apps/web/src/views/claim/EvidenceDocument.tsx`), always as plain text. Evidence submitted
after publication is opened only where its identifier matches the hash recorded with it on chain.
A form for evidence never proposes a source class, because jurors read it beside the evidence. It lists the classes that
`sourceClasses` or, before publication, `sourceClassesOfClaims` finds in the pool's documents and falls back to free text
where there are none to list; evidence filed later can also be in the filer's own words, with no source.
Article bodies fetched from gateways are untrusted: `apps/web/src/format/markdown.ts` parses a
small Markdown subset into a tree that React renders as elements, never as HTML, and keeps only
http, https and mailto links.

`packages/sdk/scripts/generate-abis.ts` checks source hashes against Foundry build metadata
before emitting application binary interfaces and enum ordinals in `@truth-post/sdk/abis`.
These and the hash schemas in `packages/sdk/src/write/hashSchema.generated.ts` are checked
in so the application builds without Solidity. The generators and drift test resolve the
contracts checkout from `TRUTH_POST_CONTRACTS_DIR` or the local default. A missing default
explicitly skips the comparison; a bad override or stale output fails the check.

The browser-safe `@truth-post/sdk` entry point exposes `packages/sdk/src/write` for live
contract quotes, typed call preparation and receipt decoding. Decoders accept events only from
the configured emitter: a mined transaction can still report a rejected payment. For direct
ledger collections the library matches ordered call arguments to receipt events, preserving
repeated entries and distinguishing silent skips from rejections and whole-call reversions.
The Curate page checks direct collection hashes without an indexer or wallet. It pairs each
historical result with the current balance and receiving address from the chain reader.
Anyone can retry an outstanding payment individually but cannot redirect it. A fee retry
collects the owner's current balance, which may include later earnings.
Mock arbitrator
calls and test-token minting require a development profile, the local chain identifier and
the corresponding adapter. Ordinary token approval does not require a faucet. Settling a dispute
the court left undecided past its deadline is open to either party on any court.

The ballot form verifies new and recovered openings against the network, engine and
curator locally. Commitment and leak hashes use the encoding generated from Solidity’s
`RelevanceHashes` library. The client
simulates the reviewed destination, value and data on the configured network before submission.
It then sets the gas limit itself: the estimate at the pending block plus a reserve within the block's
limit, because a change of stake costs more in a new Ethereum block than the estimate can show.
`apps/web/src/copy/refusal.ts` puts a contract's refusal into words.

`apps/web/src/copy` holds the words that more than one page or the [glossary](../glossary.md) needs: the labels of
buttons and sections, the names of pool parameters and the states of claims, rounds and appeals. Pages import them, so a
term is renamed in one place. They call a pool a newspaper; the contracts, the code and these documents keep "pool". `presentPath` in `apps/web/src/routes.ts`
turns an address from before that into the present one. `apps/web/scripts/render-glossary.ts` fills the glossary's source with the same exports and
refuses a name that is gone.

`apps/web/src/wallet` checks the signing account and network independently of reading. It uses
injected wallets or, only on a verified loopback development chain, the node's unlocked synthetic
accounts; no private keys enter the application. Connecting asks an injected wallet on another network to switch to the deployment's,
and to add it if switching fails for any reason but a refusal.

Actions derive from page state and the protocol time that contracts measure deadlines with. What a sponsor can take back is
read from the chain, since it follows from every round of the pool, and so are the deposits a curator has waiting. Actions check claim targets on chain and filing
quotes against client pricing; where the
pool's policy lets a claim without an accepted record fail, one is refused unless the text of such a record contains the
passage its author quotes (WEB-A7); contracts decide at inclusion. Pool packages and claim documents
are staged locally, checked against reviewed bytes and pinned by at least one gateway per
document before signing. Where the deployment names a public gateway, a challenge is signed only after that
gateway served the policy, the claim, its article, the current revision's evidence
kept on IPFS and the new evidence, since jurors read them there. Before requesting a commitment signature, the browser stores the
encrypted opening in IndexedDB by deployment, round, signer and commitment. For sealed leak
registrations the same store saves and verifies the reporter’s random nonce before review,
keyed by deployment, round, accused curator and seal. Neither the store nor the nonce backup
includes the other curator’s opening; proof requires it again. Registration is offered
only in the commit phase; opening a registered seal stays available until the proof cutoff. The key lives beside the
ciphertext and is usable by same-origin code; recovery after storage loss needs a separate
[passphrase-protected backup](../decisions/actions.md).

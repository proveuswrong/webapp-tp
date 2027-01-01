import {
	type createContractReads,
	type Pool,
	prepareActivateStake,
	prepareApprove,
	prepareClaimRewards,
	prepareDeposit,
	prepareExit,
	prepareMint,
	prepareSetAppealReceivingAddress,
	prepareSetFeeReceivingAddress,
	prepareWithdraw,
} from "@truth-post/sdk";
import { contracts } from "@truth-post/sdk/abis";
import { useState } from "react";
import { type Address, formatUnits, isAddressEqual } from "viem";
import {
	ACTIVATE_STAKE,
	APPEAL_RECEIVING_ADDRESS,
	APPROVE_AMOUNT,
	APPROVED_FOR_STAKING,
	ASSIGNMENTS,
	COLLECT_TOKEN_REWARD,
	CURATE,
	CURATOR_PAY_RECEIVING_ADDRESS,
	DEPOSIT_STAKE,
	LOCKED,
	TICKETS,
	UNLOCKED,
	WAITING_STAKE,
	WITHDRAW_ALL_STAKE,
	WITHDRAW_STAKE,
} from "../copy/labels.ts";
import {
	MISSED_REVEAL_COST,
	NEW_TOKENS_RULE,
	NO_MESSAGES_SENT,
	SHARING_WITHOUT_SCORE,
} from "../copy/round.ts";
import { UTILITY_TOKEN_DECIMALS } from "../copy/score.ts";
import { formatDuration } from "../format/time.ts";
import { roundPath } from "../routes.ts";
import { Link, useRead, useShell } from "../shell/index.ts";
import {
	Button,
	DefinitionList,
	EthAmount,
	Hash,
	Notice,
	Section,
	Time,
	TokenAmount,
	Woodcut,
} from "../ui/index.ts";
import { useWallet } from "../wallet/Wallet.tsx";
import { AccuracyCredit } from "./Accuracy.tsx";
import { tokens } from "./amounts.ts";
import { Input, PoolPicker } from "./Fields.tsx";
import { address, fieldNames, positive, problem, value } from "./input.ts";
import { Payment, PaymentLookup } from "./Payments.tsx";
import { Action, useActions, useContract } from "./Transaction.tsx";

const formNames = fieldNames("receiver");
const shown = (amount: bigint | undefined) =>
	amount === undefined ? "Unavailable" : <TokenAmount amount={amount} />;

export const curatePath = "/curate";
export function CuratePage({ query }: { query: URLSearchParams }) {
	const { account, restoring, choose } = useWallet();
	return (
		<div className="desk">
			<header className="page-header">
				<Woodcut name="magnifier" />
				<h1>{CURATE}</h1>
				<p className="dek">
					Stake tokens in a newspaper to be drawn for its juries, which score
					how relevant a claim is. Every seat you are drawn for requires a
					commitment and a reveal. Curator pay comes in ETH, separately from
					token rewards.
				</p>
			</header>
			{account ? (
				<div key={account}>
					<PoolPicker query={query}>
						{(pool) => <Staking account={account} pool={pool} />}
					</PoolPicker>
					<Section title="Collection and receiving addresses">
						<p>
							Curator pay and appeal refunds or payouts have separate receiving
							addresses, each for all newspapers. Each defaults to your own
							wallet. Changing one does not change the other.
						</p>
						<Payment member={{ owner: account }} />
						<Receiver owner={account} kind="fee" />
						<Receiver owner={account} kind="appeal" />
						<AccuracyCredit />
					</Section>
				</div>
			) : restoring ? (
				<p role="status">Reconnecting your wallet…</p>
			) : (
				<Button onClick={choose}>
					Connect wallet to see assignments and manage stake
				</Button>
			)}
			<PaymentLookup />
		</div>
	);
}

function SeatTerms({ pool }: { pool: Pool }) {
	const { seatSize, leakSlashMultiplier, ethFeePerSeatWei } =
		pool.relevanceParams;
	return (
		<>
			<p>
				Each seat whose vote you commit and reveal on time earns{" "}
				<EthAmount wei={ethFeePerSeatWei} /> if the jury reaches a score. It
				locks <TokenAmount amount={seatSize} />. {MISSED_REVEAL_COST} If your
				vote is far from the score the last jury issues, you lose part or all of
				it to the curators who came close. If nobody did, the newspaper keeps
				it. {NEW_TOKENS_RULE} {SHARING_WITHOUT_SCORE}
			</p>
			<p>
				If the jury reaches a score, the lock returns only after all appeals
				have ended, which has no time limit. If too few votes are revealed,
				those who revealed theirs get their locks back when the seats are
				settled.
			</p>
			<p>
				If someone proves that you shared your vote early, you can lose up to{" "}
				{leakSlashMultiplier} times the stake of your seats, first from what is
				unlocked and then from this round's lock, and your pay goes to whoever
				reported it.
			</p>
		</>
	);
}

type WaitingDeposits = Awaited<
	ReturnType<ReturnType<typeof createContractReads>["waitingDeposits"]>
>;
const total = (deposits: WaitingDeposits) =>
	deposits.reduce((sum, { amount }) => sum + amount, 0n);

function WaitingStake({
	pool,
	account,
	waiting,
}: {
	pool: Pool;
	account: Address;
	waiting: WaitingDeposits;
}) {
	const { now } = useActions();
	const due = waiting.filter(
		({ countsFrom }) => now !== undefined && now >= countsFrom,
	);
	const amountsByTime = new Map<bigint, bigint>();
	for (const { amount, countsFrom } of waiting)
		amountsByTime.set(
			countsFrom,
			(amountsByTime.get(countsFrom) ?? 0n) + amount,
		);
	return (
		<>
			<ul>
				{[...amountsByTime].map(([countsFrom, amount]) => (
					<li key={String(countsFrom)}>
						<TokenAmount amount={amount} /> can be activated from{" "}
						<Time seconds={countsFrom} />
					</li>
				))}
			</ul>
			{due.length > 0 && (
				<Action
					label={ACTIVATE_STAKE}
					primary
					build={({ deployment }) => ({
						call: prepareActivateStake({
							deployment,
							poolId: pool.poolId,
							curator: account,
							maxDeposits: BigInt(due.length),
						}),
						review: (
							<p>
								Let <TokenAmount amount={total(due)} /> count in {pool.name}.
								Rounds scheduled from then on can draw you if it completes a
								seat’s worth of stake.
							</p>
						),
						result:
							"Your stake counts now. Every whole seat’s worth of it gives you a ticket.",
					})}
				/>
			)}
		</>
	);
}

function Staking({ pool, account }: { pool: Pool; account: Address }) {
	const { config } = useShell();
	const { development } = useWallet();
	const { poolId } = pool;
	const { seatSize } = pool.relevanceParams;
	const [quantity, setQuantity] = useState(
		formatUnits(seatSize, UTILITY_TOKEN_DECIMALS),
	);
	const entered = () => {
		if (!balances?.data)
			throw new Error(balances?.error ?? "The token has not been read yet.");
		return tokens(quantity);
	};
	const amount = () => positive(entered());
	const view = useRead(
		(source) => source.getCurator(poolId, account, config.deploymentId),
		[poolId, account, config.deploymentId],
	);
	const balances = useContract(
		`${poolId}:${account}`,
		async (reads, client) => {
			const decimals = await client.readContract({
				address: config.addresses.utilityToken,
				abi: contracts.utilityToken,
				functionName: "decimals",
			});
			if (decimals !== UTILITY_TOKEN_DECIMALS)
				throw new Error(
					`This token has ${decimals} decimal places, but this site expects ${UTILITY_TOKEN_DECIMALS}. Amounts here would be wrong, so staking is off.`,
				);
			const [wallet, allowance, reward, waiting, waitSeconds] =
				await Promise.all([
					reads.balanceOf(account),
					reads.allowance(account, config.addresses.stakeLedger),
					reads.rewardBalance(poolId, account),
					reads.waitingDeposits(poolId, account),
					reads.stakeWaitSeconds(),
				]);
			return { wallet, allowance, reward, waiting, waitSeconds };
		},
	);
	const curator =
		view.state === "ok" &&
		isAddressEqual(view.data.curator, account) &&
		view.data.poolId === poolId
			? view.data
			: undefined;
	const stake = curator?.stake;
	const waiting = balances?.data?.waiting;
	const exitBlocked = Boolean(stake?.lockedTokens);
	return (
		<div className="stack">
			<Section title="Your stake">
				<p>
					{pool.name} · <Hash full value={account} />
				</p>
				{view.state === "error" && <p role="alert">{problem(view.error)}</p>}
				{balances?.error && <p role="alert">{balances.error}</p>}
				<p>
					Every <TokenAmount amount={seatSize} /> you stake gives one ticket in
					the draw for jury seats. A seat needs that much unlocked stake when
					its jury is drawn. New stake first waits
					{balances?.data && ` ${formatDuration(balances.data.waitSeconds)}`},
					and then counts once you or anyone else activates it.
				</p>
				<Notice title="You can be drawn at any time" tone="caution">
					<p>
						While you have enough unlocked stake here for a seat, any round that
						is scheduled can draw you, also the larger jury of an appeal. You
						then have {formatDuration(pool.relevanceParams.commitWindowSeconds)}{" "}
						to commit a vote and{" "}
						{formatDuration(pool.relevanceParams.revealWindowSeconds)} more to
						reveal it. {NO_MESSAGES_SENT} It shows your seats only while it is
						open and your wallet is connected, so come back often enough.
						Withdraw your stake if you cannot.
					</p>
				</Notice>
				<Notice title="What you can earn and lose" tone="caution">
					<SeatTerms pool={pool} />
				</Notice>
				<DefinitionList
					items={[
						{
							term: "In wallet",
							detail: shown(balances?.data?.wallet),
						},
						{
							term: APPROVED_FOR_STAKING,
							detail: shown(balances?.data?.allowance),
						},
						{
							term: "Status",
							detail: curator ? (stake?.status ?? "No deposit") : "Unavailable",
						},
						{
							term: "Deposited",
							detail: shown(curator && (stake?.depositedTokens ?? 0n)),
						},
						{
							term: TICKETS,
							detail: curator ? String(stake?.seatCount ?? 0n) : "Unavailable",
						},
						{
							term: LOCKED,
							detail: shown(curator && (stake?.lockedTokens ?? 0n)),
						},
						{
							term: UNLOCKED,
							detail: shown(curator && (stake?.availableTokens ?? 0n)),
						},
						{
							term: WAITING_STAKE,
							detail: shown(waiting && total(waiting)),
						},
						{
							term: "Token reward to collect",
							detail: shown(balances?.data?.reward),
						},
					]}
				/>
				<Input
					label="Amount (tokens)"
					inputMode="decimal"
					value={quantity}
					onChange={(e) => setQuantity(e.currentTarget.value)}
					hint="This amount applies to minting, approval, deposit and withdrawal."
				/>
				{waiting && waiting.length > 0 && (
					<WaitingStake pool={pool} account={account} waiting={waiting} />
				)}
				{development && config.developmentAdapters.utilityToken && (
					<Notice
						tone="caution"
						title="Synthetic token faucet · test funds only"
					>
						<Action
							label="Mint test tokens"
							build={({ deployment }) => ({
								call: prepareMint({
									deployment,
									to: account,
									amount: amount(),
								}),
								review: (
									<p>
										Create <TokenAmount amount={amount()} /> for testing in your
										local account. These are not real funds and are not staked
										yet.
									</p>
								),
								result:
									"Test tokens minted. Approve the staking ledger before depositing.",
							})}
						/>
					</Notice>
				)}
				<div className="cluster">
					<Action
						label={APPROVE_AMOUNT}
						build={({ deployment }) => ({
							call: prepareApprove({
								deployment,
								spender: deployment.addresses.stakeLedger,
								amount: entered(),
							}),
							review: (
								<p>
									Replace the allowance for{" "}
									<Hash full value={deployment.addresses.stakeLedger} /> with{" "}
									<TokenAmount amount={entered()} />. This shared ledger may
									pull that amount for deposits in any newspaper. Approval alone
									creates no tickets. Set zero to revoke.
								</p>
							),
							result: `Allowance updated. ${DEPOSIT_STAKE} separately.`,
						})}
					/>
					<Action
						label={DEPOSIT_STAKE}
						primary
						build={({ deployment }) => ({
							call: prepareDeposit({ deployment, poolId, amount: amount() }),
							review: (
								<>
									<p>
										Deposit <TokenAmount amount={amount()} /> in {pool.name}.
									</p>
									<SeatTerms pool={pool} />
								</>
							),
							result:
								"Tokens deposited. They wait now: come back to activate them when they have waited long enough. Until then you can withdraw them.",
						})}
					/>
					<Action
						label={WITHDRAW_STAKE}
						build={({ deployment }) => ({
							call: prepareWithdraw({ deployment, poolId, amount: amount() }),
							review: (
								<p>
									Return <TokenAmount amount={amount()} /> of unlocked stake
									from {pool.name} to your wallet. This may reduce your ticket
									count. Outstanding locks remain.
								</p>
							),
							result: "Unlocked tokens returned.",
						})}
					/>
					{stake?.status === "Active" && (
						<Action
							label={WITHDRAW_ALL_STAKE}
							disabled={exitBlocked}
							build={({ deployment }) => ({
								call: prepareExit({ deployment, poolId }),
								review: (
									<p>
										Withdraw your whole stake
										{balances?.data ? (
											<>
												, currently{" "}
												<TokenAmount amount={stake.availableTokens} />
											</>
										) : null}
										, and give up these tickets in {pool.name}. You must deposit
										again to be drawn. Collect rewards separately.
									</p>
								),
								result:
									"Your whole stake is in your wallet. This newspaper can no longer draw you.",
							})}
						/>
					)}
					<Action
						label={COLLECT_TOKEN_REWARD}
						disabled={!balances?.data?.reward}
						build={({ deployment }) => ({
							call: prepareClaimRewards({ deployment, poolId }),
							review: (
								<p>
									Send all earned token rewards from {pool.name}, currently{" "}
									<TokenAmount amount={balances?.data?.reward ?? 0n} />, to your
									own wallet, not an ETH receiving address.
								</p>
							),
							result: "Token rewards collected.",
						})}
					/>
				</div>
				{exitBlocked && (
					<p>You can withdraw all stake once no seat locks any of it.</p>
				)}
			</Section>
			<Section title={ASSIGNMENTS}>
				{!curator ? (
					<p>Assignments unavailable until the indexer responds.</p>
				) : (
					<>
						{!curator.activeAssignments.length && (
							<p>No active assignments in this newspaper.</p>
						)}
						{curator.activeAssignments.map((a) => (
							<p key={String(a.roundId)}>
								<Link to={roundPath(poolId, a.claimId, a.roundId)}>
									Round #{String(a.roundId)} · Claim #{String(a.claimId)},
									revision {a.revision}
								</Link>{" "}
								· {a.seats} seat(s) ·{" "}
								{a.hasRevealed
									? "Revealed"
									: a.hasCommitted
										? "Committed"
										: a.status}
								<br />
								Commit before <Time seconds={a.commitClosesAt} /> · Reveal
								before <Time seconds={a.revealClosesAt} />
							</p>
						))}
						{curator.pastRoundIds.length > 0 && (
							<details>
								<summary>
									Past assignments ({curator.pastRoundIds.length})
								</summary>
								{curator.pastRoundIds.map((roundId) => (
									<PastAssignment
										key={String(roundId)}
										poolId={poolId}
										roundId={roundId}
									/>
								))}
							</details>
						)}
					</>
				)}
			</Section>
		</div>
	);
}

function PastAssignment({
	poolId,
	roundId,
}: {
	poolId: bigint;
	roundId: bigint;
}) {
	const { config } = useShell();
	const state = useRead(
		(source) => source.getRound(poolId, roundId, config.deploymentId),
		[poolId, roundId, config.deploymentId],
	);
	if (state.state !== "ok" || !state.data)
		return (
			<p>
				Round #{String(roundId)} ·{" "}
				{state.state === "loading" ? "Loading…" : "Unavailable"}
			</p>
		);
	return (
		<p>
			<Link to={roundPath(poolId, state.data.claimId, roundId)}>
				Round #{String(roundId)} · {state.data.status} · View settlement
			</Link>
		</p>
	);
}

function Receiver({ owner, kind }: { owner: Address; kind: "fee" | "appeal" }) {
	const isFee = kind === "fee";
	const name = isFee ? CURATOR_PAY_RECEIVING_ADDRESS : APPEAL_RECEIVING_ADDRESS;
	const state = useContract(owner, (reads) =>
		isFee
			? reads.feeReceivingAddress(owner)
			: reads.appealReceivingAddress(owner),
	);
	return (
		<Action
			label={`Set ${name.toLowerCase()}`}
			build={({ deployment, data }) => {
				const receiver = address(value(data, formNames.receiver));
				return {
					call: isFee
						? prepareSetFeeReceivingAddress({ deployment, receiver })
						: prepareSetAppealReceivingAddress({ deployment, receiver }),
					review: (
						<p>
							Route all uncollected and future{" "}
							{isFee ? "curator pay" : "appeal refunds and payouts"} to{" "}
							<Hash full value={receiver} />. Anyone can trigger payment to this
							address. You can change it later but cannot recover funds already
							sent.
						</p>
					),
					result: "Receiving address updated.",
				};
			}}
		>
			<Input
				label={name}
				identifier
				name={formNames.receiver}
				key={String(state?.data)}
				defaultValue={String(state?.data ?? "")}
				hint="Enter your own address to restore the default."
			/>
			{state?.error && <p role="alert">{state.error}</p>}
		</Action>
	);
}

import {
	prepareComplete,
	prepareDraft,
	prepareProcessDue,
	prepareRetryJury,
	prepareSettleCommittee,
	prepareSettleSeats,
	prepareWake,
	type RelevanceRound,
	roundResult,
} from "@truth-post/sdk";
import { isAddressEqual } from "viem";
import {
	DRAW_JURY,
	ISSUE_SCORE,
	RETRY_APPEAL_JURY,
	RETURN_TO_ROUND_ORDER,
	SCHEDULE_DUE_ROUND,
	SETTLE_JURY,
	SETTLE_SEATS,
	TOKEN_REWARD,
} from "../copy/labels.ts";
import { RANDOM_NUMBER_MISSING } from "../copy/refusal.ts";
import {
	MISSED_REVEAL_LOSS,
	MISSED_REVEAL_RULE,
	QUORUM,
	SHARED_STAKE_RULE,
	SHARING_WITHOUT_SCORE,
} from "../copy/round.ts";
import { claimPath, roundPath } from "../routes.ts";
import { Link, type SlotProps } from "../shell/index.ts";
import {
	EthAmount,
	Hash,
	RoundCost,
	Section,
	Time,
	TokenAmount,
} from "../ui/index.ts";
import { useWallet } from "../wallet/Wallet.tsx";
import { LeakReport } from "./Leaks.tsx";
import { Payment } from "./Payments.tsx";
import { Action, useActions, useContract } from "./Transaction.tsx";
import { Voting } from "./Voting.tsx";
import { roundStep } from "./windows.ts";

const outcome =
	(deployment: Parameters<typeof roundResult>[0]) =>
	(receipt: Parameters<typeof roundResult>[1]) => {
		const event = roundResult(deployment, receipt);
		switch (event?.eventName) {
			case "RoundOpened": {
				const { poolId, itemId, roundId } = event.args;
				return (
					<p>
						<Link to={roundPath(poolId, itemId, roundId)}>
							Round #{String(roundId)}
						</Link>{" "}
						scheduled. Its jury can be drawn once the random number has arrived.
					</p>
				);
			}
			case "RoundDrafted":
				return (
					<p>
						{String(event.args.drawnSeats)} seats drawn. Check your assignment
						and commit before <Time seconds={event.args.commitDeadline} />.
					</p>
				);
			case "DrawContinues":
				return (
					<p>
						{String(event.args.drawnSeats)} seats drawn so far. This jury is too
						large for one step: use {DRAW_JURY} again until it is complete.
					</p>
				);
			case "RoundCancelled":
				return (
					<p>
						The round was cancelled without a score. Its page shows the reason
						and which seats are left to settle.
					</p>
				);
			case "RulingIssued":
				return (
					<p>
						The jury issued its score with {String(event.args.validSeats)} valid
						seats. <EthAmount wei={event.args.feeWei} /> in curator pay earned.
						{SETTLE_SEATS} next.
					</p>
				);
			case "CommitteeSettled":
				return <p>The jury is fully settled.</p>;
			default:
				return (
					<p>
						No change of round status was logged. Refresh to check whether more
						work remains.
					</p>
				);
		}
	};

const queueBatch = 1n;
const noRetry = 0n;

export function RequeueClaim({ detail }: SlotProps["claim.actions"]) {
	const { poolId, claimId } = detail.claim;
	const state = useContract(`wake:${poolId}:${claimId}`, (reads) =>
		reads.canWake(poolId, claimId),
	);
	if (state?.error)
		return <p role="alert">Cannot check claim eligibility. {state.error}</p>;
	if (!state?.data) return null;
	return (
		<Section title="Claim eligibility" level={3}>
			<Action
				label={RETURN_TO_ROUND_ORDER}
				build={({ deployment }) => ({
					call: prepareWake({ deployment, poolId, itemId: claimId }),
					review: (
						<p>
							Return claim #{String(claimId)} to the round order at its original
							due time if it is still eligible. This reserves no curator pay. An
							appeal hold can delay the next round.
						</p>
					),
					result:
						"Eligibility checked. If still eligible, the claim is back in the round order.",
				})}
			/>
		</Section>
	);
}

export function Schedule({ pool }: SlotProps["pool.actions"]) {
	const { poolId } = pool;
	const { now } = useActions();
	const state = useContract(`schedule:${poolId}`, (reads) =>
		reads.dueHead(poolId),
	);
	if (state?.error)
		return <p role="alert">Cannot check the round order. {state.error}</p>;
	if (!state?.data || now === undefined) return null;
	const [exists, itemId, at] = state.data;
	if (!exists) return null;
	return (
		<Section title="Ordinary rounds" level={3}>
			<p>
				Next in {pool.name}:{" "}
				<Link to={claimPath(poolId, itemId)}>claim #{String(itemId)}</Link>, due{" "}
				<Time seconds={at} />.
			</p>
			{now >= at && (
				<Action
					label={SCHEDULE_DUE_ROUND}
					build={({ deployment }) => ({
						call: prepareProcessDue({
							deployment,
							poolId,
							maxItems: queueBatch,
						}),
						review: (
							<p>
								Process up to {String(queueBatch)} claim(s) at the front of{" "}
								{pool.name}’s round order at inclusion, currently claim #
								{String(itemId)}. An eligible claim reserves from the
								newspaper’s budget{" "}
								<RoundCost reserveWei={pool.roundReserveWei} />. If the budget
								falls short, ordinary rounds pause until a top-up covers it.
								Later claims cannot skip ahead. Ineligible or held claims can be
								deferred.
							</p>
						),
						result: outcome(deployment),
					})}
				/>
			)}
		</Section>
	);
}

function Retry({ round }: { round: RelevanceRound }) {
	const { roundId } = round;
	const { now } = useActions();
	const state = useContract(`retry:${roundId}`, async (reads) => {
		const { juryId } = await reads.round(roundId);
		const [current, at] = await Promise.all([
			reads.currentAttempt(juryId),
			reads.retryAvailableAt(juryId),
		]);
		return { juryId, current, at };
	});
	if (state?.error) return <p role="alert">{state.error}</p>;
	if (!state?.data || state.data.current !== roundId || now === undefined)
		return null;
	const { juryId, at } = state.data;
	if (at === noRetry) return null;
	if (now < at)
		return (
			<p>
				Jury retry available from <Time seconds={at} />.
			</p>
		);
	return (
		<Action
			label={RETRY_APPEAL_JURY}
			build={({ deployment }) => ({
				call: prepareRetryJury({ deployment, juryId }),
				review: (
					<p>
						Schedule a new round for jury #{String(juryId)}. The contributions
						and the reserve for curator pay stay locked. A fresh snapshot
						determines the next draw.
					</p>
				),
				result: outcome(deployment),
			})}
		/>
	);
}

const settlementBatch = 12;
function Settlement({ round }: { round: RelevanceRound }) {
	const { roundId, settlements, draftedCurators } = round;
	const { account } = useWallet();
	const issued = round.status === "Finalized";
	const reference = useContract(`committee:${roundId}`, async (reads) => {
		const { committeeCursor, committeeDone } = await reads.round(roundId);
		const [final, referenceId] = issued
			? await reads.committeeReference(roundId)
			: [true];
		return { final, referenceId, committeeCursor, committeeDone };
	});
	const sharingRule = issued ? SHARED_STAKE_RULE : SHARING_WITHOUT_SCORE;
	const settled = new Set(settlements.map((s) => s.curator.toLowerCase()));
	const pending = draftedCurators
		.map((s) => s.curator)
		.filter((curator) => !settled.has(curator.toLowerCase()))
		.slice(0, settlementBatch);
	const { final, referenceId, committeeDone, committeeCursor } =
		reference?.data ?? {};
	return (
		<div className="stack">
			{!issued && round.isAppeal && <Retry round={round} />}
			{!committeeDone && pending.length > 0 && (
				<Action
					label={SETTLE_SEATS}
					build={({ deployment }) => ({
						call: prepareSettleSeats({
							deployment,
							roundId,
							curators: pending,
						}),
						review: (
							<>
								<p>
									Round #{String(roundId)} · Settle up to {pending.length}{" "}
									curators. {MISSED_REVEAL_LOSS} {sharingRule} Proven leak
									penalties go to the winning reporters.
								</p>
								<p>
									{issued
										? "Curators who revealed on time earn curator pay, which goes to the reporter where a leak was proved. Their locks remain until the jury is settled."
										: "No score and no curator pay. Curators who revealed on time get their remaining locks back."}
								</p>
							</>
						),
						result:
							"The selected seats were processed. Continue with any remaining curators.",
					})}
				/>
			)}
			{reference?.error && (
				<p role="alert">Cannot verify chain finality. {reference.error}</p>
			)}
			{final === false && (
				<p>
					Coherence penalties and rewards wait until the appeal chain is final.
				</p>
			)}
			{committeeDone && (
				<p>The jury is settled: grading and distribution are complete.</p>
			)}
			{final && !committeeDone && (
				<>
					<p>
						Grading and distribution entries processed:{" "}
						{String(committeeCursor)}.
					</p>
					<Action
						label={SETTLE_JURY}
						build={({ deployment }) => ({
							call: prepareSettleCommittee({
								deployment,
								roundId,
								maxCurators: BigInt(settlementBatch),
							}),
							review: (
								<p>
									{referenceId === undefined
										? `Round #${roundId} reached no score, so nobody is graded.`
										: `Grade round #${roundId} against reference round #${referenceId}. Distance penalties can consume the entire remaining lock.`}{" "}
									Unsettled seats settle first. A second pass shares out the
									lost stake by seat weight. {sharingRule} The newspaper keeps
									the rounding residue, or everything if nobody qualifies.
									Process up to {settlementBatch} entries now.
								</p>
							),
							result: outcome(deployment),
						})}
					/>
				</>
			)}
			{settlements.length > 0 && (
				<details>
					<summary>Curator outcomes ({settlements.length})</summary>
					<p>Curator pay comes in ETH, apart from what happens to the stake.</p>
					{settlements.map((s) => (
						<div key={s.curator}>
							<Hash value={s.curator} full />
							<p>
								Curator pay: <EthAmount wei={s.ethFeeWei} />
								{s.ethFeeWei > 0n && (
									<>
										{" "}
										to <Hash value={s.feeRecipient} />
									</>
								)}
							</p>
							<p>
								Lost for not revealing a vote:{" "}
								<TokenAmount amount={s.nonParticipationSlashedTokens} /> · for a
								leak: <TokenAmount amount={s.leakConfiscatedTokens} /> · for
								distance from the score:{" "}
								<TokenAmount amount={s.distanceSlashedTokens} /> · Returned:{" "}
								<TokenAmount amount={s.returnedTokens} /> · {TOKEN_REWARD}:{" "}
								<TokenAmount amount={s.tokenReward} />
							</p>
						</div>
					))}
				</details>
			)}
			{account && <Payment member={{ owner: account }} />}
		</div>
	);
}

function JuryDraw({
	round: { roundId },
	seatSize,
}: {
	round: RelevanceRound;
	seatSize: bigint;
}) {
	const draw = useContract(`draw:${roundId}`, async (reads) => {
		const [{ timetable }, [randomNumberArrived]] = await Promise.all([
			reads.round(roundId),
			reads.randomnessOf(roundId),
		]);
		return { deadline: timetable.randomnessDeadline, randomNumberArrived };
	});
	return (
		<>
			{draw?.data && (
				<p>
					{!draw.data.randomNumberArrived && `${RANDOM_NUMBER_MISSING} `}A draw
					that starts at or after <Time seconds={draw.data.deadline} /> cancels
					this round.
				</p>
			)}
			<Action
				label={DRAW_JURY}
				build={({ deployment }) => ({
					call: prepareDraft({ deployment, roundId }),
					review: (
						<p>
							Round #{String(roundId)} · Each drawn seat locks{" "}
							<TokenAmount amount={seatSize} />. {MISSED_REVEAL_RULE} If the
							draw finds too little unlocked stake, the round is cancelled.
						</p>
					),
					result: outcome(deployment),
				})}
			/>
		</>
	);
}

export function RoundActions(props: SlotProps["round.actions"]) {
	const {
		round,
		detail: { pool },
	} = props;
	const { roundId } = round;
	const { account } = useWallet();
	const { now } = useActions();
	if (now === undefined)
		return <p role="status">Round controls need a live chain clock.</p>;
	const phase = roundStep(round, now);
	const seat =
		account &&
		round.draftedCurators.find((s) => isAddressEqual(s.curator, account));
	const policy = pool.relevanceParams;
	return (
		<Section title="Round actions">
			{phase === "draft" ? (
				<JuryDraw round={round} seatSize={policy.seatSize} />
			) : phase === "issue" ? (
				<Action
					label={ISSUE_SCORE}
					build={({ deployment }) => ({
						call: prepareComplete({ deployment, roundId }),
						review: (
							<p>
								Complete round #{String(roundId)}. With {QUORUM} of drawn seats
								valid, the jury issues a score and valid reveals earn{" "}
								<EthAmount wei={policy.ethFeePerSeatWei} /> per seat, unless a
								proven leak redirects that pay to the reporter. Otherwise the
								round is cancelled without pay. Non-participation still costs
								the remaining lock.
							</p>
						),
						result: outcome(deployment),
					})}
				/>
			) : phase === "finished" ? (
				<Settlement round={round} />
			) : phase === "returned" ? (
				<>
					<p>No vote took place. There are no seats to settle.</p>
					{round.isAppeal && <Retry round={round} />}
				</>
			) : (
				<>
					{phase === "proof" ? (
						<p>
							Reporting has closed. Registered reports can still be proved until{" "}
							<Time seconds={round.proofClosesAt} />.
						</p>
					) : seat && account ? (
						<>
							<p>
								{seat.seats} assigned seats · initial lock{" "}
								<TokenAmount amount={seat.weight} />. Distance from the final
								score may cost up to the remaining lock. {SHARED_STAKE_RULE}
							</p>
							<Voting
								key={`${roundId}:${account}`}
								round={round}
								account={account}
								phase={phase}
							/>
						</>
					) : (
						<p>
							{account
								? "This account was not drawn for this jury."
								: "Connect the wallet of a curator on this jury to commit or reveal."}
						</p>
					)}
					<LeakReport {...props} registrationOpen={phase === "commit"} />
				</>
			)}
		</Section>
	);
}

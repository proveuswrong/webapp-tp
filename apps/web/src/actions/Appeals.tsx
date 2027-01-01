import {
	type AppealLevel,
	type AppealPosition,
	fundingResult,
	prepareCommitAppealJury,
	prepareFund,
	prepareRecordOutcome,
	prepareSettleLevel,
} from "@truth-post/sdk";
import { formatEther, formatUnits } from "viem";
import {
	CONTRIBUTE,
	FUNDING_TARGET,
	PROPOSE_SCORE,
	PROPOSED_SCORE,
	RECORD_APPEAL_OUTCOME,
	SCHEDULE_APPEAL_JURY,
	SETTLE_APPEAL_LEVEL,
} from "../copy/labels.ts";
import type { SlotProps } from "../shell/index.ts";
import { DefinitionList, EthAmount, Notice, Time } from "../ui/index.ts";
import { contribution, ether, proposal, proposalDigits } from "./amounts.ts";
import { Input } from "./Fields.tsx";
import { fieldNames, positive, value } from "./input.ts";
import { Payment } from "./Payments.tsx";
import { Action, useActions, useContract } from "./Transaction.tsx";
import { appealStep } from "./windows.ts";

const formNames = fieldNames("score", "amount");
const missingPositionId = 0n;
const unrepresentableTarget = 0n;

function display(score: number) {
	return formatUnits(BigInt(score), proposalDigits);
}

function Funding({
	level,
	position,
}: {
	level: AppealLevel;
	position?: AppealPosition;
}) {
	const { levelId, positionTargetWei: target } = level;
	const terms = useContract(
		position ? undefined : `terms:${levelId}`,
		(reads) => reads.level(levelId),
	);
	return (
		<Action
			label={position ? CONTRIBUTE : PROPOSE_SCORE}
			build={async ({ deployment, data, reads, account }) => {
				const proposalHundredths =
					position?.proposedScoreHundredths ??
					proposal(value(data, formNames.score));
				const [positionId, current] = await Promise.all([
					reads.positionOf(levelId, proposalHundredths),
					reads.level(levelId),
				]);
				if (
					current.positionTargetWei !== target ||
					current.referencedRoundId !== level.referencedRoundId
				)
					throw new Error(
						"The displayed appeal differs from the contract. Refresh and review the score again.",
					);
				if (!position && positionId !== missingPositionId)
					throw new Error(
						"This score is already proposed. Contribute to it instead.",
					);
				if (position && position.positionId !== positionId)
					throw new Error(
						"This proposed score differs from the contract. Refresh before contributing.",
					);
				const funded = position
					? (await reads.position(positionId)).fundedWei
					: 0n;
				if (funded >= target)
					throw new Error("This proposed score is already fully funded.");
				const amount = ether(value(data, formNames.amount));
				positive(amount);
				if (!position && amount < current.minFirstContributionWei)
					throw new Error(
						`A newly proposed score needs a first contribution of at least ${formatEther(current.minFirstContributionWei)} ETH.`,
					);
				const { accepted, excess } = contribution(target, funded, amount);
				return {
					call: prepareFund({
						deployment,
						levelId,
						proposalHundredths,
						value: amount,
					}),
					review: (
						<>
							<p>
								Round #{String(current.referencedRoundId)} · Level {level.level}{" "}
								· {PROPOSED_SCORE} {display(proposalHundredths)}. A proposed
								score is public and cannot be removed.
							</p>
							<DefinitionList
								compact
								items={[
									{
										term: FUNDING_TARGET,
										detail: <EthAmount wei={target} />,
									},
									{
										term: "Already funded",
										detail: <EthAmount wei={funded} />,
									},
									{
										term: "Expected acceptance",
										detail: <EthAmount wei={accepted} />,
									},
									{
										term: "Excess returned",
										detail: <EthAmount wei={excess} />,
									},
								]}
							/>
							<p>
								The accepted amount is locked. Earlier contributions can reduce
								acceptance; excess returns to the sender immediately. Once the
								outcome is known, contributions are refunded if the proposed
								score missed its target, if no other one was fully funded, or if
								the appeal was cancelled before a contest.
							</p>
							<Notice tone="caution" title="Principal at risk">
								In a contest, contributions to fully funded scores stay locked
								until the appeal chain is final. There is no fixed time limit
								because every score a jury issues can be appealed. Jury costs
								can reduce the common pot. Payouts depend on distance to the
								final score, not a winner-takes-all rule. Even backers of a
								closer score can lose principal.
							</Notice>
						</>
					),
					result: (receipt) => {
						const payment = fundingResult(
							deployment,
							receipt,
							account,
							position?.positionId,
						);
						if (!payment)
							return "No contribution was recorded. If the proposed score was fully funded before inclusion, the full amount was returned.";
						return (
							<p>
								Contribution #{String(payment.contributionId)}:{" "}
								<EthAmount wei={payment.acceptedWei} /> locked,{" "}
								<EthAmount wei={payment.returnedExcessWei} /> returned.
							</p>
						);
					},
				};
			}}
		>
			{!position && (
				<Input
					label={PROPOSED_SCORE}
					name={formNames.score}
					inputMode="decimal"
					hint={`0 through 1 in steps of ${display(1)}. Each score can be proposed once at a level.`}
				/>
			)}
			<Input
				label="Contribution (ETH)"
				name={formNames.amount}
				inputMode="decimal"
				hint={
					position ? (
						<>
							Remaining: <EthAmount wei={target - position.fundedWei} />. Excess
							is returned.
						</>
					) : (
						terms?.data && (
							<>
								At least <EthAmount wei={terms.data.minFirstContributionWei} />{" "}
								to propose a score. It is refunded in full if the score misses
								its target.
							</>
						)
					)
				}
			/>
		</Action>
	);
}

export function AppealActions({ chain, level }: SlotProps["appeal.actions"]) {
	const { now } = useActions();
	const { levelId } = level;
	const finalLevel = useContract(
		chain.status === "Finalized" && level.levelStatus === "Adjudicated"
			? `settlement:${levelId}`
			: undefined,
		(reads) => reads.level(levelId),
	);
	if (now === undefined)
		return <p>Waiting for chain time to check appeal deadlines.</p>;
	if (finalLevel?.error)
		return (
			<p role="alert">Cannot check appeal settlement. {finalLevel.error}</p>
		);
	const phase = appealStep(level, now, finalLevel?.data);
	const expired = now >= level.fundingClosesAt;
	return (
		<div className="stack">
			{phase === "admit" && !expired && (
				<>
					<p>
						Scores can be proposed until{" "}
						<Time seconds={level.admissionClosesAt} />. {FUNDING_TARGET}:{" "}
						<EthAmount wei={level.positionTargetWei} />.
					</p>
					{level.positionTargetWei > unrepresentableTarget ? (
						<Funding level={level} />
					) : (
						<p>
							Funding is unavailable. This level’s target cannot be represented
							by the deployment.
						</p>
					)}
				</>
			)}
			{phase === "schedule" && (
				<Action
					label={SCHEDULE_APPEAL_JURY}
					build={({ deployment }) => ({
						call: prepareCommitAppealJury({ deployment, levelId }),
						review: (
							<p>
								Schedule the appeal jury for level {level.level}. Reserve up to{" "}
								<EthAmount wei={level.maxFeeWei} /> for curator pay. The
								newspaper’s budget pays first; the contest pot covers any
								shortfall. This does not give you a seat.
							</p>
						),
						result:
							"The appeal jury is scheduled. It can be drawn once the random number has arrived.",
					})}
				/>
			)}
			{phase === "wait" && (
				<p>Funding is closed. Wait for the appeal jury’s score.</p>
			)}
			{phase === "resolve" && (
				<Action
					label={RECORD_APPEAL_OUTCOME}
					build={({ deployment }) => ({
						call: prepareRecordOutcome({ deployment, levelId }),
						review: (
							<p>
								Publish the contract’s current deadline-based outcome for level{" "}
								{level.level}. This records an event, not a vote or a transfer.
							</p>
						),
						result: "Current level outcome recorded.",
					})}
				/>
			)}
			{phase === "settle" && (
				<Action
					label={SETTLE_APPEAL_LEVEL}
					build={({ deployment }) => ({
						call: prepareSettleLevel({ deployment, levelId }),
						review: (
							<p>
								Fix payouts against the final score, deduct jury costs and add
								the rounding residue to the newspaper’s budget. Backers collect
								separately.
							</p>
						),
						result: "The payout of each proposed score has been recorded.",
					})}
				/>
			)}
		</div>
	);
}

export function PositionActions({
	position,
	level,
}: SlotProps["appeal.position"]) {
	const { now } = useActions();
	const phase = now !== undefined ? appealStep(level, now) : "wait";
	return (
		<div className="stack">
			{!position.fullyFunded &&
				!position.cancelled &&
				(phase === "admit" || phase === "fund") && (
					<Funding level={level} position={position} />
				)}
			{position.contributions
				.filter((item) => !item.claimed)
				.map((item) => (
					<Payment
						key={String(item.contributionId)}
						member={{ contributionId: item.contributionId }}
					/>
				))}
		</div>
	);
}

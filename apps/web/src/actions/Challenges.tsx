import { CHALLENGE_REASON_TYPES, sourceClasses } from "@truth-post/content";
import {
	type Challenge,
	type ClaimDetail,
	filedChallengeResult,
	prepareActivateChallenge,
	prepareCancelChallenge,
	prepareCancelQueue,
	prepareCollectRefund,
	prepareFileChallenge,
	prepareResolveTimeout,
	prepareSubmitEvidence,
	prepareSubmitPreChallengeEvidence,
	prepareSyncDispute,
	prepareTopUpArbitrationFee,
	SECONDS_PER_HOUR,
} from "@truth-post/sdk";
import { isAddressEqual } from "viem";
import {
	ACTIVATE_QUEUED_CHALLENGE,
	CANCEL_QUEUED_CHALLENGE,
	CHALLENGE_TAX,
	CHALLENGED_STATEMENT,
	CHALLENGERS_BOND,
	COUNTER_EVIDENCE,
	COURT_FEE,
	END_OVERDUE_CHALLENGE,
	END_THE_WHOLE_QUEUE,
	FILE_CHALLENGE,
	RELEASE_REFUND,
	SUBMIT_AUTHOR_EVIDENCE,
	SUBMIT_CHALLENGE_EVIDENCE,
	TOP_UP_COURT_FEE,
	UPDATE_CASE_STATUS,
} from "../copy/labels.ts";
import { CHALLENGE_REASON_LABEL, noVerdictTerms } from "../copy/status.ts";
import { formatDuration } from "../format/time.ts";
import { type SlotProps, useShell } from "../shell/index.ts";
import { usePolicyDocument } from "../shell/usePolicyDocument.ts";
import {
	DefinitionList,
	EthAmount,
	Field,
	Notice,
	Section,
	Time,
} from "../ui/index.ts";
import { useWallet } from "../wallet/Wallet.tsx";
import { debunkingTerms } from "./Author.tsx";
import { EvidenceFields, singleEvidence, Text } from "./Fields.tsx";
import { expectedPosition, filing } from "./filing.ts";
import { fieldNames, problem, value } from "./input.ts";
import { jurorDocuments } from "./jurorAccess.ts";
import { Simulation } from "./Simulation.tsx";
import { Action, useActions, useContract } from "./Transaction.tsx";
import {
	feeIsShort,
	queueCanEnd,
	queueStep,
	reachedQueueFront,
} from "./windows.ts";

const formNames = fieldNames("reason", "proposition");

function Attachment({ detail }: { detail: ClaimDetail }) {
	const policy = usePolicyDocument(detail.pool, "evidencePolicy");
	return (
		<>
			{(policy.state === "inconsistent" || policy.state === "unavailable") && (
				<Notice tone="caution" title="Evidence policy not verified">
					{policy.state === "inconsistent" && policy.problems.join(" ")} You can
					still submit evidence. Enter the source class yourself.
				</Notice>
			)}
			<EvidenceFields
				classes={
					policy.state === "ok"
						? sourceClasses(policy.value)
						: policy.state === "loading"
							? "loading"
							: undefined
				}
				offerOwnWords
			/>
		</>
	);
}
export function EvidenceAction({
	detail,
	challenge,
}: {
	detail: ClaimDetail;
	challenge?: Challenge;
}) {
	const { claimId } = detail.claim;
	return (
		<Action
			claim={detail.claim}
			label={challenge ? SUBMIT_CHALLENGE_EVIDENCE : SUBMIT_AUTHOR_EVIDENCE}
			build={async ({ deployment, data }) => {
				const { document, reference, documents } = await singleEvidence(
					data,
					claimId,
					challenge?.challengeId,
				);
				return {
					call: challenge
						? prepareSubmitEvidence({
								deployment,
								challengeId: challenge.challengeId,
								evidence: reference,
							})
						: prepareSubmitPreChallengeEvidence({
								deployment,
								claimId,
								evidence: reference,
							}),
					documents,
					review: (
						<p>
							Publish “{document.label}” for claim #{String(claimId)}.{" "}
							{challenge
								? `This joins the evidence for challenge #${challenge.challengeId}, even while queued.`
								: `This joins the evidence for every later challenge of revision ${detail.claim.currentRevision} of the claim.`}{" "}
							This cannot replace or erase prior evidence.
						</p>
					),
					result: "The evidence reference is now public.",
				};
			}}
		>
			{challenge?.status === "Active" && (
				<p>
					Submit it soon. The court sets a minimum time for evidence, and once
					it has passed, anyone can end this stage without warning.
				</p>
			)}
			<Attachment detail={detail} />
		</Action>
	);
}

function NoVerdictRefund({ stake }: { stake: bigint }) {
	return (
		<p>
			Without a verdict the challenger’s full bond of <EthAmount wei={stake} />{" "}
			returns, but not the tax or court fee.
		</p>
	);
}

function Price({
	price,
	feeTerm = COURT_FEE,
}: {
	price: ReturnType<typeof filing>;
	feeTerm?: string;
}) {
	return (
		<>
			<DefinitionList
				compact
				items={[
					{
						term: "Author's bond at filing",
						detail: <EthAmount wei={price.bondAtChallengeOpenWei} />,
					},
					{
						term: CHALLENGERS_BOND,
						detail: <EthAmount wei={price.counterStakeWei} />,
					},
					{
						term: CHALLENGE_TAX,
						detail: <EthAmount wei={price.challengeTaxWei} />,
					},
					{
						term: feeTerm,
						detail: <EthAmount wei={price.arbitrationFeeWei} />,
					},
					{
						term: "Total escrow",
						detail: <EthAmount wei={price.totalValueWei} />,
					},
				]}
			/>
			<p>
				On activation the newspaper’s budget receives the tax and the court
				receives its fee. Neither is refunded after activation. {debunkingTerms}{" "}
				The winning challenger also gets the challenger’s bond back. If the
				challenge fails on the merits, <EthAmount wei={price.authorShare} /> of
				the challenger’s bond goes to the author and{" "}
				<EthAmount wei={price.poolShare} /> to the newspaper’s budget.
			</p>
			<NoVerdictRefund stake={price.counterStakeWei} />
		</>
	);
}
function QueueTerms({ seconds }: { seconds: bigint }) {
	const duration =
		seconds % SECONDS_PER_HOUR === 0n
			? `${seconds / SECONDS_PER_HOUR} hours`
			: formatDuration(seconds);
	return (
		<p>
			All three amounts stay in escrow while queued. When you reach the front
			with no active challenge you have {duration} to cancel. Cancellation, or
			an earlier challenge that debunks the claim, returns all three to your
			bonds and challenge refunds. After that window anyone may activate,
			provided the court fee is covered. While a risen fee is not covered,
			anyone may top it up at the front of the queue, and after the window
			anyone may cancel the challenge instead.
		</p>
	);
}

export function FileChallenge({ detail }: SlotProps["claim.actions"]) {
	const { claim, pool } = detail;
	const { claimId } = claim;
	const position = expectedPosition(claim);
	const state = useContract(String(claimId), async (reads) => ({
		price: filing(await reads.quoteChallenge(claimId), pool.challengeParams),
		seconds: await reads.cancellationWindowSeconds(),
	}));
	return (
		<Section title="Challenge this revision" level={3}>
			<p>
				The author’s bond is pinned when the filing lands, not when you start
				writing.
			</p>
			{state?.error && <p role="alert">Quote unavailable: {state.error}</p>}
			{state?.data && <Price price={state.data.price} />}
			{position !== null && (
				<Notice title={`Expected queue position ${position}`} tone="caution">
					{state?.data && <QueueTerms seconds={state.data.seconds} />}
				</Notice>
			)}
			<Action
				claim={claim}
				label={FILE_CHALLENGE}
				build={async ({ deployment, data, reads, account }) => {
					const reasonType = CHALLENGE_REASON_TYPES.find(
						(reason) => reason === value(data, formNames.reason),
					);
					const challengedProposition = value(data, formNames.proposition);
					if (!reasonType || !challengedProposition)
						throw new Error(
							"Choose a reason and write the challenged statement.",
						);
					const { documents, reference, document } = await singleEvidence(
						data,
						claimId,
					);
					const [quote, [live, queue], seconds] = await Promise.all([
						reads.quoteChallenge(claimId),
						reads.claim(claimId),
						reads.cancellationWindowSeconds(),
					]);
					if (live.currentRevision !== claim.currentRevision)
						throw new Error(
							"The claim changed. Refresh and read the new revision before challenging.",
						);
					const price = filing(quote, pool.challengeParams);
					const livePosition = expectedPosition(queue);
					return {
						call: prepareFileChallenge({
							deployment,
							claimId,
							reasonType,
							challengedProposition,
							counterEvidence: reference,
							value: price.totalValueWei,
						}),
						documents,
						jurorsRead: jurorDocuments(detail, documents),
						review: (
							<>
								<p>
									Claim #{String(claimId)} · Revision {claim.currentRevision} ·{" "}
									{CHALLENGE_REASON_LABEL[reasonType]}
								</p>
								<blockquote>{challengedProposition}</blockquote>
								<p>
									{COUNTER_EVIDENCE}: {document.label}
								</p>
								<Price price={price} />
								<p>
									{livePosition !== null
										? `Estimated queue position: ${livePosition}.`
										: "Expected to activate immediately. You cannot cancel an active challenge."}{" "}
									Order and revision can change before inclusion.
								</p>
								<QueueTerms seconds={seconds} />
							</>
						),
						result: (receipt) => {
							const filed = filedChallengeResult(
								deployment,
								receipt,
								claimId,
								account,
							);
							if (!filed)
								return "Check the recorded revision, position and case status on the claim.";
							const { challengedRevision, queuePosition } = filed.data;
							return (
								<>
									<p>
										Challenge #{String(filed.challengeId)} filed against
										revision {challengedRevision}.{" "}
										{queuePosition > 0n
											? `Queue position: ${queuePosition}.`
											: "It is before the court."}
									</p>
									{challengedRevision !== claim.currentRevision && (
										<p role="alert">
											This is not the revision you reviewed. The claim changed
											before inclusion.
										</p>
									)}
								</>
							);
						},
					};
				}}
			>
				<Field label="Reason">
					{(control) => (
						<select {...control} name={formNames.reason}>
							{CHALLENGE_REASON_TYPES.map((r) => (
								<option key={r} value={r}>
									{CHALLENGE_REASON_LABEL[r]}
								</option>
							))}
						</select>
					)}
				</Field>
				<Text
					label={CHALLENGED_STATEMENT}
					name={formNames.proposition}
					hint="Write the specific statement in natural language. A label or link alone is not enough."
				/>
				<h4>{COUNTER_EVIDENCE}</h4>
				<Attachment detail={detail} />
			</Action>
		</Section>
	);
}

function Queued({ detail, challenge }: SlotProps["challenge.actions"]) {
	const { account } = useWallet();
	const { now } = useActions();
	const { challengeId } = challenge;
	const windowLength = useContract(
		challenge.status === "Queued" ? String(challengeId) : undefined,
		(reads) => reads.cancellationWindowSeconds(),
	);
	const activationPeriod = useContract(
		reachedQueueFront(challenge) ? `activation:${challengeId}` : undefined,
		(reads) => reads.activationPeriodSeconds(),
	);
	const refund = useContract<boolean>(String(challengeId), (reads) =>
		reads.refundAvailable(challengeId),
	);
	const shortfall = useContract(
		reachedQueueFront(challenge) ? `shortfall:${challengeId}` : undefined,
		(reads) => reads.requiredTopUpWei(challengeId),
	);
	const required = shortfall?.data;
	const step =
		now === undefined ? "wait" : queueStep(challenge, account, now, required);
	let price: ReturnType<typeof filing>;
	try {
		price = filing(challenge, detail.pool.challengeParams);
	} catch (error) {
		return <p role="alert">Cannot verify queued amounts. {problem(error)}</p>;
	}
	if (refund?.error)
		return <p role="alert">Cannot check refund status. {refund.error}</p>;
	const returned = (
		<p>
			Return <EthAmount wei={price.totalValueWei} /> to the original
			challenger’s bonds and challenge refunds, including both tax and court
			fee. Collect them separately.
		</p>
	);
	if (refund?.data)
		return (
			<Action
				label={RELEASE_REFUND}
				build={({ deployment }) => ({
					call: prepareCollectRefund({ deployment, challengeId }),
					review: returned,
					result:
						"The refund is among the challenger’s bonds and challenge refunds, ready to collect.",
				})}
			/>
		);
	if (challenge.status !== "Queued") return null;
	return (
		<div className="stack">
			{windowLength?.error && <p role="alert">{windowLength.error}</p>}
			{windowLength?.data !== undefined && (
				<QueueTerms seconds={windowLength.data} />
			)}
			{challenge.cancellationWindowEndsAt !== null && (
				<p>
					The cancellation window closes at{" "}
					<Time seconds={challenge.cancellationWindowEndsAt} />.
				</p>
			)}
			<details>
				<summary>Evidence for this challenge</summary>
				<EvidenceAction detail={detail} challenge={challenge} />
			</details>
			{step === "cancel" && (
				<Action
					label={CANCEL_QUEUED_CHALLENGE}
					build={({ deployment }) => ({
						call: prepareCancelChallenge({ deployment, challengeId }),
						review: (
							<>
								<p>
									This gives up the challenge’s queue position permanently. Any
									top-up returns to whoever paid it.
								</p>
								{returned}
							</>
						),
						result: "Cancelled. The challenger can now collect the refund.",
					})}
				/>
			)}
			{shortfall?.error && (
				<p role="alert">
					Cannot verify the current court fee. {shortfall.error}
				</p>
			)}
			{required !== undefined && feeIsShort(required) && (
				<>
					<Notice title="Court fee has risen" tone="caution">
						The court now charges <EthAmount wei={required} /> more than the
						escrowed <EthAmount wei={price.arbitrationFeeWei} />. Anyone may top
						up that difference; a new top-up replaces an earlier one, which
						returns to its payer. Once the cancellation window has ended, anyone
						may instead cancel this challenge while its fee is short.
					</Notice>
					<Action
						label={TOP_UP_COURT_FEE}
						build={async ({ deployment, reads }) => {
							const topUp = await reads.requiredTopUpWei(challengeId);
							if (!feeIsShort(topUp))
								throw new Error(
									"No top-up is needed: the fee is covered, or the challenge has left the queue.",
								);
							return {
								call: prepareTopUpArbitrationFee({
									deployment,
									challengeId,
									value: topUp,
								}),
								review: (
									<p>
										Pay <EthAmount wei={topUp} /> toward this challenge’s court
										fee, with no reward. The part spent on the court does not
										come back. Any unspent part returns to your bonds and
										challenge refunds. If the fee rises beyond the escrow and
										this payment before activation, another top-up is needed.
									</p>
								),
								result: "The court fee is covered at its current level.",
							};
						}}
					/>
				</>
			)}
			{now !== undefined &&
				activationPeriod?.data !== undefined &&
				queueCanEnd(
					challenge,
					detail.claim.activeChallengeId,
					now,
					activationPeriod.data,
				) && (
					<Action
						label={END_THE_WHOLE_QUEUE}
						build={({ deployment }) => ({
							call: prepareCancelQueue({
								deployment,
								claimId: challenge.claimId,
							}),
							review: (
								<p>
									The court has not taken this challenge for{" "}
									{formatDuration(activationPeriod.data)}, so anyone may end the
									claim’s queue. Every queued challenger can then have the full
									amount released, nobody is penalized, and the claim returns to
									its earlier state.
								</p>
							),
							result:
								"The queue has ended. Each queued challenger can release a full refund.",
						})}
					/>
				)}
			{step === "activate" && (
				<Action
					label={ACTIVATE_QUEUED_CHALLENGE}
					build={({ deployment }) => ({
						call: prepareActivateChallenge({ deployment, challengeId }),
						review: (
							<>
								<Price price={price} feeTerm={`${COURT_FEE} in escrow`} />
								<p>
									Open the case at the court for the original challenger. Escrow
									pays the fee before any top-up does. Any difference returns to
									the bonds and challenge refunds of whoever paid it. If the fee
									rises above the available funds before inclusion, activation
									fails.
								</p>
							</>
						),
						result:
							"The challenge is active. The cancellation window is closed.",
					})}
				/>
			)}
		</div>
	);
}

export function ChallengeActions(props: SlotProps["challenge.actions"]) {
	const { detail, challenge } = props;
	const { challengeId, activatedAt } = challenge;
	const { account, development } = useWallet();
	const { config } = useShell();
	const { now } = useActions();
	if (challenge.status === "Queued" || challenge.status === "Refunded")
		return <Queued {...props} />;
	if (challenge.status !== "Active" || activatedAt === null) return null;
	const dispute = detail.disputes.find(
		(item) => item.challengeId === challengeId,
	);
	if (!dispute)
		return (
			<p>
				The court case is not indexed yet. Refresh after indexing catches up.
			</p>
		);
	const simulated =
		development &&
		config.developmentAdapters.arbitrator &&
		isAddressEqual(dispute.arbitrator, config.addresses.arbitrator);
	const deadline = activatedAt + detail.pool.challengeParams.ddrTimeoutSeconds;
	const party =
		account &&
		(isAddressEqual(account, challenge.challenger) ||
			isAddressEqual(account, detail.claim.author));
	return (
		<div className="stack">
			{dispute.phase === "Evidence" && <EvidenceAction {...props} />}
			<Action
				label={UPDATE_CASE_STATUS}
				build={({ deployment }) => ({
					call: prepareSyncDispute({ deployment, challengeId }),
					review: (
						<p>
							Record the court’s latest phase on challenge #
							{String(challengeId)}. This cannot decide the case.
						</p>
					),
					result: "The case status is up to date.",
				})}
			/>
			<p>
				If the court has not ruled by <Time seconds={deadline} />, the author or
				the challenger can end the challenge. {noVerdictTerms}
			</p>
			{now !== undefined && now >= deadline && party && (
				<Action
					label={END_OVERDUE_CHALLENGE}
					build={({ deployment }) => ({
						call: prepareResolveTimeout({ deployment, challengeId }),
						review: (
							<>
								<p>{noVerdictTerms}</p>
								<NoVerdictRefund stake={challenge.counterStakeWei} />
							</>
						),
						result:
							"The challenge ended without a verdict. That is recorded apart from a ruling.",
					})}
				/>
			)}
			{simulated && (
				<Simulation
					dispute={dispute}
					reviewPrice={() => (
						<Price price={filing(challenge, detail.pool.challengeParams)} />
					)}
				/>
			)}
		</div>
	);
}

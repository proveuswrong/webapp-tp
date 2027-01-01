import {
	type Challenge,
	type ChallengeStatus,
	type ClaimDetail,
	type Dispute,
	evidenceForChallenge,
	optionalTime,
} from "@truth-post/sdk";
import { useId } from "react";
import {
	CANCELLATION_WINDOW,
	CHALLENGE_TAX,
	CHALLENGED_STATEMENT,
	CHALLENGERS_BOND,
	COURT_ADDRESS,
	COURT_CASE,
	COURT_FEE,
	EVIDENCE,
} from "../../copy/labels.ts";
import { CHALLENGE_STATUS_LABEL, DISPUTE_PHASES } from "../../copy/round.ts";
import { ABSENCE_IS_NOT_ACCURACY } from "../../copy/score.ts";
import {
	CHALLENGE_REASON_LABEL,
	CLAIM_STATUS_LABEL,
	COURT_MISSED_DEADLINE,
	COURT_REFUSAL,
	evidenceAnchor,
	evidenceLabel,
	NO_MERITS_FINDING,
} from "../../copy/status.ts";
import { Slot } from "../../shell/actionMount.tsx";
import { useShell } from "../../shell/ShellContext.tsx";
import {
	CalendarTime,
	DefinitionList,
	EthAmount,
	Hash,
	Section,
	Time,
	Timeline,
	type TimelineStep,
} from "../../ui/index.ts";

const filedAt = (challenge: Challenge) =>
	optionalTime(challenge.queuedAt) ?? challenge.activatedAt;

const OUTCOME_TEXT = {
	Unchallenged: "Not yet resolved",
	ChallengeFailed: CLAIM_STATUS_LABEL.challengeFailed,
	Debunked: "Claim debunked",
} as const;

const SOURCE_TEXT = {
	None: "",
	DDR: " by court ruling",
	Timeout: ` ${COURT_MISSED_DEADLINE}. ${NO_MERITS_FINDING}`,
	Refusal: " without a verdict",
} as const;

function disputeSteps(dispute: Dispute): TimelineStep[] {
	const currentIndex = DISPUTE_PHASES.findIndex(
		(step) => step.phase === dispute.phase,
	);
	const finished = dispute.phase === "Finalized";
	return DISPUTE_PHASES.map((step, index) => ({
		key: step.phase,
		label: step.label,
		state:
			index < currentIndex || (finished && index === currentIndex)
				? "done"
				: index === currentIndex
					? "current"
					: "upcoming",
		...(step.phase === "Appeal" && dispute.appealDeadline !== null
			? {
					when: (
						<>
							Appeal deadline <CalendarTime seconds={dispute.appealDeadline} />
						</>
					),
				}
			: {}),
		...(step.phase === "Finalized" && dispute.finalizedAt !== null
			? { when: <Time seconds={dispute.finalizedAt} /> }
			: {}),
	}));
}

function DisputeTracker({ dispute }: { dispute: Dispute }) {
	const { developmentAdapters } = useShell().config;
	return (
		<div className="card">
			<h4>
				{COURT_CASE} {dispute.externalDisputeId.toString()}
			</h4>
			{developmentAdapters.arbitrator ? (
				<p className="meta">
					Simulated by the development mock court; not decentralized
					adjudication.
				</p>
			) : null}
			<Timeline
				label={`Stages of case ${dispute.externalDisputeId.toString()}`}
				steps={disputeSteps(dispute)}
			/>
			<DefinitionList
				compact
				items={[
					{ term: "Court round", detail: dispute.currentRound },
					{
						term: "Ruling",
						detail: dispute.finalRuling
							? `${OUTCOME_TEXT[dispute.finalRuling]}${SOURCE_TEXT[dispute.adjudicationSource]}`
							: dispute.adjudicationSource === "Refusal"
								? COURT_REFUSAL
								: "No final ruling yet",
					},
					{
						term: COURT_ADDRESS,
						detail: <Hash value={dispute.arbitrator} label={COURT_ADDRESS} />,
					},
				]}
			/>
		</div>
	);
}

const STATUS_DISPLAY_ORDER: readonly ChallengeStatus[] = [
	"Active",
	"Queued",
	"Finalized",
	"Cancelled",
	"Refunded",
];

function byRelevance(a: Challenge, b: Challenge): number {
	return (
		STATUS_DISPLAY_ORDER.indexOf(a.status) -
			STATUS_DISPLAY_ORDER.indexOf(b.status) ||
		a.queuePosition - b.queuePosition
	);
}

function ChallengeCard({
	detail,
	challenge,
}: {
	detail: ClaimDetail;
	challenge: Challenge;
}) {
	const dispute = detail.disputes.find(
		(candidate) => candidate.challengeId === challenge.challengeId,
	);
	const resolved = challenge.status === "Finalized";
	const cancellableUntil =
		challenge.status === "Queued" ? challenge.cancellationWindowEndsAt : null;
	const headingId = useId();
	return (
		<li className="card" aria-labelledby={headingId}>
			<h3 id={headingId}>
				Challenge {challenge.challengeId.toString()}:{" "}
				{CHALLENGE_STATUS_LABEL[challenge.status]}
				{challenge.status === "Queued"
					? `, position ${challenge.queuePosition} in queue`
					: null}
			</h3>
			<DefinitionList
				compact
				items={[
					{
						term: "Reason",
						detail: CHALLENGE_REASON_LABEL[challenge.reasonType],
					},
					{
						term: CHALLENGED_STATEMENT,
						detail: challenge.challengedProposition,
					},
					{
						term: "Pinned revision",
						detail: `Revision ${challenge.challengedRevision}`,
					},
					{
						term: CHALLENGERS_BOND,
						detail: <EthAmount wei={challenge.counterStakeWei} />,
					},
					{
						term: CHALLENGE_TAX,
						detail: <EthAmount wei={challenge.challengeTaxWei} />,
					},
					{
						term: COURT_FEE,
						detail: <EthAmount wei={challenge.arbitrationFeeWei} />,
					},
					{
						term: "Author's bond at challenge",
						detail: <EthAmount wei={challenge.bondAtChallengeOpenWei} />,
					},
					{
						term: EVIDENCE,
						detail: (
							<ul className="plain-list">
								{evidenceForChallenge(detail.evidence, challenge).map(
									(item) => (
										<li key={item.itemId.toString()}>
											<a href={`#${evidenceAnchor(item)}`}>
												{evidenceLabel(item)}
											</a>
											{item.challengeId === null
												? ", added by the author before the challenge"
												: null}
										</li>
									),
								)}
							</ul>
						),
					},
					{ term: "Filed", detail: <Time seconds={filedAt(challenge)} /> },
					...(cancellableUntil === null
						? []
						: [
								{
									term: CANCELLATION_WINDOW,
									detail: (
										<>
											The challenger may cancel and recover the escrow until{" "}
											<Time seconds={cancellableUntil} />. After that, anyone
											can activate it, which opens the case at the court.
										</>
									),
								},
							]),
					...(resolved
						? [
								{
									term: "Outcome",
									detail: `${OUTCOME_TEXT[challenge.outcome]}${SOURCE_TEXT[challenge.source]}`,
								},
							]
						: []),
				]}
			/>
			{dispute ? <DisputeTracker dispute={dispute} /> : null}
			<Slot name="challenge.actions" props={{ detail, challenge }} />
		</li>
	);
}

export function ChallengesSection({ detail }: { detail: ClaimDetail }) {
	const challenges = [...detail.challenges].sort(byRelevance);
	return (
		<Section title="Challenges">
			{challenges.length === 0 ? (
				<p>No challenge has been filed. {ABSENCE_IS_NOT_ACCURACY}</p>
			) : (
				<ol className="card-list">
					{challenges.map((challenge) => (
						<ChallengeCard
							key={challenge.challengeId.toString()}
							detail={detail}
							challenge={challenge}
						/>
					))}
				</ol>
			)}
		</Section>
	);
}

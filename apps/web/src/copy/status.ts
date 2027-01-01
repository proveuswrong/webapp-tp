import type { ChallengeReasonType, Claim, EvidenceItem } from "@truth-post/sdk";
import type { Tone } from "../ui/Tone.ts";
import { ABSENCE_IS_NOT_ACCURACY } from "./score.ts";

export type StatusPhrase = { label: string; tone: Tone; explanation: string };

export const WITHDRAWAL_PAUSE_RULE =
	"A challenge pauses the cooldown. If every challenge fails or is cancelled, the time that was left resumes.";

export function evidenceLabel({
	itemId,
	label,
}: Pick<EvidenceItem, "itemId" | "label">) {
	return label ?? `Evidence item ${itemId}`;
}

export const evidenceAnchor = ({ itemId }: Pick<EvidenceItem, "itemId">) =>
	`evidence-${itemId}`;

export const CHALLENGE_REASON_LABEL: Readonly<
	Record<ChallengeReasonType, string>
> = {
	Debunking: "Inaccurate statement",
	NonFalsifiable: "Nothing could prove it false",
	ScopeViolation: "Outside the newspaper's topic",
	TemplateViolation: "Violates the claim template",
};

export const CHALLENGE_REASON_EXPLANATION: Readonly<
	Record<ChallengeReasonType, string>
> = {
	Debunking:
		"the challenged statement is inaccurate under the newspaper's evidence policy",
	NonFalsifiable: "nothing could prove the claim false",
	ScopeViolation:
		"the claim does not belong in this newspaper's declared topic",
	TemplateViolation:
		"the claim fails the semantic requirements of the newspaper's claim template",
};

/** The one reader-facing name of each standing a claim can have. */
export const CLAIM_STATUS_LABEL = {
	unchallenged: "Unchallenged",
	underChallenge: "Under challenge",
	challengeFailed: "Challenge failed",
	challengeFailedByDeadline: "Challenge failed: court missed its deadline",
	challengeFailedWithoutVerdict: "Challenge failed without a verdict",
	debunked: "Debunked",
	beingRevised: "Being revised",
	withdrawalPending: "Withdrawal pending",
	withdrawn: "Withdrawn",
	closed: "Closed",
	draft: "Draft",
} as const;

export const NO_MERITS_FINDING = "This is not a finding on the merits.";

export const noVerdictTerms = `If the court refuses to decide, ties or misses its deadline, the challenge fails, the author keeps the bond and earns no reputation. ${NO_MERITS_FINDING}`;

export const COURT_MISSED_DEADLINE = "because the court missed its deadline";

export const COURT_REFUSAL =
	"The external court refused to decide or its vote was tied";

function debunkedStatus(claim: Claim): StatusPhrase {
	const reason = claim.winningChallengeReason;
	const ground = reason
		? `, finding that ${CHALLENGE_REASON_EXPLANATION[reason]}`
		: "";
	return {
		label: reason
			? `${CLAIM_STATUS_LABEL.debunked}: ${CHALLENGE_REASON_LABEL[reason].toLowerCase()}`
			: CLAIM_STATUS_LABEL.debunked,
		tone: "negative",
		explanation: `The external court upheld a challenge${ground}. The whole claim is debunked, even if other statements in it are accurate.`,
	};
}

function liveStatus(claim: Claim): StatusPhrase {
	if (
		claim.adjudicationOutcome === "ChallengeFailed" &&
		claim.adjudicationSource === "Timeout"
	) {
		return {
			label: CLAIM_STATUS_LABEL.challengeFailedByDeadline,
			tone: "info",
			explanation: `The external court did not rule before its deadline, so the challenge failed without a verdict. ${NO_MERITS_FINDING}`,
		};
	}
	if (
		claim.adjudicationOutcome === "ChallengeFailed" &&
		claim.adjudicationSource === "Refusal"
	) {
		return {
			label: CLAIM_STATUS_LABEL.challengeFailedWithoutVerdict,
			tone: "info",
			explanation: `${COURT_REFUSAL}, so the challenge failed. ${NO_MERITS_FINDING}`,
		};
	}
	if (claim.adjudicationOutcome === "ChallengeFailed") {
		return {
			label: CLAIM_STATUS_LABEL.challengeFailed,
			tone: "info",
			explanation:
				"The external court rejected a challenge to this revision. That ruling concerns the challenged statement only to the extent its evidence and adjudication were reliable; it does not validate every statement in the claim.",
		};
	}
	return {
		label: CLAIM_STATUS_LABEL.unchallenged,
		tone: "neutral",
		explanation: `No challenge to this revision has been resolved. ${ABSENCE_IS_NOT_ACCURACY}`,
	};
}

const CHALLENGED_CONSEQUENCES = `Confidence is paused and the claim is off the front page until the challenge is cancelled, decided by a ruling or ended ${COURT_MISSED_DEADLINE}. Being challenged is not a finding against the claim.`;

/** The one reader-facing phrase for a claim's combined operational state and adjudication record. */
export function claimStatus(claim: Claim): StatusPhrase {
	switch (claim.operationalState) {
		case "Closed":
			return claim.adjudicationOutcome === "Debunked"
				? debunkedStatus(claim)
				: {
						label: CLAIM_STATUS_LABEL.closed,
						tone: "neutral",
						explanation:
							"This claim is closed and kept as a historical record.",
					};
		case "Withdrawn":
			return {
				label: CLAIM_STATUS_LABEL.withdrawn,
				tone: "neutral",
				explanation:
					"The author withdrew the bond after a cooldown that stayed open to challenges. The claim is a historical record; its confidence is frozen at its last value.",
			};
		case "Challenged":
			return {
				label: CLAIM_STATUS_LABEL.underChallenge,
				tone: "caution",
				explanation: `${
					claim.activeChallengeId === null
						? "A queued accuracy challenge is in its cancellation window; its case has not been opened at the external court yet."
						: "An accuracy challenge is before the external court."
				} ${CHALLENGED_CONSEQUENCES}`,
			};
		case "PendingEdit":
			return {
				label: CLAIM_STATUS_LABEL.beingRevised,
				tone: "info",
				explanation:
					"The author is revising the claim. Confidence is paused, the claim is off the front page, and its last published revision can still be challenged.",
			};
		case "WithdrawPending":
			return {
				label: CLAIM_STATUS_LABEL.withdrawalPending,
				tone: "info",
				explanation: `The author has started the withdrawal cooldown. Confidence is paused. ${WITHDRAWAL_PAUSE_RULE}`,
			};
		case "Draft":
			return {
				label: CLAIM_STATUS_LABEL.draft,
				tone: "neutral",
				explanation: "Not yet published onchain.",
			};
		case "Live":
			return liveStatus(claim);
	}
}

/**
 * A resolved challenge of an earlier revision stays with that revision: after a revision the
 * current revision reads "Unchallenged", and this note keeps the earlier record visible.
 */
export function earlierRevisionRecord(claim: Claim): string | null {
	const {
		lastResolvedAdjudicationOutcome: outcome,
		lastResolvedRevision: revision,
	} = claim;
	if (
		outcome === null ||
		revision === null ||
		revision === claim.currentRevision
	)
		return null;
	const result =
		outcome === "ChallengeFailed"
			? "a challenge failed"
			: "the claim was debunked";
	return `On revision ${revision}, ${result}. That outcome concerns revision ${revision}, not the current revision ${claim.currentRevision}.`;
}

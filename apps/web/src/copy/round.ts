import {
	type AppealLevelStatus,
	type ChallengeStatus,
	type DisputePhase,
	RELEVANCE_QUORUM_DENOMINATOR,
	RELEVANCE_QUORUM_NUMERATOR,
	type RelevanceRound,
	type RelevanceRoundStatus,
	type ScoreOrigin,
} from "@truth-post/sdk";
import { PARAMETER_LABEL } from "./parameters.ts";
import type { StatusPhrase } from "./status.ts";

export const QUORUM = `at least ${RELEVANCE_QUORUM_NUMERATOR} in ${RELEVANCE_QUORUM_DENOMINATOR}`;

const ONLY_FULLY_FUNDED_RULE =
	"exactly one proposed score was fully funded on appeal, so it was adopted without another jury scoring the claim";
const SCORE_STANDS = "the score under appeal stands";
const UNFUNDED_IS_NOT_EVIDENCE =
	"An unfunded appeal is not evidence that the score is correct.";
const CONTEST_RULE =
	"Two or more proposed scores were fully funded, so a larger jury scores the claim again";

export const SCORE_ORIGIN_LABEL: Readonly<Record<ScoreOrigin, string>> = {
	Jury: "Issued by a jury of curators",
	Forfeiture: `Adopted as the only fully funded score: ${ONLY_FULLY_FUNDED_RULE}`,
};

export const roundTitle = ({
	roundId,
	isAppeal,
}: Pick<RelevanceRound, "roundId" | "isAppeal">) =>
	isAppeal ? `Appeal jury round ${roundId}` : `Round ${roundId}`;

export type RoundStep = Exclude<RelevanceRoundStatus, "Cancelled">;

/** Short labels for the steps a round passes through, in order; cancellation can end it at any step. */
export const ROUND_STEP_LABEL = {
	Scheduled: "Scheduled",
	CommitOpen: "Commit",
	RevealOpen: "Reveal",
	Scoring: PARAMETER_LABEL.proofWindowSeconds,
	Finalized: "Score issued",
} as const satisfies Record<RoundStep, string>;

export const ROUND_PHASES = Object.keys(ROUND_STEP_LABEL) as RoundStep[];

export const ROUND_STATUS: Readonly<
	Record<RelevanceRoundStatus, StatusPhrase>
> = {
	Scheduled: {
		label: ROUND_STEP_LABEL.Scheduled,
		tone: "neutral",
		explanation:
			"The round is scheduled and its jury has not been drawn yet; the commit window has not opened.",
	},
	CommitOpen: {
		label: `${PARAMETER_LABEL.commitWindowSeconds} open`,
		tone: "info",
		explanation:
			"The curators drawn for the jury commit their votes, which stay sealed.",
	},
	RevealOpen: {
		label: `${PARAMETER_LABEL.revealWindowSeconds} open`,
		tone: "info",
		explanation: "Curators reveal the votes they committed.",
	},
	Scoring: {
		label: ROUND_STEP_LABEL.Scoring,
		tone: "info",
		explanation:
			"Reveals are closed. Registered leak reports can be proved until the proof window ends, which does not move if the score is issued later. After that, anyone can issue the score.",
	},
	Finalized: {
		label: ROUND_STEP_LABEL.Finalized,
		tone: "neutral",
		explanation: "The round issued its score.",
	},
	Cancelled: {
		label: "Cancelled",
		tone: "caution",
		explanation: "The round ended without issuing a score.",
	},
};

export const APPEAL_LEVEL_STATUS: Readonly<
	Record<AppealLevelStatus, StatusPhrase>
> = {
	Admitting: {
		label: "Admission window open",
		tone: "info",
		explanation: "Backers may propose other scores until admission closes.",
	},
	Funding: {
		label: "Funding window open",
		tone: "info",
		explanation:
			"Backers may fund the proposed scores until the funding window closes.",
	},
	FinalNoProposal: {
		label: "Final at admission closure",
		tone: "neutral",
		explanation: `No score was proposed before admission closed, so ${SCORE_STANDS}. ${UNFUNDED_IS_NOT_EVIDENCE}`,
	},
	FinalUnfunded: {
		label: "Final: no proposed score fully funded",
		tone: "neutral",
		explanation: `Scores were proposed but none was fully funded; ${SCORE_STANDS} and contributions are refundable to their backers. ${UNFUNDED_IS_NOT_EVIDENCE}`,
	},
	FinalForfeiture: {
		label: "Final: only fully funded score",
		tone: "neutral",
		explanation: `At this level ${ONLY_FULLY_FUNDED_RULE}. That says nothing about its merit.`,
	},
	ContestedAwaitingJury: {
		label: "Contested",
		tone: "caution",
		explanation: `${CONTEST_RULE}; that jury has not been scheduled yet.`,
	},
	JuryActive: {
		label: "Appeal jury scheduled",
		tone: "caution",
		explanation: `${CONTEST_RULE}; that jury is scheduled and may be waiting for its draw, for a retry or for votes.`,
	},
	Adjudicated: {
		label: "Scored by appeal jury",
		tone: "neutral",
		explanation:
			"The appeal jury issued a score, which opened the next appeal level.",
	},
	CancelledByExit: {
		label: "Cancelled before contest",
		tone: "neutral",
		explanation: `The claim was debunked or withdrawn before the appeal was contested, so the appeal was cancelled: ${SCORE_STANDS} and every contribution is refundable in full.`,
	},
	CancelledUndrawn: {
		label: "Cancelled: no jury could be drawn",
		tone: "neutral",
		explanation: `The appeal was contested, but its jury repeatedly could not be drawn or its money ran short, so the appeal was cancelled: ${SCORE_STANDS}. Contributions to this level are refundable; fully funded proposed scores bear what the draws cost.`,
	},
};

export const CHALLENGE_STATUS_LABEL: Readonly<Record<ChallengeStatus, string>> =
	{
		Queued: "Queued",
		Active: "Before the court",
		Cancelled: "Cancelled",
		Refunded: "Refunded",
		Finalized: "Resolved",
	};

export const DISPUTE_PHASES: readonly { phase: DisputePhase; label: string }[] =
	[
		{ phase: "Open", label: "Case opened" },
		{ phase: "Evidence", label: "Evidence" },
		{ phase: "Commit", label: "Court jurors commit" },
		{ phase: "Reveal", label: "Court jurors reveal" },
		{ phase: "Appeal", label: "Court appeal window" },
		{ phase: "Executable", label: "Ruling executable" },
		{ phase: "Finalized", label: "Ruling final" },
	];

const WORD_BOUNDARY = /(?<=[a-z0-9])(?=[A-Z])/;

/** Turns an identifier used onchain, such as `QuorumFailed`, into "Quorum failed". */
export function sentenceFromName(name: string): string {
	const words = name.split(WORD_BOUNDARY).map((word) => word.toLowerCase());
	const sentence = words.join(" ");
	return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

const CANCEL_REASON_EXPLANATION = new Map(
	Object.entries({
		NoBackedSeat:
			"No curator had staked enough for a seat in time for this round.",
		DraftCapExhausted:
			"The draw ended before it found enough unlocked stake for every seat.",
		RandomnessMissed:
			"The random number did not arrive, or nobody drew the jury, before the deadline.",
		QuorumFailed: "Votes were revealed in time for too few seats.",
		ItemExitedBeforeDraw:
			"The claim was closed or withdrawn before its jury was drawn.",
	}),
);

export function describeCancelReason(reason: string): string {
	const explanation = CANCEL_REASON_EXPLANATION.get(reason);
	return `${sentenceFromName(reason)}.${explanation ? ` ${explanation}` : ""}`;
}

export const SHARED_STAKE_RULE =
	"The jury’s coherent curators share those tokens, except anyone who leaked a vote.";

export const NEW_TOKENS_RULE =
	"When a jury that is not an appeal jury reaches a score, new tokens are created for its pay and shared in the same way.";

export const SHARING_WITHOUT_SCORE =
	"If the jury reaches no score, everyone who revealed a vote and did not leak it shares what missed reveals lose.";

const SHARED_IF_ANYONE_QUALIFIES =
	"Others on the jury share those tokens if they qualify.";

/** The cost of a missed reveal, as the curator in question reads it; `MISSED_REVEAL_RULE` tells anyone else. */
export const MISSED_REVEAL_COST = `If you don't reveal your vote in time, you lose what is left of the stake it locks. ${SHARED_IF_ANYONE_QUALIFIES}`;
export const MISSED_REVEAL_LOSS =
	"A curator who does not reveal a vote in time loses what is left of the stake it locks.";
export const MISSED_REVEAL_RULE = `${MISSED_REVEAL_LOSS} ${SHARED_IF_ANYONE_QUALIFIES}`;

export const NO_MESSAGES_SENT = "This site sends no messages.";

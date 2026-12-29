import type {
	AppealLevel,
	AppealPosition,
	Challenge,
	Claim,
	RelevanceRound,
} from "@truth-post/sdk";
import { type Address, isAddressEqual } from "viem";

type Publication = Pick<
	Claim,
	| "author"
	| "operationalState"
	| "activeChallengeId"
	| "queuedChallengeCount"
	| "withdrawalAvailableAt"
	| "bondAdjustmentEffectiveAt"
>;
type Action =
	| "challenge"
	| "amend"
	| "finalize"
	| "adjust"
	| "apply"
	| "withdraw"
	| "complete";
export function claimActions(
	claim: Publication,
	account: Address | undefined,
	now: bigint,
): Action[] {
	const {
		operationalState: state,
		activeChallengeId,
		queuedChallengeCount,
		bondAdjustmentEffectiveAt,
		withdrawalAvailableAt,
	} = claim;
	if (state === "Draft" || state === "Closed" || state === "Withdrawn")
		return [];
	const actions: Action[] = ["challenge"];
	if (
		state === "Challenged" ||
		activeChallengeId !== null ||
		queuedChallengeCount > 0
	)
		return actions;
	const owner = account && isAddressEqual(account, claim.author);
	if (state === "WithdrawPending") {
		if (withdrawalAvailableAt !== null && now >= withdrawalAvailableAt)
			return ["complete"];
	} else if (state === "PendingEdit") {
		if (owner) actions.push("finalize");
	} else if (state === "Live") {
		if (owner) actions.push("amend");
		if (bondAdjustmentEffectiveAt !== null) {
			if (now >= bondAdjustmentEffectiveAt) actions.push("apply");
		} else if (owner) actions.push("adjust");
		if (owner) actions.push("withdraw");
	}
	return actions;
}

type Queued = Pick<Challenge, "status" | "cancellationWindowEndsAt">;

export function reachedQueueFront<C extends Queued>(
	challenge: C,
): challenge is C & { cancellationWindowEndsAt: bigint } {
	return (
		challenge.status === "Queued" && challenge.cancellationWindowEndsAt !== null
	);
}

export const feeIsShort = (requiredTopUpWei: bigint) => requiredTopUpWei > 0n;

export function queueStep(
	challenge: Queued & Pick<Challenge, "challenger">,
	account: Address | undefined,
	now: bigint,
	requiredTopUpWei: bigint | undefined,
) {
	if (!reachedQueueFront(challenge)) return "wait";
	if (now >= challenge.cancellationWindowEndsAt) {
		if (requiredTopUpWei === undefined) return "wait";
		return feeIsShort(requiredTopUpWei) ? "cancel" : "activate";
	}
	return account && isAddressEqual(account, challenge.challenger)
		? "cancel"
		: "wait";
}

/** Whether anyone may end the whole queue because the court has not taken its front for too long. */
export function queueCanEnd(
	challenge: Queued,
	activeChallengeId: bigint | null,
	now: bigint,
	activationPeriodSeconds: bigint,
): boolean {
	return (
		reachedQueueFront(challenge) &&
		activeChallengeId === null &&
		now >= challenge.cancellationWindowEndsAt + activationPeriodSeconds
	);
}

export function roundStep(
	round: Pick<
		RelevanceRound,
		| "status"
		| "cancelReason"
		| "commitClosesAt"
		| "revealClosesAt"
		| "proofClosesAt"
	>,
	now: bigint,
) {
	if (round.status === "Finalized" || round.cancelReason === "QuorumFailed")
		return "finished";
	if (round.status === "Cancelled") return "returned";
	if (round.status === "Scheduled") return "draft";
	if (now < round.commitClosesAt) return "commit";
	if (now < round.revealClosesAt) return "reveal";
	if (now < round.proofClosesAt) return "proof";
	return "issue";
}

type Slate = Pick<
	AppealLevel,
	"levelStatus" | "outcome" | "admissionClosesAt" | "fundingClosesAt"
> & { positions: readonly Pick<AppealPosition, "fullyFunded">[] };
export function appealStep(
	level: Slate,
	now: bigint,
	finalLevel?: { settled: boolean },
) {
	if (level.levelStatus === "Adjudicated")
		return finalLevel?.settled === false ? "settle" : "finished";
	if (level.levelStatus === "JuryActive") return "wait";
	if (level.levelStatus === "ContestedAwaitingJury") return "schedule";
	if (level.outcome !== "Open" && level.outcome !== "Contested")
		return "finished";
	if (now < level.admissionClosesAt) return "admit";
	if (
		now < level.fundingClosesAt &&
		level.positions.some((position) => !position.fullyFunded)
	)
		return "fund";
	return "resolve";
}

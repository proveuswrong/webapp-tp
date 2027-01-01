import { contractErrorName } from "@truth-post/sdk";
import { BaseError } from "viem";
import { sentenceFromName } from "./round.ts";

export const RANDOM_NUMBER_MISSING =
	"The random number for this draw has not arrived yet.";

const EXPLANATION: Readonly<Record<string, string>> = {
	RandomnessUnavailable: RANDOM_NUMBER_MISSING,
	OutsideWindow: "This step is not open now. Refresh to see what is.",
	WrongStatus:
		"This step is not possible now, perhaps because someone else has just done it. Refresh to see the current state.",
	NothingToActivate:
		"None of this stake has waited long enough, or someone has just activated it.",
	NotDrafted: "This account has no seat on this jury.",
	AlreadyCommitted: "This account has already committed its vote.",
	AlreadyRevealed: "This account has already revealed its vote.",
	NothingWithdrawable:
		"Rounds have spent or reserved all of this money for now.",
	NoticeNotWithdrawable:
		"This withdrawal was not announced, or it is too early or too late for it.",
	Paused: "The operator has paused this for now.",
	DepositCapReached:
		"The contracts hold as much as they may for now, so they refuse this deposit.",
	BondCapExceeded: "This bond is higher than the limit for one claim.",
	InsufficientBalance: "This account does not have enough tokens.",
	InsufficientAllowance:
		"The amount approved for staking is too small. Approve it first.",
};

export function refusal(cause: unknown): string | undefined {
	if (!(cause instanceof BaseError)) return undefined;
	const name = contractErrorName(cause);
	if (name === undefined) return cause.shortMessage;
	return (
		EXPLANATION[name] ?? `The contract refused this: ${sentenceFromName(name)}.`
	);
}

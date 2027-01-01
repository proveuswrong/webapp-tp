import type { NewsPoolDefaults } from "@truth-post/sdk";
import { CHALLENGE_TAX } from "./labels.ts";

export type PoolParameter = Exclude<keyof NewsPoolDefaults, "illustrativeOnly">;

/** What each parameter of a pool is called, wherever it is read or entered. */
export const PARAMETER_LABEL = {
	minAuthorBondWei: "Minimum author bond",
	withdrawalCooldownSeconds: "Withdrawal cooldown",
	protocolGracePeriodSeconds: "Grace period of a bond adjustment",
	minChallengeStakeWei: "Minimum counter-stake",
	challengeTaxBps: `${CHALLENGE_TAX}, as a share of the bond`,
	counterStakeAuthorSplitBps:
		"Author's share of a counter-stake lost on the merits",
	ddrTimeoutSeconds: "Court timeout",
	seatSize: "Stake per seat",
	roundTargetSize: "Target seats per round",
	cadenceSeconds: "Round cadence",
	commitWindowSeconds: "Commit window",
	revealWindowSeconds: "Reveal window",
	proofWindowSeconds: "Proof window",
	randomnessDeadlineSeconds: "Time allowed for the draw",
	coherenceKWad: "Coherence constant",
	epsilonSigmaWad: "Dispersion floor",
	leakSlashMultiplier: "Leak penalty multiplier",
	ethFeePerSeatWei: "Service fee per seat",
	appealAdmissionSeconds: "Appeal admission window",
	appealFundingSeconds: "Appeal funding window",
	appealContributionMultiplierWad: "Appeal contribution multiplier",
	minFirstContributionWei: "Minimum first contribution to a proposed score",
	maxRandomnessFeeWei: "Most a random number for a draw may cost",
	authorReputationDecayBpsPerEpoch: "Reputation decay per epoch",
	authorReputationDecayEpochSeconds: "Reputation epoch",
	authorBustSlashBps: "Reputation lost when debunked",
	authorChallengeFailedRepReward:
		"Reputation gained when the court rejects a challenge",
} as const satisfies Record<PoolParameter, string>;

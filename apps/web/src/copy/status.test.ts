import assert from "node:assert/strict";
import { test } from "node:test";
import type { Claim } from "@truth-post/sdk";
import { claimStatus, earlierRevisionRecord } from "./status.ts";

const liveUnchallenged: Claim = {
	deploymentId: "31337:0x0",
	poolId: 1n,
	claimId: 7n,
	author: "0x0000000000000000000000000000000000000001",
	claimTemplateVersion: 1,
	evidencePolicyVersion: 1,
	articleBodyCid: "body",
	claimManifestCid: "manifest",
	initialEvidenceCids: [],
	revisionHistoryCid: "history",
	currentRevision: 1,
	revisions: [],
	authorBondWei: 10n ** 17n,
	pendingBondAdjustmentWei: null,
	bondAdjustmentEffectiveAt: null,
	withdrawalAvailableAt: null,
	pausedWithdrawalSeconds: null,
	operationalState: "Live",
	preChallengeOperationalState: null,
	adjudicationOutcome: "Unchallenged",
	adjudicationSource: "None",
	lastResolvedAdjudicationOutcome: null,
	lastResolvedChallengeId: null,
	lastResolvedRevision: null,
	winningChallengeReason: null,
	confidenceIntegral: 0n,
	lastConfidenceAccrualBlock: 0n,
	confidenceAccrualState: "Accruing",
	activeChallengeId: null,
	queuedChallengeCount: 0,
	relevanceScore: null,
	hasFinalizedRoundForCurrentRevision: false,
	nextRelevanceRoundAt: null,
	createdAtBlock: 0n,
	updatedAtBlock: 0n,
};

const debunked = (overrides: Partial<Claim>): Claim => ({
	...liveUnchallenged,
	operationalState: "Closed",
	adjudicationOutcome: "Debunked",
	confidenceAccrualState: "Terminated",
	...overrides,
});

test("a debunked claim names the winning reason, including NonFalsifiable", () => {
	const status = claimStatus(
		debunked({
			adjudicationSource: "DDR",
			winningChallengeReason: "NonFalsifiable",
		}),
	);
	assert.equal(status.label, "Debunked: nothing could prove it false");
	assert.match(status.explanation, /nothing could prove the claim false/);
});

test("a challenge that failed by a missed deadline or a refusal is distinguished from one that failed on the merits", () => {
	const failed = {
		...liveUnchallenged,
		adjudicationOutcome: "ChallengeFailed" as const,
	};
	assert.equal(
		claimStatus({ ...failed, adjudicationSource: "DDR" }).label,
		"Challenge failed",
	);
	assert.equal(
		claimStatus({ ...failed, adjudicationSource: "Timeout" }).label,
		"Challenge failed: court missed its deadline",
	);
	const refused = claimStatus({ ...failed, adjudicationSource: "Refusal" });
	assert.equal(refused.label, "Challenge failed without a verdict");
	assert.match(refused.explanation, /not a finding on the merits/);
});

test("an unchallenged claim says that absence of challenge is not evidence the claim is true", () => {
	const status = claimStatus(liveUnchallenged);
	assert.equal(status.label, "Unchallenged");
	assert.match(status.explanation, /not evidence that the claim is true/);
});

test("after a revision the earlier revision's resolved challenge stays attached to that revision", () => {
	const revised = {
		...liveUnchallenged,
		currentRevision: 2,
		lastResolvedAdjudicationOutcome: "ChallengeFailed" as const,
		lastResolvedRevision: 1,
	};
	assert.equal(claimStatus(revised).label, "Unchallenged");
	assert.match(
		earlierRevisionRecord(revised) ?? "",
		/On revision 1, a challenge failed\. .*not the current revision 2/,
	);
	assert.equal(
		earlierRevisionRecord({ ...revised, lastResolvedRevision: 2 }),
		null,
	);
});

test("a challenged claim in a queued challenge's cancellation window does not claim a case is before the court", () => {
	const challenged = {
		...liveUnchallenged,
		operationalState: "Challenged" as const,
		confidenceAccrualState: "Paused" as const,
	};
	const inWindow = claimStatus({ ...challenged, activeChallengeId: null });
	assert.doesNotMatch(inWindow.explanation, /before the external court/);
	assert.match(inWindow.explanation, /cancellation window/);
	assert.match(
		claimStatus({ ...challenged, activeChallengeId: 3n }).explanation,
		/before the external court/,
	);
});

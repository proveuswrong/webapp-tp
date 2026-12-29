import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Address, Hex } from "viem";
import {
	buildPoolFeed,
	type Claim,
	computeConfidencePercentiles,
	evaluateConfidenceAtBlock,
	FEED_FILTER_POLICY_VERSION,
	FEED_RANKING_POLICY_VERSION,
	type FeedResponse,
	type FeedView,
	fraction,
	isArchiveEligible,
	isMainFeedEligible,
	isPendingViewEligible,
	isUnderDisputeEligible,
} from "../src/index.ts";

const POOL_ID = 1n;
const DEPLOYMENT_ID = "31337:0x1111111111111111111111111111111111111111";
const AUTHOR = "0x2222222222222222222222222222222222222222" as Address;
const TARGET_HASH = `0x${"aa".repeat(32)}` as Hex;

function makeClaim(overrides: Partial<Claim> & { claimId: bigint }): Claim {
	const currentRevision = overrides.currentRevision ?? 1;
	const relevanceScore =
		overrides.relevanceScore === undefined
			? fraction(500n, 1000n)
			: overrides.relevanceScore;
	const hasFinalizedRoundForCurrentRevision =
		overrides.hasFinalizedRoundForCurrentRevision ?? relevanceScore !== null;

	return {
		deploymentId: DEPLOYMENT_ID,
		poolId: POOL_ID,
		author: AUTHOR,
		claimTemplateVersion: 1,
		evidencePolicyVersion: 1,
		articleBodyCid: "bafybody",
		claimManifestCid: "bafymanifest",
		initialEvidenceCids: ["bafyev1"],
		revisionHistoryCid: "bafyhist",
		currentRevision,
		revisions: overrides.revisions ?? [
			{
				revision: currentRevision,
				targetId: TARGET_HASH,
				articleBodyCid: "bafybody",
				claimManifestCid: "bafymanifest",
				initialEvidenceCids: ["bafyev1"],
				revisionHistoryCid: "bafyhist",
				claimTemplateVersion: 1,
				evidencePolicyVersion: 1,
				publishedAt: 1_700_000_000n,
				publishedAtBlock: 100n,
				adoptedScore: relevanceScore,
				adoptedScoreOrigin: relevanceScore === null ? null : "Jury",
				adoptedRoundId: relevanceScore === null ? null : 1n,
				finalizedRoundCount: hasFinalizedRoundForCurrentRevision ? 1 : 0,
			},
		],
		authorBondWei: 10n,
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
		lastConfidenceAccrualBlock: 100n,
		confidenceAccrualState: "Accruing",
		activeChallengeId: null,
		queuedChallengeCount: 0,
		relevanceScore,
		hasFinalizedRoundForCurrentRevision,
		nextRelevanceRoundAt: null,
		createdAtBlock: 100n,
		updatedAtBlock: 100n,
		...overrides,
	};
}

const confidenceAt = (claim: Claim, block: bigint) =>
	evaluateConfidenceAtBlock(claim, block).rawConfidence;

describe("confidence accumulation (Flow C)", () => {
	it("accrues linearly while Live and pauses or terminates in other states", () => {
		const live = makeClaim({
			claimId: 1n,
			confidenceIntegral: 50n,
			authorBondWei: 10n,
			lastConfidenceAccrualBlock: 100n,
			operationalState: "Live",
			confidenceAccrualState: "Accruing",
		});
		assert.equal(confidenceAt(live, 100n), 50n);
		assert.equal(confidenceAt(live, 115n), 200n);
		assert.equal(confidenceAt(live, 90n), 50n);

		const paused = makeClaim({
			claimId: 2n,
			confidenceIntegral: 50n,
			authorBondWei: 10n,
			lastConfidenceAccrualBlock: 100n,
			operationalState: "Challenged",
			confidenceAccrualState: "Paused",
		});
		assert.equal(confidenceAt(paused, 200n), 50n);

		const withdrawn = makeClaim({
			claimId: 3n,
			confidenceIntegral: 75n,
			authorBondWei: 10n,
			lastConfidenceAccrualBlock: 100n,
			operationalState: "Withdrawn",
			confidenceAccrualState: "Terminated",
		});
		assert.equal(confidenceAt(withdrawn, 200n), 75n);
	});
});

describe("confidence percentiles (Flow I)", () => {
	it("matches the blueprint vector (10, 20, 20, 40) exactly", () => {
		const result = computeConfidencePercentiles([
			{ claimId: 1n, rawConfidence: 10n },
			{ claimId: 2n, rawConfidence: 20n },
			{ claimId: 3n, rawConfidence: 20n },
			{ claimId: 4n, rawConfidence: 40n },
		]);
		assert.deepEqual(result.get(1n), { numerator: 1n, denominator: 8n });
		assert.deepEqual(result.get(2n), { numerator: 1n, denominator: 2n });
		assert.deepEqual(result.get(3n), { numerator: 1n, denominator: 2n });
		assert.deepEqual(result.get(4n), { numerator: 7n, denominator: 8n });
	});

	it("returns 1/2 for every claim when all scores tie", () => {
		const result = computeConfidencePercentiles([
			{ claimId: 1n, rawConfidence: 100n },
			{ claimId: 2n, rawConfidence: 100n },
			{ claimId: 3n, rawConfidence: 100n },
		]);
		for (const id of [1n, 2n, 3n]) {
			assert.deepEqual(result.get(id), { numerator: 1n, denominator: 2n });
		}
	});

	it("returns an empty map for an empty set", () => {
		const result = computeConfidencePercentiles([]);
		assert.equal(result.size, 0);
	});
});

describe("feed eligibility and ranking (Flow I)", () => {
	it("keeps an adopted 0.00 score eligible while excluding an absent score", () => {
		const zeroScore = makeClaim({
			claimId: 1n,
			relevanceScore: fraction(0n, 1000n),
			hasFinalizedRoundForCurrentRevision: true,
		});
		const absentScore = makeClaim({
			claimId: 2n,
			relevanceScore: null,
			hasFinalizedRoundForCurrentRevision: false,
		});
		const unfinalizedWithScore = makeClaim({
			claimId: 3n,
			relevanceScore: fraction(500n, 1000n),
			hasFinalizedRoundForCurrentRevision: false,
		});
		const finalizedWithoutScore = makeClaim({
			claimId: 4n,
			relevanceScore: null,
			hasFinalizedRoundForCurrentRevision: true,
		});

		assert.equal(isMainFeedEligible(zeroScore), true);
		assert.equal(isMainFeedEligible(absentScore), false);
		assert.equal(isPendingViewEligible(absentScore), true);
		assert.equal(isMainFeedEligible(unfinalizedWithScore), false);
		assert.equal(isMainFeedEligible(finalizedWithoutScore), false);
		assert.equal(isPendingViewEligible(finalizedWithoutScore), true);
	});

	it("never inherits an older revision score after an amendment", () => {
		const amended = makeClaim({
			claimId: 10n,
			currentRevision: 2,
			relevanceScore: null,
			hasFinalizedRoundForCurrentRevision: false,
			revisions: [
				{
					revision: 1,
					targetId: TARGET_HASH,
					articleBodyCid: "bafybody1",
					claimManifestCid: "bafymanifest1",
					initialEvidenceCids: ["bafyev1"],
					revisionHistoryCid: "bafyhist1",
					claimTemplateVersion: 1,
					evidencePolicyVersion: 1,
					publishedAt: 1_700_000_000n,
					publishedAtBlock: 100n,
					adoptedScore: fraction(900n, 1000n),
					adoptedScoreOrigin: "Jury",
					adoptedRoundId: 1n,
					finalizedRoundCount: 1,
				},
				{
					revision: 2,
					targetId: TARGET_HASH,
					articleBodyCid: "bafybody2",
					claimManifestCid: "bafymanifest2",
					initialEvidenceCids: ["bafyev2"],
					revisionHistoryCid: "bafyhist2",
					claimTemplateVersion: 1,
					evidencePolicyVersion: 1,
					publishedAt: 1_700_001_000n,
					publishedAtBlock: 150n,
					adoptedScore: null,
					adoptedScoreOrigin: null,
					adoptedRoundId: null,
					finalizedRoundCount: 0,
				},
			],
		});

		assert.equal(isMainFeedEligible(amended), false);
		assert.equal(isPendingViewEligible(amended), true);
	});

	it("routes challenged, debunked and withdrawn claims out of the main feed", () => {
		const challenged = makeClaim({
			claimId: 1n,
			operationalState: "Challenged",
			confidenceAccrualState: "Paused",
		});
		const debunked = makeClaim({
			claimId: 2n,
			operationalState: "Closed",
			adjudicationOutcome: "Debunked",
			adjudicationSource: "DDR",
			winningChallengeReason: "NonFalsifiable",
			confidenceAccrualState: "Terminated",
		});
		const withdrawn = makeClaim({
			claimId: 3n,
			operationalState: "Withdrawn",
			confidenceAccrualState: "Terminated",
		});
		const defended = makeClaim({
			claimId: 4n,
			operationalState: "Live",
			adjudicationOutcome: "ChallengeFailed",
			adjudicationSource: "DDR",
		});
		const liveButDebunked = makeClaim({
			claimId: 5n,
			operationalState: "Live",
			adjudicationOutcome: "Debunked",
			adjudicationSource: "DDR",
		});

		assert.equal(isMainFeedEligible(challenged), false);
		assert.equal(isUnderDisputeEligible(challenged), true);
		assert.equal(isArchiveEligible(challenged), false);
		assert.equal(isMainFeedEligible(debunked), false);
		assert.equal(isUnderDisputeEligible(debunked), false);
		assert.equal(isArchiveEligible(debunked), true);
		assert.equal(isMainFeedEligible(withdrawn), false);
		assert.equal(isArchiveEligible(withdrawn), true);
		assert.equal(isMainFeedEligible(defended), true);
		assert.equal(isUnderDisputeEligible(defended), false);
		assert.equal(isArchiveEligible(defended), false);
		assert.equal(isMainFeedEligible(liveButDebunked), false);
		assert.equal(isPendingViewEligible(liveButDebunked), false);
		const claims = [challenged, debunked, withdrawn, defended];
		assert.deepEqual(idsOf(feedOf(claims, "dispute")), [1n]);
		assert.deepEqual(idsOf(feedOf(claims, "archive")).sort(), [2n, 3n]);
	});

	it("orders main feed by relevance * percentile by default and by relevance only when requested", () => {
		const lowConfidenceHighRel = makeClaim({
			claimId: 1n,
			confidenceIntegral: 10n,
			authorBondWei: 0n,
			relevanceScore: fraction(900n, 1000n),
			createdAtBlock: 200n,
		});
		const highConfidenceMidRel = makeClaim({
			claimId: 2n,
			confidenceIntegral: 40n,
			authorBondWei: 0n,
			relevanceScore: fraction(600n, 1000n),
			createdAtBlock: 50n,
		});
		const midConfidenceTieA = makeClaim({
			claimId: 3n,
			confidenceIntegral: 20n,
			authorBondWei: 0n,
			relevanceScore: fraction(700n, 1000n),
			createdAtBlock: 100n,
		});
		const midConfidenceTieB = makeClaim({
			claimId: 4n,
			confidenceIntegral: 20n,
			authorBondWei: 0n,
			relevanceScore: fraction(500n, 1000n),
			createdAtBlock: 180n,
		});
		const excludedChallenged = makeClaim({
			claimId: 5n,
			confidenceIntegral: 9999n,
			authorBondWei: 0n,
			operationalState: "Challenged",
			confidenceAccrualState: "Paused",
			relevanceScore: fraction(999n, 1000n),
		});
		const foreignPoolClaim = makeClaim({
			claimId: 6n,
			poolId: 99n,
			confidenceIntegral: 9999n,
			authorBondWei: 0n,
			relevanceScore: fraction(999n, 1000n),
		});
		const foreignDeploymentClaim = makeClaim({
			claimId: 7n,
			deploymentId: "chain-31337-0xother",
			confidenceIntegral: 9999n,
			authorBondWei: 0n,
			relevanceScore: fraction(999n, 1000n),
		});

		const claims = [
			lowConfidenceHighRel,
			highConfidenceMidRel,
			midConfidenceTieA,
			midConfidenceTieB,
			excludedChallenged,
			foreignPoolClaim,
			foreignDeploymentClaim,
		];

		const weighted = buildPoolFeed({
			deploymentId: DEPLOYMENT_ID,
			poolId: 1n,
			claims,
			view: "main",
			asOfBlock: 200n,
		});
		assert.equal(weighted.order, "relevance_weighted_by_confidence");
		assert.equal(weighted.eligibleCount, 4);
		assert.deepEqual(
			weighted.items.map((item) => item.claim.claimId),
			[2n, 3n, 4n, 1n],
		);
		assert.deepEqual(weighted.items[0]?.feedScore, {
			numerator: 21n,
			denominator: 40n,
		});
		assert.deepEqual(weighted.items[3]?.confidencePercentile, {
			numerator: 1n,
			denominator: 8n,
		});

		const relevanceOnly = buildPoolFeed({
			deploymentId: DEPLOYMENT_ID,
			poolId: 1n,
			claims,
			view: "main",
			order: "relevance_only",
			asOfBlock: 200n,
		});
		assert.equal(relevanceOnly.order, "relevance_only");
		assert.deepEqual(
			relevanceOnly.items.map((item) => item.claim.claimId),
			[1n, 3n, 2n, 4n],
		);
	});

	it("orders by relevance alone when all main-feed confidences tie without applying recency", () => {
		const olderHigherRel = makeClaim({
			claimId: 1n,
			confidenceIntegral: 50n,
			authorBondWei: 0n,
			relevanceScore: fraction(800n, 1000n),
			createdAtBlock: 10n,
		});
		const newerLowerRel = makeClaim({
			claimId: 2n,
			confidenceIntegral: 50n,
			authorBondWei: 0n,
			relevanceScore: fraction(400n, 1000n),
			createdAtBlock: 199n,
		});

		const feed = buildPoolFeed({
			deploymentId: DEPLOYMENT_ID,
			poolId: 1n,
			claims: [newerLowerRel, olderHigherRel],
			view: "main",
			asOfBlock: 200n,
		});
		assert.deepEqual(
			feed.items.map((i) => i.claim.claimId),
			[1n, 2n],
		);
		assert.deepEqual(feed.items[0]?.confidencePercentile, {
			numerator: 1n,
			denominator: 2n,
		});
		assert.equal(
			feed.feedId,
			`${DEPLOYMENT_ID}:1:main:relevance_weighted_by_confidence@200`,
		);
		assert.equal(feed.filterPolicyVersion, FEED_FILTER_POLICY_VERSION);
		assert.equal(feed.rankingPolicyVersion, FEED_RANKING_POLICY_VERSION);
		assert.equal(Number.isNaN(Date.parse(feed.generatedAt)), false);

		const deterministicGeneratedAt = "2026-12-28T15:00:00.000Z";
		const deterministicFeed = buildPoolFeed({
			deploymentId: DEPLOYMENT_ID,
			poolId: 1n,
			claims: [newerLowerRel, olderHigherRel],
			view: "main",
			asOfBlock: 200n,
			generatedAt: deterministicGeneratedAt,
		});
		assert.equal(deterministicFeed.generatedAt, deterministicGeneratedAt);
	});

	it("requires each main feed condition on its own", () => {
		const eligible = makeClaim({ claimId: 1n });
		assert.equal(isMainFeedEligible(eligible), true);
		const oneConditionLost: Partial<Claim>[] = [
			{ operationalState: "PendingEdit" },
			{ operationalState: "WithdrawPending" },
			{ operationalState: "Challenged" },
			{ operationalState: "Withdrawn" },
			{ operationalState: "Closed" },
			{ adjudicationOutcome: "Debunked" },
			{ hasFinalizedRoundForCurrentRevision: false },
			{ relevanceScore: null },
		];
		for (const lost of oneConditionLost) {
			assert.equal(
				isMainFeedEligible({ ...eligible, ...lost }),
				false,
				JSON.stringify(lost),
			);
		}
	});

	const feedOf = (claims: readonly Claim[], view: FeedView, asOfBlock = 200n) =>
		buildPoolFeed({
			deploymentId: DEPLOYMENT_ID,
			poolId: POOL_ID,
			claims,
			view,
			asOfBlock,
		});
	const idsOf = (feed: FeedResponse) =>
		feed.items.map((item) => item.claim.claimId);

	it("lists editing and withdrawing claims as pending, never in the ranked feed", () => {
		const editing = makeClaim({ claimId: 1n, operationalState: "PendingEdit" });
		const leaving = makeClaim({
			claimId: 2n,
			operationalState: "WithdrawPending",
		});
		const claims = [editing, leaving];
		assert.deepEqual(idsOf(feedOf(claims, "main")), []);
		assert.deepEqual(idsOf(feedOf(claims, "pending")).sort(), [1n, 2n]);
	});

	it("keeps an exited claim in the archive even with the highest recorded score", () => {
		const best = fraction(1000n, 1000n);
		const exits: Partial<Claim>[] = [
			{ operationalState: "Withdrawn" },
			{
				operationalState: "Closed",
				adjudicationOutcome: "Debunked",
				adjudicationSource: "DDR",
			},
		];
		const claims = exits.map((exit, index) =>
			makeClaim({
				claimId: BigInt(index + 1),
				relevanceScore: best,
				confidenceAccrualState: "Terminated",
				...exit,
			}),
		);
		assert.deepEqual(idsOf(feedOf(claims, "main")), []);
		assert.deepEqual(idsOf(feedOf(claims, "pending")), []);
		assert.deepEqual(idsOf(feedOf(claims, "archive")).sort(), [1n, 2n]);
	});

	it("sets no bond threshold: one wei qualifies with a score, a fortune without one does not", () => {
		const oneWei = makeClaim({ claimId: 1n, authorBondWei: 1n });
		const fortune = makeClaim({
			claimId: 2n,
			authorBondWei: 10n ** 24n,
			relevanceScore: null,
		});
		assert.deepEqual(idsOf(feedOf([oneWei, fortune], "main")), [1n]);
	});

	it("keeps reranking scored claims by confidence while no relevance round is scheduled", () => {
		const paused = { nextRelevanceRoundAt: null };
		const early = makeClaim({
			claimId: 1n,
			confidenceIntegral: 500n,
			lastConfidenceAccrualBlock: 100n,
			authorBondWei: 1n,
			...paused,
		});
		const heavier = makeClaim({
			claimId: 2n,
			confidenceIntegral: 0n,
			lastConfidenceAccrualBlock: 100n,
			authorBondWei: 10n,
			...paused,
		});
		const unassessed = makeClaim({
			claimId: 3n,
			relevanceScore: null,
			...paused,
		});
		const rankingAt = (block: bigint) =>
			idsOf(
				feedOf(
					[early, heavier, unassessed].map((claim) => ({
						...claim,
						confidenceIntegral: confidenceAt(claim, block),
					})),
					"main",
					block,
				),
			);
		assert.deepEqual(rankingAt(101n), [1n, 2n]);
		assert.deepEqual(rankingAt(1000n), [2n, 1n]);
	});

	it("ranks without allocating funds or changing the records it reads", () => {
		const claims = [
			makeClaim({ claimId: 2n }),
			makeClaim({ claimId: 1n, relevanceScore: fraction(900n, 1000n) }),
		];
		const recorded = structuredClone(claims);
		const feed = feedOf(claims, "main");
		assert.deepEqual(claims, recorded);
		assert.equal(feed.poolId, POOL_ID);
		assert.deepEqual(idsOf(feed), [1n, 2n]);
		assert.strictEqual(feed.items[1]?.claim, claims[0]);
		assert.deepEqual(Object.keys(feed.items[0] ?? {}).sort(), [
			"claim",
			"confidencePercentile",
			"feedScore",
			"rawConfidence",
			"relevanceScore",
			"winningChallengeReason",
		]);
	});
});

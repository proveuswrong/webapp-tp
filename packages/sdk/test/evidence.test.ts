import assert from "node:assert/strict";
import { test } from "node:test";
import { createFixtureDataset, evidenceForChallenge } from "../src/index.ts";

test("evidence from another claim version, or added after the challenge, stays out of its dispute", () => {
	const { challenges, evidence } = createFixtureDataset();
	const [filed] = evidence;
	const challenge = challenges.find(
		(item) => item.challengeId === filed?.challengeId,
	);
	assert.ok(filed && challenge?.counterEvidenceId);
	const { counterEvidenceId, challengedRevision, claimId } = challenge;
	const beforehand = {
		...filed,
		itemId: counterEvidenceId - 1n,
		challengeId: null,
	};
	const candidates = [
		beforehand,
		{ ...beforehand, revision: challengedRevision + 1 },
		{ ...beforehand, itemId: counterEvidenceId + 1n },
		{ ...beforehand, claimId: claimId + 1n },
		{ ...beforehand, deploymentId: "elsewhere" },
	];
	assert.deepEqual(evidenceForChallenge(candidates, challenge), [beforehand]);
});

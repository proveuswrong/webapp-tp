import type { Challenge, EvidenceItem } from "./types.ts";

/**
 * The evidence the jurors of `challenge` should see: everything filed under it, and what the author
 * added to the same claim revision before the challenge was filed.
 */
export function evidenceForChallenge(
	evidence: readonly EvidenceItem[],
	challenge: Challenge,
): readonly EvidenceItem[] {
	const {
		deploymentId,
		claimId,
		challengeId,
		challengedRevision,
		counterEvidenceId,
	} = challenge;
	return evidence.filter((item) => {
		if (item.deploymentId !== deploymentId || item.claimId !== claimId)
			return false;
		if (item.challengeId !== null) return item.challengeId === challengeId;
		return (
			item.revision === challengedRevision &&
			counterEvidenceId !== null &&
			item.itemId < counterEvidenceId
		);
	});
}

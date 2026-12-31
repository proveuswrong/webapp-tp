import {
	type ChallengeStatement,
	challengeDocument,
	cidToContentHash,
	type EvidenceItemDocument,
	evidenceDocument,
	isValidCid,
} from "@truth-post/content";

/** Reads what a party files as evidence: a described source, or a challenge statement that points to its evidence. */
export async function readEvidenceDocument(
	text: string,
): Promise<EvidenceItemDocument | ChallengeStatement> {
	try {
		return challengeDocument.read(text);
	} catch {
		return evidenceDocument.read(text);
	}
}

/** Whether the identifier and the hash recorded on chain name the same document. */
export function namesOneDocument({
	uriOrCid,
	contentHash,
}: Pick<EvidenceItemDocument, "uriOrCid" | "contentHash">): boolean {
	return isValidCid(uriOrCid) && cidToContentHash(uriOrCid) === contentHash;
}

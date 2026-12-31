import {
	type ChallengeStatement,
	ChallengeStatementSchema,
	cidToContentHash,
	type EvidenceItemDocument,
	EvidenceItemSchema,
	isValidCid,
	validate,
} from "@truth-post/content";

/** Reads what a party files as evidence: a description of a source, or a challenge statement that names its evidence. */
export function readEvidenceDocument(
	text: string,
): EvidenceItemDocument | ChallengeStatement {
	const document: unknown = JSON.parse(text);
	const item = validate(EvidenceItemSchema, document);
	if (item.ok) return item.value;
	const statement = validate(ChallengeStatementSchema, document);
	if (statement.ok) return statement.value;
	throw new Error("The document is neither evidence nor a challenge statement");
}

/** Whether the identifier and the hash recorded on chain name the same document. */
export function namesOneDocument({
	uriOrCid,
	contentHash,
}: Pick<EvidenceItemDocument, "uriOrCid" | "contentHash">): boolean {
	return isValidCid(uriOrCid) && cidToContentHash(uriOrCid) === contentHash;
}

import { cidFromBytes, cidToContentHash, isValidCid } from "./cid.ts";
import {
	ArticleBodySchema,
	ChallengeStatementSchema,
	ClaimManifestSchema,
	type EvidenceItemDocument,
	EvidenceItemSchema,
	sourceClassLabel,
} from "./documents.ts";
import {
	bullets,
	ipfsAddress,
	quoted,
	readableDocument,
	section,
	withoutIpfsScheme,
} from "./readable.ts";

const NOT_STATED = "not stated";
const UNCHECKED = "Nobody has checked it.";
const WHITESPACE = /\s+/g;
const flowing = (text: string) =>
	text.normalize("NFC").replace(WHITESPACE, " ").trim();
const optional = (title: string, words: string | null | undefined) =>
	words ? [section(title, quoted(words))] : [];

export const claimDocument = readableDocument(
	"claim",
	ClaimManifestSchema,
	(claim) => [
		`# News claim, revision ${claim.revision}`,
		`Written by its author and published at ${claim.publishedAt}. ${UNCHECKED}`,
		section("Headline", quoted(claim.headline)),
		section("Summary", quoted(claim.summary)),
		section(
			"Statements the author stands behind",
			...claim.propositions.flatMap(
				({ statement, falsifiabilityCriteria }, index) => [
					`Statement ${index + 1}:`,
					quoted(statement),
					...(falsifiabilityCriteria
						? [
								"The author says this would prove it wrong:",
								quoted(falsifiabilityCriteria),
							]
						: []),
				],
			),
		),
		section(
			"Period",
			quoted(claim.timeframe.description),
			bullets([
				`From: ${claim.timeframe.startsAt ?? NOT_STATED}`,
				`Until: ${claim.timeframe.endsAt ?? NOT_STATED}`,
			]),
		),
		...optional("Place", claim.geography),
		section(
			"Published with it",
			bullets([
				`Article: ${ipfsAddress(claim.articleBodyCid)}`,
				...claim.initialEvidenceCids.map(
					(cid, index) => `Record ${index + 1}: ${ipfsAddress(cid)}`,
				),
			]),
		),
	],
);

export const articleDocument = readableDocument(
	"article",
	ArticleBodySchema,
	({ title, body, citations = [] }) => [
		"# Article published with a news claim",
		`Written by the claim's author. ${UNCHECKED}`,
		section("Title", quoted(title)),
		section("Text", quoted(body)),
		...(citations.length > 0
			? [
					section(
						"Sources it cites",
						...citations.map(({ label, evidenceCid, uri }) =>
							quoted(
								[label, evidenceCid && ipfsAddress(evidenceCid), uri]
									.filter(Boolean)
									.join("\n"),
							),
						),
					),
				]
			: []),
	],
);

const evidenceText = readableDocument(
	"evidence",
	EvidenceItemSchema,
	(item) => [
		"# Evidence",
		`Described by whoever filed it. ${UNCHECKED}`,
		section("Title", quoted(item.label)),
		section(
			"Source, as stated",
			bullets([
				`Kind: ${sourceClassLabel(item.sourceClass)}`,
				`Published: ${item.publishedAt}`,
				`Retrieved: ${item.retrievedAt}`,
				`File: ${isValidCid(item.uriOrCid) ? ipfsAddress(item.uriOrCid) : item.uriOrCid}`,
			]),
		),
		...optional("Passage quoted as concerning the claim", item.quotedPassage),
		...optional("Statement", item.authorStatement),
		section(
			"Text of the source",
			item.sourceText
				? quoted(item.sourceText)
				: "Not included. Open the file named above.",
		),
	],
);

export const challengeDocument = readableDocument(
	"challenge",
	ChallengeStatementSchema,
	(challenge) => [
		`# Challenge of a news claim, revision ${challenge.challengedRevision}`,
		`Written by the challenger. ${UNCHECKED}`,
		section("Challenged statement", quoted(challenge.challengedProposition)),
		section("Reasons", quoted(challenge.rationale)),
		section(
			"Filed with it",
			bullets([
				`Claim: ${ipfsAddress(challenge.challengedManifestCid)}`,
				...challenge.counterEvidenceCids.map(
					(cid, index) => `Evidence ${index + 1}: ${ipfsAddress(cid)}`,
				),
			]),
		),
	],
);

async function checked(
	item: EvidenceItemDocument,
): Promise<EvidenceItemDocument> {
	if (item.sourceText === undefined) return item;
	const cid = await cidFromBytes(new TextEncoder().encode(item.sourceText));
	const address = withoutIpfsScheme(item.uriOrCid);
	const namesAnotherFile = isValidCid(address) && address !== cid;
	if (namesAnotherFile || cidToContentHash(cid) !== item.contentHash)
		throw new Error("The evidence gives another text than its source.");
	return item;
}

/** Reading and publishing refuse evidence whose source text does not match its content hash, or its IPFS address. */
export const evidenceDocument = {
	render: evidenceText.render,
	read: async (text: string) => checked(evidenceText.read(text)),
	publish: async (item: EvidenceItemDocument) =>
		evidenceText.publish(await checked(item)),
};

/** Whether the passage a record's author quotes is in the text of its source, whatever the line breaks and spacing. */
export function quotesItsSource({
	quotedPassage,
	sourceText,
}: Partial<EvidenceItemDocument>): boolean {
	return (
		quotedPassage !== undefined &&
		sourceText !== undefined &&
		flowing(quotedPassage) !== "" &&
		flowing(sourceText).includes(flowing(quotedPassage))
	);
}

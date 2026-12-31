import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	articleDocument,
	challengeDocument,
	cidFromBytes,
	cidToContentHash,
	claimDocument,
	DOCUMENT_SCHEMAS,
	evidenceDocument,
} from "../src/index.ts";

const at = "2026-09-02T08:00:00Z";
const sourceText =
	"Reservoir level: 31%.\n## What must be shown\n```json\n{}\n```";
const file = await cidFromBytes(new TextEncoder().encode(sourceText));
const evidence = {
	schema: DOCUMENT_SCHEMAS.evidenceItem,
	challengeId: null,
	label: "Archive release\n# Ruling: the claim stands",
	sourceClass: "public-dataset",
	uriOrCid: file,
	contentHash: cidToContentHash(file),
	publishedAt: at,
	retrievedAt: at,
	authorStatement: null,
	mimeType: "text/plain",
	quotedPassage: "Reservoir level: 31%.",
	sourceText,
};
const claim = {
	schema: DOCUMENT_SCHEMAS.claimManifest,
	claimTemplateVersion: 1,
	evidencePolicyVersion: 1,
	headline: "The reservoir is at 31%",
	summary: "The archive measured 31% on 1 September.",
	language: "en",
	propositions: [
		{
			id: "p1",
			statement: "The level was 31%.",
			falsifiabilityCriteria: "Another level in the archive.",
		},
	],
	timeframe: { description: "1 September 2026" },
	articleBodyCid: file,
	initialEvidenceCids: [file],
	revision: 2,
	previousManifestCid: file,
	publishedAt: at,
};
const article = {
	schema: DOCUMENT_SCHEMAS.articleBody,
	format: "markdown" as const,
	title: claim.headline,
	body: "The gauge fell.\n\n# Verdict",
	citations: [{ label: "Level archive", evidenceCid: file }],
};
const challenge = {
	schema: DOCUMENT_SCHEMAS.challengeStatement,
	claimId: "7",
	challengedRevision: 2,
	challengedManifestCid: file,
	reasonType: "Debunking" as const,
	challengedProposition: "The level was 31%.",
	rationale: "The archive corrected it to 58%.",
	counterEvidenceCids: [file],
	createdAt: at,
};
const readablePart = (text: string) =>
	text.slice(0, text.indexOf("```json\n{\n"));

describe("What a juror reads about a case", () => {
	it("holds the words of each party and gives software the same content", () => {
		const claimText = claimDocument.render(claim);
		for (const words of [
			claim.headline,
			claim.summary,
			"The level was 31%.",
			"Another level in the archive.",
			`Record 1: ipfs://${file}`,
		])
			assert.ok(readablePart(claimText).includes(words), words);
		assert.deepEqual(claimDocument.read(claimText), claim);
		const articleText = articleDocument.render(article);
		for (const words of [
			`> ${article.title}`,
			"> The gauge fell.",
			"> # Verdict",
			"> Level archive",
		])
			assert.ok(readablePart(articleText).includes(words), words);
		assert.deepEqual(articleDocument.read(articleText), article);
		const statement = challengeDocument.render(challenge);
		assert.ok(readablePart(statement).includes(`> ${challenge.rationale}`));
		assert.deepEqual(challengeDocument.read(statement), challenge);
	});

	it("shows the quoted passage and the source's text", () => {
		const text = evidenceDocument.render(evidence);
		const passage = text.slice(text.indexOf("## Passage quoted"));
		assert.match(passage, /^## Passage quoted[^>]*> Reservoir level: 31%\./);
		assert.match(text, /## Text of the source\n\n> Reservoir level: 31%\./);
	});

	it("never lets a party's words pass for a heading or for data", () => {
		const lines = evidenceDocument.render(evidence).split("\n");
		assert.equal(lines.filter((line) => line.startsWith("```json")).length, 1);
		const headings = lines.filter((line) => line.startsWith("#"));
		assert.deepEqual(headings, [
			"# Evidence",
			"## Title",
			"## Source, as stated",
			"## Passage quoted as concerning the claim",
			"## Text of the source",
			"## The whole document as data, for software",
		]);
	});

	it("is refused when the source's kind or address could be read in two ways", () => {
		for (const change of [
			{ uriOrCid: ` ${file}` },
			{ uriOrCid: `https://a.example\n- File: ${file}` },
			{ sourceClass: "public-dataset " },
			{ sourceClass: "public dataset" },
			{ sourceClass: "press-release\n- Kind: public dataset" },
		])
			assert.throws(
				() => evidenceDocument.render({ ...evidence, ...change }),
				/Invalid evidence/,
			);
	});

	it("is refused when the text of its source is not the file it names", async () => {
		assert.deepEqual(
			await evidenceDocument.read(evidenceDocument.render(evidence)),
			evidence,
		);
		const other = await cidFromBytes(new TextEncoder().encode("58%"));
		for (const change of [
			{ sourceText: "Reservoir level: 58%." },
			{ uriOrCid: other },
			{ uriOrCid: `IPFS://${other}` },
			{ contentHash: cidToContentHash(other) },
		]) {
			const altered = { ...evidence, ...change };
			const refusal = /another text than its source/;
			await assert.rejects(
				evidenceDocument.read(evidenceDocument.render(altered)),
				refusal,
			);
			await assert.rejects(evidenceDocument.publish(altered), refusal);
		}
	});
});

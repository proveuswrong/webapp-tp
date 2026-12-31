import assert from "node:assert/strict";
import test from "node:test";
import { stageEvidence } from "../actions/documents.ts";
import { namesOneDocument, readEvidenceDocument } from "./evidence.ts";
import { isReadable } from "./mediaType.ts";

test("evidence reads back as filed, and any other document is refused instead of shown as evidence", async () => {
	const { document, reference } = await stageEvidence({
		label: "Station log",
		sourceClass: "municipal-register",
		bytes: new TextEncoder().encode("No train was recorded."),
		mimeType: "text/plain",
		publishedAt: "2042-06-12T18:00:00Z",
		retrievedAt: "2042-06-12T19:00:00Z",
		challengeId: null,
		authorStatement: null,
	});
	assert.deepEqual(readEvidenceDocument(JSON.stringify(document)), document);
	assert.equal(namesOneDocument(reference), true);
	const { contentHash } = document;
	assert.equal(namesOneDocument({ ...reference, contentHash }), false);
	assert.throws(() => readEvidenceDocument("No train was recorded."));
	assert.throws(
		() => readEvidenceDocument(JSON.stringify({ label: "Station log" })),
		/neither evidence nor a challenge statement/,
	);
});

test("a media type counts as readable text with or without a charset, and one that is not text never does", () => {
	assert.equal(isReadable("text/plain; charset=utf-8"), true);
	assert.equal(isReadable("Text/CSV"), true);
	assert.equal(isReadable("application/pdf"), false);
	assert.equal(isReadable("text/html"), false);
	assert.equal(isReadable(undefined), false);
});

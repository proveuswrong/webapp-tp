import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cidFromBytes, createContentClient } from "@truth-post/content";
import { createGatewayServer } from "@truth-post/content/gateway";
import { stageEvidence } from "./documents.ts";
import { jurorDocuments, requireJurorAccess } from "./jurorAccess.ts";

const RETRY_DELAY_MS = 20;
const cidOf = (text: string) => cidFromBytes(new TextEncoder().encode(text));

test("a challenge waits for documents that appear late and names those that jurors cannot open", async (t) => {
	const storeDir = await mkdtemp(join(tmpdir(), "truth-post-jurors-"));
	const gateway = await createGatewayServer({ port: 0, storeDir });
	t.after(async () => {
		await gateway.close();
		await rm(storeDir, { recursive: true, force: true });
	});
	const client = createContentClient({
		gateways: [{ id: gateway.gatewayId, baseUrl: gateway.baseUrl }],
		minRedundancyPins: 1,
	});
	const held = async (text: string) =>
		(await client.publishBytes(new TextEncoder().encode(text))).cid;
	const cid = await held("claim");
	const late = "late article";
	const lateCid = await cidOf(late);
	setTimeout(() => void held(late), RETRY_DELAY_MS);
	await requireJurorAccess(
		client,
		[
			{ label: "claim", cid },
			{ label: "article", cid: lateCid },
		],
		RETRY_DELAY_MS,
	);

	const absent = await cidOf("never published");
	await assert.rejects(
		requireJurorAccess(
			client,
			[
				{ label: "claim", cid },
				{ label: "evidence policy", cid: absent },
			],
			RETRY_DELAY_MS,
		),
		({ message }: Error) =>
			message.includes("evidence policy") &&
			!message.includes("claim,") &&
			message.includes("No transaction was sent"),
	);

	const { documents } = await stageEvidence({
		bytes: new TextEncoder().encode("Train 77 crossed at noon."),
		sourceClass: "public-dataset",
		label: "Signal log",
		publishedAt: "2026-10-03T15:00:00.000Z",
		retrievedAt: "2026-10-03T15:00:00.000Z",
		mimeType: "text/plain",
		authorStatement: null,
		challengeId: null,
	});
	const [file, record] = documents;
	assert.ok(file && record);
	await client.publishBytes(record.bytes);
	const evidence = [{ label: "evidence #1", cid: record.cid }];
	await assert.rejects(
		requireJurorAccess(client, evidence, RETRY_DELAY_MS),
		/evidence #1/,
	);
	await client.publishBytes(file.bytes);
	await requireJurorAccess(client, evidence, RETRY_DELAY_MS);
});

test("jurors need the policy, the revision, the evidence for every challenge kept on IPFS and the new evidence", async () => {
	const cid = await cidOf("author evidence");
	const documents = jurorDocuments(
		{
			claim: {
				currentRevision: 2,
				claimManifestCid: "manifest",
				articleBodyCid: "article",
				initialEvidenceCids: ["first"],
			},
			pool: { evidencePolicy: { cid: "policy" } },
			evidence: [
				{ itemId: 1n, challengeId: null, revision: 1, uriOrCid: cid },
				{ itemId: 2n, challengeId: null, revision: 2, uriOrCid: cid },
				{
					itemId: 3n,
					challengeId: null,
					revision: 2,
					uriOrCid: "https://example.org/notice",
				},
				{ itemId: 4n, challengeId: 9n, revision: 2, uriOrCid: cid },
			],
		} as unknown as Parameters<typeof jurorDocuments>[0],
		[{ cid: "new", bytes: new Uint8Array() }],
	);
	assert.deepEqual(documents, [
		{ label: "evidence policy", cid: "policy" },
		{ label: "claim", cid: "manifest" },
		{ label: "article", cid: "article" },
		{ label: "the claim's evidence 1", cid: "first" },
		{ label: "evidence #2", cid },
		{ label: "your evidence", cid: "new" },
	]);
});

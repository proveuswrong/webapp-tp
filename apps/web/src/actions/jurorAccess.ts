import {
	type ContentClient,
	EvidenceItemSchema,
	isValidCid,
	validate,
} from "@truth-post/content";
import type { ClaimDetail } from "@truth-post/sdk";
import type { DocumentBytes } from "./documents.ts";

export type JurorDocument = { label: string; cid: string };

const ATTEMPTS = 16;
const RETRY_DELAY_MS = 3_000;

/** What the court's jurors must be able to open about the current revision and a new challenge's own `documents`. */
export function jurorDocuments(
	{ claim, pool, evidence }: Pick<ClaimDetail, "claim" | "pool" | "evidence">,
	documents: readonly DocumentBytes[],
): JurorDocument[] {
	const earlier = evidence
		.filter(
			({ challengeId, revision, uriOrCid }) =>
				challengeId === null &&
				revision === claim.currentRevision &&
				isValidCid(uriOrCid),
		)
		.map(({ itemId, uriOrCid }) => ({
			label: `evidence #${itemId}`,
			cid: uriOrCid,
		}));
	return [
		{ label: "evidence policy", cid: pool.evidencePolicy.cid },
		{ label: "claim", cid: claim.claimManifestCid },
		{ label: "article", cid: claim.articleBodyCid },
		...claim.initialEvidenceCids.map((cid, index) => ({
			label: `the claim's evidence ${index + 1}`,
			cid,
		})),
		...earlier,
		...documents.map(({ cid }) => ({ label: "your evidence", cid })),
	];
}

function fileKeptOnIpfsByRecord(bytes: Uint8Array): string | undefined {
	try {
		const record = validate(
			EvidenceItemSchema,
			JSON.parse(new TextDecoder().decode(bytes)),
		);
		return record.ok && isValidCid(record.value.uriOrCid)
			? record.value.uriOrCid
			: undefined;
	} catch {
		return undefined;
	}
}

/**
 * Throws unless `publicContent` serves every document, and for each evidence record also the file it describes. A
 * fresh upload can take a few attempts to appear there.
 */
export async function requireJurorAccess(
	publicContent: Pick<ContentClient, "fetchBytes">,
	documents: readonly JurorDocument[],
	retryDelayMs = RETRY_DELAY_MS,
): Promise<void> {
	async function open(cid: string) {
		for (let attempt = 1; ; attempt++) {
			try {
				return (await publicContent.fetchBytes(cid)).value;
			} catch {
				if (attempt === ATTEMPTS) return null;
				await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
			}
		}
	}
	async function opens(cid: string) {
		const bytes = await open(cid);
		if (bytes === null) return false;
		const file = fileKeptOnIpfsByRecord(bytes);
		return file === undefined || (await open(file)) !== null;
	}
	const opened = await Promise.all(documents.map(({ cid }) => opens(cid)));
	const missing = new Set(
		documents.filter((_, index) => !opened[index]).map(({ label }) => label),
	);
	if (missing.size > 0)
		throw new Error(
			`Jurors could not open these documents on public IPFS: ${[...missing].join(", ")}. No transaction was sent. Try again in a few minutes.`,
		);
}

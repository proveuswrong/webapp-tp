import {
	type AdjudicationOutcome,
	articleDocument,
	type ClaimManifest,
	type ClaimTemplate,
	type ContentClient,
	cidFromBytes,
	cidFromJson,
	cidToContentHash,
	claimDocument,
	DOCUMENT_SCHEMAS,
	type EvidenceItemDocument,
	type EvidencePolicy,
	evidenceDocument,
	lintClaimSubmission,
	MAX_PUBLIC_DOCUMENT_BYTES,
	NO_ACCEPTED_RECORD_CODE,
	type PoolPackage,
	quotesItsSource,
	type RevisionHistoryDocument,
	RevisionHistorySchema,
	verifyBytesAgainstCid,
} from "@truth-post/content";
import { isReadable } from "../format/mediaType.ts";
import { checked } from "./input.ts";

export type DocumentBytes = { cid: string; bytes: Uint8Array };
export async function publishDocuments(
	client: ContentClient,
	documents: readonly DocumentBytes[],
) {
	const snapshot = documents.map(({ cid, bytes }) => ({
		cid,
		bytes: new Uint8Array(bytes),
	}));
	await Promise.all(
		snapshot.map(async ({ cid, bytes }) => {
			if (!(await verifyBytesAgainstCid(bytes, cid)))
				throw new Error(
					`Document changed after review. No gateway confirmed ${cid}: upload stopped locally.`,
				);
		}),
	);
	const results = await Promise.all(
		snapshot.map(async ({ cid, bytes }) => {
			const receipt = await client.publishBytes(bytes);
			if (receipt.cid !== cid || !receipt.pinnedBy.length)
				throw new Error(
					`No gateway confirmed ${cid}. Check connectivity and retry. No transaction sent.`,
				);
			return receipt;
		}),
	);
	return results.every((result) => result.meetsRedundancyTarget);
}

function decodeText(bytes: Uint8Array, mimeType: string | undefined) {
	if (!isReadable(mimeType)) return undefined;
	const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
	try {
		return decoder.decode(bytes);
	} catch {
		return undefined;
	}
}

type Attachment = Omit<
	EvidenceItemDocument,
	"schema" | "uriOrCid" | "contentHash" | "sourceText"
> & { bytes: Uint8Array };

/** Includes the source's text if it is readable and the evidence still fits on public IPFS with it. */
export async function stageEvidence({ bytes, ...metadata }: Attachment) {
	if (!bytes.length) throw new Error("Attach non-empty evidence.");
	const cid = await cidFromBytes(bytes);
	const item = {
		...metadata,
		schema: DOCUMENT_SCHEMAS.evidenceItem,
		uriOrCid: cid,
		contentHash: cidToContentHash(cid),
	};
	const sourceText = decodeText(bytes, metadata.mimeType);
	const withText = sourceText?.trim()
		? await evidenceDocument.publish({ ...item, sourceText })
		: undefined;
	const { document, ...record } =
		withText && withText.bytes.length <= MAX_PUBLIC_DOCUMENT_BYTES
			? withText
			: await evidenceDocument.publish(item);
	if (
		document.quotedPassage &&
		document.sourceText &&
		!quotesItsSource(document)
	)
		throw new Error(
			`The passage quoted from “${document.label}” is not in its text. Copy it word for word.`,
		);
	return {
		document,
		reference: { uriOrCid: record.cid, contentHash: record.contentHash },
		documents: [{ bytes, cid }, record],
	};
}

type Policies = {
	pool: Pick<PoolPackage, "slug" | "claimTemplate" | "evidencePolicy">;
	template: ClaimTemplate;
	evidencePolicy: EvidencePolicy;
};
type Draft = Pick<
	ClaimManifest,
	| "headline"
	| "summary"
	| "language"
	| "propositions"
	| "timeframe"
	| "geography"
	| "publishedAt"
> & { body: string };
type Previous = {
	history: RevisionHistoryDocument;
	manifestCid: string;
	revision: number;
	outcome: AdjudicationOutcome;
};

export async function stagePublication(
	{ pool, template, evidencePolicy }: Policies,
	{ body, ...fields }: Draft,
	notes: Awaited<ReturnType<typeof stageEvidence>>[],
	previous?: Previous,
) {
	const prior = previous?.history.entries.at(-1);
	if (
		previous &&
		(prior?.manifestCid !== previous.manifestCid ||
			prior.revision !== previous.revision)
	)
		throw new Error(
			"Revision history does not match this claim. Refresh before amending.",
		);
	const article = await articleDocument.publish({
		schema: DOCUMENT_SCHEMAS.articleBody,
		format: "markdown",
		title: fields.headline,
		body,
	});
	const pins = {
		articleBodyCid: article.cid,
		initialEvidenceCids: notes.map((note) => note.reference.uriOrCid),
		claimTemplateVersion: pool.claimTemplate.version,
		evidencePolicyVersion: pool.evidencePolicy.version,
	};
	const { document: manifest, ...record } = await claimDocument.publish({
		schema: DOCUMENT_SCHEMAS.claimManifest,
		...fields,
		...pins,
		poolSlug: pool.slug,
		revision: (previous?.revision ?? 0) + 1,
		previousManifestCid: previous?.manifestCid ?? null,
	});
	const lint = lintClaimSubmission({
		manifest,
		articleBody: article.document,
		initialEvidence: notes.map((note) => note.document),
		template,
		evidencePolicy,
	});
	if (!lint.canPublish)
		throw new Error(lint.errors.map((finding) => finding.message).join(" · "));
	const missingRecord = lint.warnings.find(
		({ code }) => code === NO_ACCEPTED_RECORD_CODE,
	);
	if (missingRecord)
		throw new Error(
			`${missingRecord.message} Add such evidence before publishing. This site looks for the passage only in text that you enter or attach and that is short enough to publish inside the evidence. It does not check that the record is genuine.`,
		);
	const history = checked(RevisionHistorySchema, {
		schema: DOCUMENT_SCHEMAS.revisionHistory,
		entries: [
			...(previous?.history.entries ?? []),
			{
				revision: manifest.revision,
				manifestCid: record.cid,
				articleBodyCid: manifest.articleBodyCid,
				evidenceCids: manifest.initialEvidenceCids,
				createdAt: manifest.publishedAt,
				summary: manifest.summary,
				priorAdjudicationOutcome: previous?.outcome ?? null,
			},
		],
	});
	const log = await cidFromJson(history);
	return {
		manifest,
		history,
		warnings: lint.warnings,
		revision: {
			...pins,
			claimManifestCid: record.cid,
			revisionHistoryCid: log.cid,
		},
		documents: [
			...notes.flatMap((note) => note.documents),
			article,
			record,
			log,
		],
	};
}

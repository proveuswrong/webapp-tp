import { cidFromBytes, cidToContentHash } from "./cid.ts";
import {
	type AddressedDocument,
	type EvidencePolicy,
	EvidencePolicySchema,
	sourceClassLabel,
} from "./documents.ts";
import { validate } from "./schema.ts";

const DATA_INDENT = 2;
const DATA_FENCE = "\n```json\n";
const FENCE_END = "\n```\n";

const bullets = (items: readonly string[]) =>
	items.map((item) => `- ${item}`).join("\n");
const section = (title: string, ...paragraphs: readonly string[]) =>
	[`## ${title}`, ...paragraphs.filter(Boolean)].join("\n\n");

function inSchemaOrder(input: unknown): EvidencePolicy {
	const result = validate(EvidencePolicySchema, input);
	if (result.ok) return result.value;
	const issues = result.issues.map(
		({ path, message }) => `${path}: ${message}`,
	);
	throw new Error(`Invalid evidence policy: ${issues.join("; ")}`);
}

/**
 * The published form of an evidence policy: plain text that a juror reads as it is, ending with the same rules as data
 * for software. The text is made from the data alone, so the two cannot disagree.
 */
export function renderEvidencePolicy(input: EvidencePolicy): string {
	const policy = inSchemaOrder(input);
	const { evidenceFreshnessRules: freshness } = policy;
	const supporting = policy.supportingSourceClasses ?? [];
	const age = freshness.maxAgeDaysForBreakingNews;
	const text = [
		`# Evidence policy, version ${policy.policyVersion}`,
		"These rules decide every challenge against a claim in this pool.",
		section(
			"What must be shown",
			policy.insufficientEvidenceRule,
			policy.nonFalsifiabilityRule,
		),
		section(
			"Accepted sources",
			"A record from one of these sources is a record from an accepted source:",
			bullets(policy.admissibleSourceClasses.map(sourceClassLabel)),
			supporting.length > 0
				? "These may support either side of a dispute, but on their own they are not a record from an accepted source:"
				: "",
			bullets(supporting.map(sourceClassLabel)),
		),
		section(
			"Known sources",
			bullets(
				policy.canonicalSources.map(
					({ name, sourceClass, uri, description }) =>
						`${name} (${sourceClassLabel(sourceClass)}), ${uri}: ${description}`,
				),
			),
		),
		section("Further rules", bullets(policy.tieBreakRules)),
		section(
			"Dates and formats",
			bullets([
				...(age === undefined
					? []
					: [`Evidence for breaking news is at most ${age} days old.`]),
				...(freshness.requireRetrievalTimestamp
					? ["Evidence states when it was retrieved."]
					: []),
				...(freshness.requireOpenFileFormats
					? ["Evidence uses open file formats."]
					: []),
				freshness.notes,
			]),
		),
		section("The same rules as data, for software"),
	].join("\n\n");
	return `${text}\n${DATA_FENCE}${JSON.stringify(policy, null, DATA_INDENT)}${FENCE_END}`;
}

/** The policy in a published document. Throws unless the readable text is exactly the one its data gives. */
export function readEvidencePolicy(document: string): EvidencePolicy {
	const start = document.lastIndexOf(DATA_FENCE);
	if (start < 0 || !document.endsWith(FENCE_END)) {
		throw new Error("The evidence policy has no data for software.");
	}
	const policy = inSchemaOrder(
		JSON.parse(document.slice(start + DATA_FENCE.length, -FENCE_END.length)),
	);
	if (renderEvidencePolicy(policy) !== document) {
		throw new Error("The evidence policy's text differs from its data.");
	}
	return policy;
}

/** The bytes a pool pins. Throws when they could not be read back as the same policy. */
export async function publishedEvidencePolicy(
	policy: EvidencePolicy,
): Promise<AddressedDocument<EvidencePolicy>> {
	const bytes = new TextEncoder().encode(renderEvidencePolicy(policy));
	const document = readEvidencePolicy(new TextDecoder().decode(bytes));
	const cid = await cidFromBytes(bytes);
	return { document, cid, contentHash: cidToContentHash(cid), bytes };
}

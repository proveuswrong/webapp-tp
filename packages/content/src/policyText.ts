import { EvidencePolicySchema, sourceClassLabel } from "./documents.ts";
import { bullets, readableDocument, section } from "./readable.ts";

export const evidencePolicyDocument = readableDocument(
	"evidence policy",
	EvidencePolicySchema,
	(policy) => {
		const { evidenceFreshnessRules: freshness } = policy;
		const supporting = policy.supportingSourceClasses ?? [];
		const age = freshness.maxAgeDaysForBreakingNews;
		return [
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
		];
	},
);

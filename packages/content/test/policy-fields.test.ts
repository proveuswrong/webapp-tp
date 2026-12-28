import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	ClaimTemplateSchema,
	EvidenceItemSchema,
	EvidencePolicySchema,
	RelevancePolicySchema,
} from "../src/documents.ts";
import {
	cidFromJson,
	DEFAULT_NEWS_CLAIM_TEMPLATE,
	DEFAULT_NEWS_EVIDENCE_POLICY,
	DEFAULT_NEWS_RELEVANCE_POLICY,
	DOCUMENT_SCHEMAS,
	lintClaimSubmission,
	validate,
} from "../src/index.ts";

type Schema = Parameters<typeof validate>[0];

function assertRecords(
	schema: Schema,
	complete: object,
	fields: readonly string[],
): void {
	assert.equal(validate(schema, complete).ok, true);
	for (const field of fields) {
		const { [field]: removed, ...incomplete } = complete as Record<
			string,
			unknown
		>;
		assert.notEqual(removed, undefined, `${field} is missing from the example`);
		const result = validate(schema, incomplete);
		assert.equal(result.ok, false, `${field} may be left out`);
		assert.deepEqual(
			result.ok ? [] : result.issues.map((issue) => issue.path),
			[field],
		);
	}
}

describe("fields each policy document must record", () => {
	it("a claim template states its rules, sources, challengeability and amendments", () => {
		assertRecords(ClaimTemplateSchema, DEFAULT_NEWS_CLAIM_TEMPLATE, [
			"templateVersion",
			"requiredFields",
			"fieldValidationRules",
			"allowedSourceClasses",
			"challengeabilityRequirements",
			"amendmentPolicy",
		]);
	});

	it("an evidence policy states its sources, tie breaks, gaps and freshness", () => {
		assertRecords(EvidencePolicySchema, DEFAULT_NEWS_EVIDENCE_POLICY, [
			"policyVersion",
			"admissibleSourceClasses",
			"canonicalSources",
			"tieBreakRules",
			"insufficientEvidenceRule",
			"nonFalsifiabilityRule",
			"evidenceFreshnessRules",
		]);
	});

	it("a relevance policy states its question, scale, rubric and curator rules", () => {
		assertRecords(RelevancePolicySchema, DEFAULT_NEWS_RELEVANCE_POLICY, [
			"policyVersion",
			"scoringQuestion",
			"scoreRange",
			"scoringRubric",
			"timelinessRule",
			"coherenceRule",
			"nonParticipationRule",
			"preRevealLeakRule",
		]);
	});

	it("an evidence item states its label, class, dates and a nullable author statement", async () => {
		const { contentHash } = await cidFromJson("source");
		const item = {
			schema: DOCUMENT_SCHEMAS.evidenceItem,
			challengeId: null,
			label: "Harbor log",
			sourceClass: "official-record",
			uriOrCid: "https://example.org/harbor",
			contentHash,
			publishedAt: "2026-12-10T09:00:00Z",
			retrievedAt: "2026-12-10T10:00:00Z",
			authorStatement: null,
		};
		assertRecords(EvidenceItemSchema, item, [
			"label",
			"sourceClass",
			"publishedAt",
			"retrievedAt",
			"authorStatement",
		]);
		assert.equal(
			validate(EvidenceItemSchema, { ...item, authorStatement: "Mine." }).ok,
			true,
		);
	});
});

describe("default news policies", () => {
	it("explain what a relevance number means, band by band over the whole scale", () => {
		const { scoreRange, scoringRubric } = DEFAULT_NEWS_RELEVANCE_POLICY;
		assert.match(scoreRange.interpretation, /editorial importance/);
		assert.match(scoreRange.interpretation, /not a probability of truth/);
		const explanations = scoringRubric.map((band) => band.description.trim());
		assert.ok(explanations.every((explanation) => explanation.length > 0));
		assert.equal(new Set(explanations).size, scoringRubric.length);
		const bands = [...scoringRubric].sort((a, b) => a.minScore - b.minScore);
		assert.equal(bands[0]?.minScore, scoreRange.min);
		assert.equal(bands.at(-1)?.maxScore, scoreRange.max);
		for (const [index, band] of bands.slice(1).entries()) {
			const gap = band.minScore - (bands[index]?.maxScore ?? Number.NaN);
			assert.ok(gap >= 0 && gap <= scoreRange.gridStep + Number.EPSILON);
		}
	});
});

describe("article body identifier", () => {
	it("blocks publication when the identifier is empty", async () => {
		const articleBody = {
			schema: DOCUMENT_SCHEMAS.articleBody,
			format: "markdown" as const,
			title: "Berth 9 opens",
			body: "Berth 9 opened to container traffic on 2026-12-10.",
		};
		const articleBodyCid = (await cidFromJson(articleBody)).cid;
		const manifest = {
			schema: DOCUMENT_SCHEMAS.claimManifest,
			claimTemplateVersion: DEFAULT_NEWS_CLAIM_TEMPLATE.templateVersion,
			evidencePolicyVersion: DEFAULT_NEWS_EVIDENCE_POLICY.policyVersion,
			headline: articleBody.title,
			summary: articleBody.body,
			language: "en",
			propositions: [{ id: "p1", statement: articleBody.body }],
			timeframe: { description: "2026-12-10" },
			articleBodyCid,
			initialEvidenceCids: [articleBodyCid],
			revision: 1,
			previousManifestCid: null,
			publishedAt: "2026-12-10T10:15:00Z",
		};
		const lint = (identifier: string) =>
			lintClaimSubmission({
				manifest: { ...manifest, articleBodyCid: identifier },
				articleBody,
				template: DEFAULT_NEWS_CLAIM_TEMPLATE,
				evidencePolicy: DEFAULT_NEWS_EVIDENCE_POLICY,
			});
		assert.equal(lint(articleBodyCid).canPublish, true);
		const report = lint("");
		assert.equal(report.canPublish, false);
		assert.deepEqual(
			report.errors.map((error) => error.code),
			["INVALID_ARTICLE_BODY_CID"],
		);
	});
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	buildDefaultNewsPoolPackage,
	buildPoolPackageBundle,
	cidFromBytes,
	DEFAULT_NEWS_CLAIM_TEMPLATE,
	DEFAULT_NEWS_EVIDENCE_POLICY,
	DEFAULT_NEWS_RELEVANCE_POLICY,
	evidencePolicyDocument,
} from "../src/index.ts";

const APPROVED_RULE =
	"A claim needs at least one record from an accepted source when it's published, and its author quotes the passage of that record that concerns the claim. The record counts only if the quoted passage is really in the record and concerns the same people or things and the same event as the claim. In doubt, the record counts. With a record that counts, the challenger must show that the claim is false. Without one, the claim fails if challenged.";
const text = evidencePolicyDocument.render(DEFAULT_NEWS_EVIDENCE_POLICY);
const readable = text.slice(0, text.indexOf("```json"));

describe("The evidence policy as jurors read it", () => {
	it("states the burden of proof, and that photos, witnesses and press releases only support", () => {
		assert.ok(readable.includes(APPROVED_RULE));
		const [accepted = "", supporting = ""] = readable
			.slice(
				readable.indexOf("## Accepted sources"),
				readable.indexOf("## Known sources"),
			)
			.split("on their own they are not a record from an accepted source:");
		assert.match(accepted, /- official record\n/);
		for (const source of ["witness statement", "dated photo", "press release"])
			assert.ok(
				supporting.includes(`- ${source}`) && !accepted.includes(`- ${source}`),
				source,
			);
	});

	it("gives software exactly the rules it was made from", () => {
		assert.deepEqual(
			evidencePolicyDocument.read(text),
			DEFAULT_NEWS_EVIDENCE_POLICY,
		);
	});

	it("does not depend on the order of the policy's fields", () => {
		const { policyVersion, ...rest } = DEFAULT_NEWS_EVIDENCE_POLICY;
		assert.equal(
			evidencePolicyDocument.render({ ...rest, policyVersion }),
			text,
		);
	});

	it("refuses a source that is both accepted and only supporting, or spelled another way", () => {
		for (const [name, reason] of [
			["official-record", /both admissible and only supporting/],
			["official record", /joined by single hyphens/],
		] as const)
			assert.throws(
				() =>
					evidencePolicyDocument.render({
						...DEFAULT_NEWS_EVIDENCE_POLICY,
						supportingSourceClasses: [name],
					}),
				reason,
			);
	});

	it("refuses to publish text that could not be read back", async () => {
		await assert.rejects(
			evidencePolicyDocument.publish({
				...DEFAULT_NEWS_EVIDENCE_POLICY,
				nonFalsifiabilityRule: "broken \ud800",
			}),
			/differs from its data/,
		);
	});

	it("refuses a document whose text and data disagree, or without data", () => {
		const altered = text.replace("must show", "need not show");
		assert.notEqual(altered, text);
		assert.throws(
			() => evidencePolicyDocument.read(altered),
			/differs from its data/,
		);
		assert.throws(() => evidencePolicyDocument.read(readable), /no data/);
		assert.throws(
			() =>
				evidencePolicyDocument.read(
					text.replace('"policyVersion": 1', '"v": 1'),
				),
			/policyVersion/,
		);
	});

	it("cannot accept a source that the newspaper's claim template refuses", async () => {
		await assert.rejects(
			buildPoolPackageBundle({
				slug: "news",
				name: "News",
				topicDescription: "News",
				claimTemplate: {
					...DEFAULT_NEWS_CLAIM_TEMPLATE,
					allowedSourceClasses: ["dated-photo"],
				},
				evidencePolicy: DEFAULT_NEWS_EVIDENCE_POLICY,
				relevancePolicy: DEFAULT_NEWS_RELEVANCE_POLICY,
			}),
			/official-record/,
		);
	});

	it("is what a newspaper pins", async () => {
		const { evidencePolicy, poolPackage } = await buildDefaultNewsPoolPackage();
		const cid = await cidFromBytes(new TextEncoder().encode(text));
		assert.equal(evidencePolicy.cid, cid);
		assert.equal(new TextDecoder().decode(evidencePolicy.bytes), text);
		assert.equal(poolPackage.evidencePolicy.cid, cid);
	});
});

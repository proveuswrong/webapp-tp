import fsp from "node:fs/promises";
import path from "node:path";
import {
	type AddressedDocument,
	buildPoolPackageBundle,
	type Cid,
	type ClaimTemplate,
	cidFromJson,
	type EvidencePolicy,
	evidencePolicyDocument,
	type Hex32,
	type PoolPackage,
	type RelevancePolicy,
} from "@truth-post/content";
import { FIXTURE_PATHS, resolveContractsFixtures } from "../stack-config.ts";
import { writeJsonAtomic } from "./json-file.ts";

export const DEFAULT_NEWS_POOL_SLUG = "truth-post-news" as const;
export const CIVIC_POOL_SLUG = "civic-infrastructure" as const;
export const LEGACY_POOL_SLUG = "legacy-wire" as const;
export const POOL_METADATA = {
	[DEFAULT_NEWS_POOL_SLUG]: {
		name: "Truth Post News (Synthetic Local)",
		topicDescription:
			"Synthetic local-development news pool featuring invented outlets (Meridian Dispatch, Harborline Chronicle) and fictional municipal and science reports.",
	},
	[CIVIC_POOL_SLUG]: {
		name: "Civic Infrastructure Monitor (Synthetic Local)",
		topicDescription:
			"Alternative synthetic pool with distinct staking, cadence, and relevance rubric parameters focused on fictional regional transit and utility projects.",
	},
	[LEGACY_POOL_SLUG]: {
		name: "Legacy Wire Archive (Synthetic Deprecated Pool)",
		topicDescription:
			"Deprecated synthetic news pool superseded by Truth Post News to exercise successor-pool discovery and archival reading.",
	},
} as const;

export type PoolSlug = keyof typeof POOL_METADATA;

export const POOL_SLUGS = Object.keys(POOL_METADATA) as readonly PoolSlug[];
const SCORE_BAND_DECIMALS = 3;

export const POLICY_FILENAMES = {
	claimTemplate: "claim-template.json",
	evidencePolicy: "evidence-policy.json",
	relevancePolicy: "relevance-policy.json",
	poolPackage: "pool-package.json",
} as const;

export interface PolicyRefRecord {
	readonly version: number;
	readonly cid: Cid;
	readonly contentHash: Hex32;
}

export interface RelevancePolicyRefRecord extends PolicyRefRecord {
	readonly commitWindowSeconds: number;
	readonly revealWindowSeconds: number;
}

export type PoolPackageDocument = Omit<PoolPackage, "slug"> & {
	readonly slug: PoolSlug;
};

export interface PolicyRefsDocument {
	readonly slug: PoolSlug;
	readonly name: string;
	readonly topicDescription: string;
	readonly packageHash: Hex32;
	readonly claimTemplate: PolicyRefRecord;
	readonly evidencePolicy: PolicyRefRecord;
	readonly relevancePolicy: RelevancePolicyRefRecord;
}

type PoolPolicyFile = Omit<AddressedDocument<unknown>, "document"> & {
	readonly filename: string;
};

export interface PoolPolicyBundle {
	readonly slug: PoolSlug;
	readonly claimTemplate: ClaimTemplate;
	readonly evidencePolicy: EvidencePolicy;
	readonly relevancePolicy: RelevancePolicy;
	readonly poolPackage: PoolPackageDocument;
	readonly packageCid: Cid;
	readonly packageHash: Hex32;
	readonly documents: readonly PoolPolicyFile[];
}

export function poolDirectory(contractsDir: string, slug: PoolSlug): string {
	return path.join(resolveContractsFixtures(contractsDir).poolsDir, slug);
}

export function poolPolicyFilePath(
	contractsDir: string,
	slug: PoolSlug,
	file: keyof typeof POLICY_FILENAMES,
): string {
	return path.join(poolDirectory(contractsDir, slug), POLICY_FILENAMES[file]);
}

function formatScoreBand(minScore: number, maxScore: number): string {
	return `${minScore.toFixed(SCORE_BAND_DECIMALS)} - ${maxScore.toFixed(SCORE_BAND_DECIMALS)}`;
}

function assertRelevancePolicyConsistent(
	slug: PoolSlug,
	policy: RelevancePolicy,
): void {
	if (
		!Number.isInteger(policy.commitWindowSeconds) ||
		policy.commitWindowSeconds <= 0 ||
		!Number.isInteger(policy.revealWindowSeconds) ||
		policy.revealWindowSeconds <= 0
	) {
		throw new Error(
			`Relevance policy windows for ${slug} must be positive integers, got commit=${policy.commitWindowSeconds}s reveal=${policy.revealWindowSeconds}s`,
		);
	}
	for (const band of policy.scoringRubric) {
		const expectedBand = formatScoreBand(band.minScore, band.maxScore);
		if (band.minScore > band.maxScore || band.scoreBand !== expectedBand) {
			throw new Error(
				`Relevance rubric scoreBand mismatch for ${slug}: expected "${expectedBand}", got "${band.scoreBand}"`,
			);
		}
	}
}

async function readJson<T>(filePath: string): Promise<T> {
	const raw = await fsp.readFile(filePath, "utf8");
	return JSON.parse(raw) as T;
}

async function computePoolBundleFromSources(
	contractsDir: string,
	slug: PoolSlug,
): Promise<PoolPolicyBundle> {
	const claimTemplate = await readJson<ClaimTemplate>(
		poolPolicyFilePath(contractsDir, slug, "claimTemplate"),
	);
	const evidencePolicy = await readJson<EvidencePolicy>(
		poolPolicyFilePath(contractsDir, slug, "evidencePolicy"),
	);
	const relevancePolicy = await readJson<RelevancePolicy>(
		poolPolicyFilePath(contractsDir, slug, "relevancePolicy"),
	);
	assertRelevancePolicyConsistent(slug, relevancePolicy);

	const bundle = await buildPoolPackageBundle({
		slug,
		...POOL_METADATA[slug],
		claimTemplate,
		evidencePolicy,
		relevancePolicy,
	});
	const file = (
		name: keyof typeof POLICY_FILENAMES,
		{ cid, contentHash, bytes }: Omit<PoolPolicyFile, "filename">,
	) => ({ filename: POLICY_FILENAMES[name], cid, contentHash, bytes });

	return {
		slug,
		claimTemplate,
		evidencePolicy,
		relevancePolicy,
		poolPackage: { ...bundle.poolPackage, slug },
		packageCid: bundle.poolPackageCid,
		packageHash: bundle.packageHash,
		documents: [
			file("claimTemplate", bundle.claimTemplate),
			file("evidencePolicy", bundle.evidencePolicy),
			file("relevancePolicy", bundle.relevancePolicy),
			file("poolPackage", {
				cid: bundle.poolPackageCid,
				contentHash: bundle.packageHash,
				bytes: bundle.poolPackageBytes,
			}),
		],
	};
}

export function buildPolicyRefsFromBundle(
	bundle: PoolPolicyBundle,
): PolicyRefsDocument {
	return {
		slug: bundle.poolPackage.slug,
		name: bundle.poolPackage.name,
		topicDescription: bundle.poolPackage.topicDescription,
		packageHash: bundle.packageHash,
		claimTemplate: bundle.poolPackage.claimTemplate,
		evidencePolicy: bundle.poolPackage.evidencePolicy,
		relevancePolicy: {
			...bundle.poolPackage.relevancePolicy,
			commitWindowSeconds: bundle.relevancePolicy.commitWindowSeconds,
			revealWindowSeconds: bundle.relevancePolicy.revealWindowSeconds,
		},
	};
}

function findDefaultNewsBundle(
	bundles: readonly PoolPolicyBundle[],
): PoolPolicyBundle {
	const found = bundles.find(
		(bundle) => bundle.slug === DEFAULT_NEWS_POOL_SLUG,
	);
	if (found === undefined) {
		throw new Error(
			`Missing default pool policy bundle "${DEFAULT_NEWS_POOL_SLUG}"`,
		);
	}
	return found;
}

function assertPolicyRefMatches(
	label: string,
	actual: PolicyRefRecord,
	expected: PolicyRefRecord,
): void {
	if (
		actual.version !== expected.version ||
		actual.cid !== expected.cid ||
		actual.contentHash !== expected.contentHash
	) {
		throw new Error(
			`Policy package digest mismatch for ${label}: expected ${expected.cid} (${expected.contentHash}), got ${actual.cid} (${actual.contentHash})`,
		);
	}
}

export async function loadPoolPolicyBundle(
	contractsDir: string,
	slug: PoolSlug,
): Promise<PoolPolicyBundle> {
	const computed = await computePoolBundleFromSources(contractsDir, slug);
	const onDiskPackage = await readJson<PoolPackageDocument>(
		poolPolicyFilePath(contractsDir, slug, "poolPackage"),
	);
	assertPolicyRefMatches(
		`${slug}.claimTemplate`,
		onDiskPackage.claimTemplate,
		computed.poolPackage.claimTemplate,
	);
	assertPolicyRefMatches(
		`${slug}.evidencePolicy`,
		onDiskPackage.evidencePolicy,
		computed.poolPackage.evidencePolicy,
	);
	assertPolicyRefMatches(
		`${slug}.relevancePolicy`,
		onDiskPackage.relevancePolicy,
		computed.poolPackage.relevancePolicy,
	);
	const onDiskDigest = await cidFromJson(onDiskPackage);
	if (onDiskDigest.contentHash !== computed.packageHash) {
		throw new Error(
			`Policy package digest mismatch for ${slug}.poolPackage: expected ${computed.packageHash}, got ${onDiskDigest.contentHash}`,
		);
	}
	return computed;
}

export async function verifyPolicyFixtures(
	contractsDir: string,
): Promise<readonly PoolPolicyBundle[]> {
	const bundles: PoolPolicyBundle[] = [];
	for (const slug of POOL_SLUGS) {
		bundles.push(await loadPoolPolicyBundle(contractsDir, slug));
	}
	const defaultBundle = findDefaultNewsBundle(bundles);
	const expectedRefs = buildPolicyRefsFromBundle(defaultBundle);
	const { policyRefs } = resolveContractsFixtures(contractsDir);
	const onDiskRefs = await readJson<PolicyRefsDocument>(policyRefs);
	const [expectedDigest, actualDigest] = await Promise.all([
		cidFromJson(expectedRefs),
		cidFromJson(onDiskRefs),
	]);
	if (expectedDigest.contentHash !== actualDigest.contentHash) {
		throw new Error(
			`Policy refs digest mismatch in ${policyRefs}: run syncPolicyFixtures to regenerate`,
		);
	}
	return bundles;
}

type PublishedDocument = Pick<
	PoolPolicyBundle["documents"][number],
	"cid" | "bytes"
>;
type UnseededPoolRefs = Omit<PolicyRefsDocument, "slug">;

/**
 * The documents kept with the pools that no scenario seeds: the reference pool and the public test network's. Throws unless these and `shared` together
 * hold every document those pools' references name.
 */
export async function loadUnseededPoolDocuments(
	contractsDir: string,
	shared: readonly PublishedDocument[],
): Promise<readonly PublishedDocument[]> {
	const { referenceDir, testNetworkDir } =
		resolveContractsFixtures(contractsDir);
	const entries = await fsp.readdir(testNetworkDir, { withFileTypes: true });
	const directories = [
		referenceDir,
		...entries
			.filter((entry) => entry.isDirectory())
			.map(({ name }) => path.join(testNetworkDir, name)),
	];
	const documents = await Promise.all(
		directories.map(async (directory) => {
			const name = path.basename(directory);
			const refs = await readJson<UnseededPoolRefs>(
				path.join(directory, path.basename(FIXTURE_PATHS.policyRefs)),
			);
			const files = await fsp.readdir(directory);
			const own = await Promise.all(
				Object.values(POLICY_FILENAMES)
					.filter((file) => files.includes(file))
					.map(async (file) => {
						const filePath = path.join(directory, file);
						return file === POLICY_FILENAMES.evidencePolicy
							? evidencePolicyDocument.publish(await readJson(filePath))
							: cidFromJson(await readJson(filePath));
					}),
			);
			if (!own.some(({ contentHash }) => contentHash === refs.packageHash)) {
				throw new Error(`No pool package matches the references of ${name}.`);
			}
			const held = new Set([...shared, ...own].map(({ cid }) => cid));
			for (const { cid } of [
				refs.claimTemplate,
				refs.evidencePolicy,
				refs.relevancePolicy,
			]) {
				if (!held.has(cid)) {
					throw new Error(
						`No document of ${name} matches its reference ${cid}.`,
					);
				}
			}
			return own;
		}),
	);
	return documents.flat();
}

export async function syncPolicyFixtures(
	contractsDir: string,
): Promise<readonly PoolPolicyBundle[]> {
	const bundles: PoolPolicyBundle[] = [];
	for (const slug of POOL_SLUGS) {
		const bundle = await computePoolBundleFromSources(contractsDir, slug);
		await writeJsonAtomic(
			poolPolicyFilePath(contractsDir, slug, "poolPackage"),
			bundle.poolPackage,
		);
		bundles.push(bundle);
	}
	const defaultBundle = findDefaultNewsBundle(bundles);
	await writeJsonAtomic(
		resolveContractsFixtures(contractsDir).policyRefs,
		buildPolicyRefsFromBundle(defaultBundle),
	);
	return bundles;
}

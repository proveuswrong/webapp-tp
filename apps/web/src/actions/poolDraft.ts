import {
	buildPoolPackageBundle,
	ClaimTemplateSchema,
	DEFAULT_NEWS_CLAIM_TEMPLATE,
	DEFAULT_NEWS_EVIDENCE_POLICY,
	DEFAULT_NEWS_RELEVANCE_POLICY,
	EvidencePolicySchema,
	lintPolicyAgainstChain,
	PoolPackageSchema,
	RelevancePolicySchema,
	type Schema,
} from "@truth-post/content";
import {
	type ChallengeParams,
	REFERENCE_NEWS_POOL_DEFAULTS as defaults,
	deriveRoundReserveWei,
	type RelevanceParams,
	type ReputationParams,
} from "@truth-post/sdk";
import { zeroHash } from "viem";
import { COURT_DATA, COURT_IDENTIFIER } from "../copy/labels.ts";
import { PARAMETER_LABEL, type PoolParameter } from "../copy/parameters.ts";
import { integer } from "./amounts.ts";
import {
	address,
	checked,
	fieldNames,
	hashBytes,
	isHashInput,
	value,
	wholeHex,
} from "./input.ts";

export const poolFields = fieldNames(
	"name",
	"slug",
	"topicDescription",
	"ddrProviderId",
	"arbitrator",
	"arbitratorExtraData",
	"claimTemplate",
	"evidencePolicy",
	"relevancePolicy",
);

export const policyDrafts = {
	[poolFields.claimTemplate]: {
		label: "Claim template",
		document: DEFAULT_NEWS_CLAIM_TEMPLATE,
	},
	[poolFields.evidencePolicy]: {
		label: "Evidence policy",
		document: DEFAULT_NEWS_EVIDENCE_POLICY,
	},
	[poolFields.relevancePolicy]: {
		label: "Relevance policy",
		document: {
			...DEFAULT_NEWS_RELEVANCE_POLICY,
			commitWindowSeconds: Number(defaults.commitWindowSeconds),
			revealWindowSeconds: Number(defaults.revealWindowSeconds),
		},
	},
};

type Settings = Omit<typeof defaults, "illustrativeOnly">;
const UNIT = {
	wei: "wei",
	seconds: "seconds",
	basisPoints: "basis points",
	scaled: "scaled",
	tokenUnits: "smallest token units",
	wholeUnits: "whole units",
	none: null,
} as const;

function labelled<K extends PoolParameter>(
	units: Record<K, (typeof UNIT)[keyof typeof UNIT]>,
) {
	return Object.fromEntries(
		keys(units).map((key) => {
			const unit = units[key];
			const name = PARAMETER_LABEL[key];
			return [key, unit === null ? name : `${name} (${unit})`];
		}),
	) as Record<K, string>;
}

export const publication = labelled({
	minAuthorBondWei: UNIT.wei,
	withdrawalCooldownSeconds: UNIT.seconds,
	protocolGracePeriodSeconds: UNIT.seconds,
});
export const challenge = labelled<
	Exclude<
		keyof ChallengeParams,
		"arbitrator" | "arbitratorExtraData" | "ddrProviderId"
	>
>({
	minChallengeStakeWei: UNIT.wei,
	challengeTaxBps: UNIT.basisPoints,
	counterStakeAuthorSplitBps: UNIT.basisPoints,
	ddrTimeoutSeconds: UNIT.seconds,
});
export const relevance = labelled<keyof RelevanceParams>({
	seatSize: UNIT.tokenUnits,
	roundTargetSize: UNIT.none,
	cadenceSeconds: UNIT.seconds,
	commitWindowSeconds: UNIT.seconds,
	revealWindowSeconds: UNIT.seconds,
	proofWindowSeconds: UNIT.seconds,
	randomnessDeadlineSeconds: UNIT.seconds,
	coherenceKWad: UNIT.scaled,
	epsilonSigmaWad: UNIT.scaled,
	leakSlashMultiplier: UNIT.none,
	ethFeePerSeatWei: UNIT.wei,
	appealAdmissionSeconds: UNIT.seconds,
	appealFundingSeconds: UNIT.seconds,
	appealContributionMultiplierWad: UNIT.scaled,
	minFirstContributionWei: UNIT.wei,
	maxRandomnessFeeWei: UNIT.wei,
});
export const reputation = labelled<keyof ReputationParams>({
	authorReputationDecayBpsPerEpoch: UNIT.basisPoints,
	authorReputationDecayEpochSeconds: UNIT.seconds,
	authorBustSlashBps: UNIT.basisPoints,
	authorChallengeFailedRepReward: UNIT.wholeUnits,
});

export function keys<T extends object>(object: T) {
	return Object.keys(object) as (keyof T & string)[];
}

type Parsed<T> = {
	[K in keyof T]: K extends keyof Settings
		? Settings[K] extends number
			? number
			: bigint
		: never;
};
function parameters<T extends Partial<Record<keyof Settings, string>>>(
	data: FormData,
	labels: T,
) {
	return Object.fromEntries(
		keys(labels).map((key) => {
			const input = integer(value(data, key));
			if (typeof defaults[key as keyof Settings] === "bigint")
				return [key, input];
			if (input > Number.MAX_SAFE_INTEGER)
				throw new Error(`${labels[key]} is too large.`);
			return [key, Number(input)];
		}),
	) as Parsed<T>;
}

function policy<T>(data: FormData, key: string, schema: Schema<T>) {
	try {
		return checked(schema, JSON.parse(value(data, key)));
	} catch (cause) {
		throw new Error(
			`${key}: ${cause instanceof Error ? cause.message : "Invalid policy"}`,
		);
	}
}

export async function stagePool(data: FormData) {
	const ddrProviderId = value(data, poolFields.ddrProviderId);
	const arbitratorExtraData = value(data, poolFields.arbitratorExtraData);
	if (!isHashInput(ddrProviderId) || ddrProviderId === zeroHash)
		throw new Error(
			`${COURT_IDENTIFIER}: enter ${hashBytes} bytes that are not all zero.`,
		);
	if (!wholeHex(arbitratorExtraData))
		throw new Error(`${COURT_DATA}: enter whole hexadecimal bytes.`);
	const bundle = await buildPoolPackageBundle({
		slug: value(data, poolFields.slug),
		name: value(data, poolFields.name),
		topicDescription: value(data, poolFields.topicDescription),
		claimTemplate: policy(data, poolFields.claimTemplate, ClaimTemplateSchema),
		evidencePolicy: policy(
			data,
			poolFields.evidencePolicy,
			EvidencePolicySchema,
		),
		relevancePolicy: policy(
			data,
			poolFields.relevancePolicy,
			RelevancePolicySchema,
		),
	});
	const pkg = checked(PoolPackageSchema, bundle.poolPackage);
	const config = {
		name: pkg.name,
		slug: pkg.slug,
		topicDescription: pkg.topicDescription,
		packageHash: bundle.packageHash,
		claimTemplate: pkg.claimTemplate,
		evidencePolicy: pkg.evidencePolicy,
		relevancePolicy: pkg.relevancePolicy,
		...parameters(data, publication),
		challenge: {
			...parameters(data, challenge),
			arbitrator: address(value(data, poolFields.arbitrator)),
			arbitratorExtraData,
			ddrProviderId,
		},
		relevance: parameters(data, relevance),
		reputation: parameters(data, reputation),
	};
	return {
		config,
		roundReserveWei: deriveRoundReserveWei(
			config.relevance.roundTargetSize,
			config.relevance.ethFeePerSeatWei,
		),
		documents: [
			bundle.claimTemplate,
			bundle.evidencePolicy,
			bundle.relevancePolicy,
			{ bytes: bundle.poolPackageBytes, cid: bundle.poolPackageCid },
		],
		warnings: lintPolicyAgainstChain(
			bundle.relevancePolicy.document,
			config.relevance,
		),
	};
}

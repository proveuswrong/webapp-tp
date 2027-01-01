import type {
	ClaimTemplate,
	EvidencePolicy,
	RelevancePolicy,
} from "@truth-post/content";
import { BPS, type Pool, WAD } from "@truth-post/sdk";
import type { ReactNode } from "react";
import {
	ACCEPTED_SOURCES,
	SUPPORTING_SOURCES,
	WHAT_WOULD_PROVE_IT_FALSE,
} from "../copy/labels.ts";
import { PARAMETER_LABEL } from "../copy/parameters.ts";
import { formatDuration } from "../format/time.ts";
import type { RouteProps } from "../router/Router.tsx";
import { PARAM, parseId } from "../routes.ts";
import { DataSources } from "../shell/DataSources.tsx";
import type { PolicyDocuments, PolicyKind } from "../shell/policyDocument.ts";
import { useShell } from "../shell/ShellContext.tsx";
import { usePolicyDocument } from "../shell/usePolicyDocument.ts";
import { useRead } from "../shell/useRead.ts";
import {
	DefinitionList,
	EthAmount,
	FractionValue,
	Hash,
	Notice,
	Section,
	TokenAmount,
} from "../ui/index.ts";
import { PoolHeader } from "./PoolHeader.tsx";
import { Loading, NotFound, ReadFailure } from "./ReadFailure.tsx";

function List({ items }: { items: readonly string[] }) {
	return (
		<ul>
			{items.map((item) => (
				<li key={item}>{item}</li>
			))}
		</ul>
	);
}

const yes = (value: boolean) => (value ? "Yes" : "No");

function ClaimTemplateDoc({ doc }: { doc: ClaimTemplate }) {
	return (
		<DefinitionList
			items={[
				{
					term: "Required fields",
					detail: <List items={doc.requiredFields} />,
				},
				{
					term: "Field rules",
					detail: (
						<List
							items={Object.entries(doc.fieldValidationRules).map(
								([field, rule]) => `${field}: ${rule.description}`,
							)}
						/>
					),
				},
				{
					term: "Source classes a claim may name (the evidence policy says which are accepted)",
					detail: <List items={doc.allowedSourceClasses} />,
				},
				{
					term: "Explicit statements required",
					detail: yes(
						doc.challengeabilityRequirements.requireExplicitPropositions,
					),
				},
				{
					term: "Timeframe required",
					detail: yes(doc.challengeabilityRequirements.requireTimeframe),
				},
				{
					term: `${WHAT_WOULD_PROVE_IT_FALSE} required`,
					detail: yes(
						doc.challengeabilityRequirements.requireFalsifiabilityCriteria,
					),
				},
				{
					term: "Challengeability guidelines",
					detail: <List items={doc.challengeabilityRequirements.guidelines} />,
				},
				{
					term: "Revisions allowed",
					detail: yes(doc.amendmentPolicy.allowAmendments),
				},
				{ term: "Notes on revisions", detail: doc.amendmentPolicy.notes },
			]}
		/>
	);
}

function EvidencePolicyDoc({ doc }: { doc: EvidencePolicy }) {
	return (
		<DefinitionList
			items={[
				{
					term: ACCEPTED_SOURCES,
					detail: <List items={doc.admissibleSourceClasses} />,
				},
				...(doc.supportingSourceClasses
					? [
							{
								term: SUPPORTING_SOURCES,
								detail: <List items={doc.supportingSourceClasses} />,
							},
						]
					: []),
				{
					term: "Known sources",
					detail: (
						<>
							<p>These are examples. The source classes listed above decide.</p>
							<List
								items={doc.canonicalSources.map(
									(source) =>
										`${source.name} (${source.sourceClass}): ${source.description}`,
								)}
							/>
						</>
					),
				},
				{ term: "Further rules", detail: <List items={doc.tieBreakRules} /> },
				{ term: "What must be shown", detail: doc.insufficientEvidenceRule },
				{ term: "Non-falsifiability", detail: doc.nonFalsifiabilityRule },
				{ term: "Freshness", detail: doc.evidenceFreshnessRules.notes },
			]}
		/>
	);
}

function RelevancePolicyDoc({ doc }: { doc: RelevancePolicy }) {
	return (
		<DefinitionList
			items={[
				{ term: "Scoring question", detail: doc.scoringQuestion },
				{
					term: "Scale",
					detail: `${doc.scoreRange.min} to ${doc.scoreRange.max}: ${doc.scoreRange.interpretation}`,
				},
				{
					term: "Rubric",
					detail: (
						<List
							items={doc.scoringRubric.map(
								(band) =>
									`${band.minScore} to ${band.maxScore}, ${band.label}: ${band.description}`,
							)}
						/>
					),
				},
				{ term: "Timeliness", detail: doc.timelinessRule },
				{ term: "Coherence", detail: doc.coherenceRule },
				{ term: "Non-participation", detail: doc.nonParticipationRule },
				{ term: "Pre-reveal leaks", detail: doc.preRevealLeakRule },
			]}
		/>
	);
}

function PolicyDocument<K extends PolicyKind>({
	title,
	kind,
	pool,
	render,
}: {
	title: string;
	kind: K;
	pool: Pool;
	render: (doc: PolicyDocuments[K]) => ReactNode;
}) {
	const policy = pool[kind];
	const doc = usePolicyDocument(pool, kind);
	return (
		<Section title={`${title}, version ${policy.version}`}>
			<p className="meta">
				Content identifier{" "}
				<Hash value={policy.cid} label={`${title} content identifier`} /> · hash{" "}
				<Hash value={policy.contentHash} label={`${title} content hash`} />
			</p>
			<div className="policy-doc">
				{doc.state === "loading" ? (
					<Loading what={title.toLowerCase()} />
				) : null}
				{doc.state === "unavailable" ? (
					<Notice tone="caution" title={`${title} is unavailable`}>
						<p>
							No gateway returned a document matching the pinned identifier. The
							identifier above is the one recorded onchain.
						</p>
					</Notice>
				) : null}
				{doc.state === "inconsistent" ? (
					<Notice
						tone="caution"
						title={`${title} contradicts the newspaper's reference`}
					>
						<p>
							It is not shown as this newspaper's policy. The identifiers above
							are the ones recorded onchain.
						</p>
						<ul>
							{doc.problems.map((problem) => (
								<li key={problem}>{problem}</li>
							))}
						</ul>
					</Notice>
				) : null}
				{doc.state === "ok" ? render(doc.value) : null}
			</div>
		</Section>
	);
}

const bps = (value: number) => (
	<FractionValue value={{ numerator: BigInt(value), denominator: BPS }} />
);
const wad = (value: bigint) => (
	<FractionValue value={{ numerator: value, denominator: WAD }} />
);
const seconds = (value: bigint) => formatDuration(value);

function Parameters({ pool }: { pool: Pool }) {
	const { challengeParams: c, relevanceParams: r, reputationParams: p } = pool;
	return (
		<Section title="Parameters">
			<Notice tone="info" title="Not validated economics">
				<p>
					A newspaper's founder chooses these parameters, and they are fixed
					from the start. Neither they nor the reference profile's defaults have
					been validated by economic analysis or live operation.
				</p>
			</Notice>
			<div className="columns">
				<div>
					<h3>Accuracy challenges</h3>
					<DefinitionList
						compact
						items={[
							{
								term: PARAMETER_LABEL.minAuthorBondWei,
								detail: <EthAmount wei={pool.minAuthorBondWei} />,
							},
							{
								term: PARAMETER_LABEL.minChallengeStakeWei,
								detail: <EthAmount wei={c.minChallengeStakeWei} />,
							},
							{
								term: PARAMETER_LABEL.challengeTaxBps,
								detail: bps(c.challengeTaxBps),
							},
							{
								term: PARAMETER_LABEL.counterStakeAuthorSplitBps,
								detail: bps(c.counterStakeAuthorSplitBps),
							},
							{
								term: PARAMETER_LABEL.ddrTimeoutSeconds,
								detail: seconds(c.ddrTimeoutSeconds),
							},
							{
								term: PARAMETER_LABEL.withdrawalCooldownSeconds,
								detail: seconds(pool.withdrawalCooldownSeconds),
							},
							{
								term: PARAMETER_LABEL.protocolGracePeriodSeconds,
								detail: seconds(pool.protocolGracePeriodSeconds),
							},
						]}
					/>
				</div>
				<div>
					<h3>Rounds</h3>
					<DefinitionList
						compact
						items={[
							{
								term: PARAMETER_LABEL.seatSize,
								detail: <TokenAmount amount={r.seatSize} />,
							},
							{
								term: PARAMETER_LABEL.roundTargetSize,
								detail: `${r.roundTargetSize} seats`,
							},
							{
								term: PARAMETER_LABEL.cadenceSeconds,
								detail: seconds(r.cadenceSeconds),
							},
							{
								term: PARAMETER_LABEL.commitWindowSeconds,
								detail: seconds(r.commitWindowSeconds),
							},
							{
								term: PARAMETER_LABEL.revealWindowSeconds,
								detail: seconds(r.revealWindowSeconds),
							},
							{
								term: PARAMETER_LABEL.proofWindowSeconds,
								detail: seconds(r.proofWindowSeconds),
							},
							{
								term: PARAMETER_LABEL.coherenceKWad,
								detail: wad(r.coherenceKWad),
							},
							{
								term: PARAMETER_LABEL.epsilonSigmaWad,
								detail: wad(r.epsilonSigmaWad),
							},
							{
								term: PARAMETER_LABEL.ethFeePerSeatWei,
								detail: <EthAmount wei={r.ethFeePerSeatWei} />,
							},
							{
								term: "Curator pay of a full round",
								detail: <EthAmount wei={pool.roundRewardFloorWei} />,
							},
							{
								term: PARAMETER_LABEL.maxRandomnessFeeWei,
								detail: <EthAmount wei={r.maxRandomnessFeeWei} />,
							},
							{
								term: PARAMETER_LABEL.appealAdmissionSeconds,
								detail: seconds(r.appealAdmissionSeconds),
							},
							{
								term: PARAMETER_LABEL.appealFundingSeconds,
								detail: seconds(r.appealFundingSeconds),
							},
							{
								term: PARAMETER_LABEL.appealContributionMultiplierWad,
								detail: wad(r.appealContributionMultiplierWad),
							},
							{
								term: PARAMETER_LABEL.minFirstContributionWei,
								detail: (
									<>
										<EthAmount wei={r.minFirstContributionWei} />, or less where
										a proposed score needs little in total
									</>
								),
							},
						]}
					/>
				</div>
				<div>
					<h3>Author reputation</h3>
					<DefinitionList
						compact
						items={[
							{
								term: PARAMETER_LABEL.authorReputationDecayBpsPerEpoch,
								detail: bps(p.authorReputationDecayBpsPerEpoch),
							},
							{
								term: PARAMETER_LABEL.authorReputationDecayEpochSeconds,
								detail: seconds(p.authorReputationDecayEpochSeconds),
							},
							{
								term: PARAMETER_LABEL.authorBustSlashBps,
								detail: bps(p.authorBustSlashBps),
							},
						]}
					/>
				</div>
			</div>
		</Section>
	);
}

export function PoliciesPage({ params }: RouteProps) {
	const { config } = useShell();
	const poolId = parseId(params[PARAM.pool]);
	const record = useRead(
		(source) =>
			poolId === null
				? Promise.resolve(null)
				: source.getPool(poolId, config.deploymentId),
		[poolId, config.deploymentId],
	);
	if (record.state === "loading") return <Loading what="policies" />;
	if (record.state === "error")
		return <ReadFailure error={record.error} what="The newspaper" />;
	if (record.data === null)
		return <NotFound what="Newspaper" provenance={record.provenance} />;
	const { pool } = record.data;
	return (
		<>
			<PoolHeader pool={pool} title={`${pool.name}: policies`} />
			<DataSources answer={record} />
			<PolicyDocument
				title="Claim template"
				pool={pool}
				kind="claimTemplate"
				render={(doc) => <ClaimTemplateDoc doc={doc} />}
			/>
			<PolicyDocument
				title="Evidence policy"
				pool={pool}
				kind="evidencePolicy"
				render={(doc) => <EvidencePolicyDoc doc={doc} />}
			/>
			<PolicyDocument
				title="Relevance policy"
				pool={pool}
				kind="relevancePolicy"
				render={(doc) => <RelevancePolicyDoc doc={doc} />}
			/>
			<Parameters pool={pool} />
		</>
	);
}

import {
	RevisionHistorySchema,
	sourceClassesOfClaims,
} from "@truth-post/content";
import {
	type Claim,
	type Pool,
	prepareCreateClaim,
	prepareFinalizeAmendment,
	publishedClaimId,
} from "@truth-post/sdk";
import { formatEther } from "viem";
import {
	ACCEPTED_SOURCES,
	ARTICLE,
	AUTHOR_BOND,
	CLAIM_TEXT,
	FALSIFIABILITY_CRITERIA,
	FINALIZE_AMENDMENT,
	INITIAL_EVIDENCE,
	POST_A_CLAIM,
	POST_CLAIM,
	SUPPORTING_SOURCES,
} from "../copy/labels.ts";
import { CLAIM_STATUS_LABEL, noVerdictTerms } from "../copy/status.ts";
import { claimPath, PATTERN, poolPath, poolSubPath } from "../routes.ts";
import { Link, useShell } from "../shell/index.ts";
import { usePolicyDocument } from "../shell/usePolicyDocument.ts";
import { EthAmount, Notice, Section, Woodcut } from "../ui/index.ts";
import { ether, requireMinimumBond } from "./amounts.ts";
import { KeepDraft } from "./Draft.tsx";
import { stagePublication } from "./documents.ts";
import {
	attachments,
	EVIDENCE_TITLE,
	EvidenceFields,
	Input,
	PoolPicker,
	Repeater,
	Text,
} from "./Fields.tsx";
import { fieldNames, value } from "./input.ts";
import { Action } from "./Transaction.tsx";

const formNames = fieldNames(
	"headline",
	"summary",
	"body",
	"language",
	"geography",
	"timeframe",
	"statement",
	"criteria",
	"bond",
);

export function AuthorPage({ query }: { query: URLSearchParams }) {
	return (
		<div className="desk">
			<header className="page-header">
				<Woodcut name="quill" />
				<h1>{POST_A_CLAIM}</h1>
				<p className="dek">
					Put a bond behind a public, testable claim. No editor approves it.
					Anyone can challenge any proposition under this pool’s rules.
				</p>
			</header>
			<PoolPicker query={query}>
				{(pool) => <Publication pool={pool} />}
			</PoolPicker>
		</div>
	);
}

export const debunkingTerms =
	"Debunking one proposition closes the whole claim. The challenger receives the bond pinned at challenge opening and the author loses reputation in this pool.";

export function BondRisk({ amount }: { amount?: bigint }) {
	return (
		<p>
			Your full bond
			{amount !== undefined ? (
				<>
					{" "}
					of <EthAmount wei={amount} />
				</>
			) : null}{" "}
			stays locked until withdrawal completes, a decrease returns part of it, or
			the claim closes. {debunkingTerms} {noVerdictTerms}
		</p>
	);
}

export function RevisionRisk() {
	return (
		<p>
			Until you finalize the amendment, the last published revision can still be
			challenged. Finalizing resets confidence to zero and starts a revision
			with no relevance score until its own assessment. The old revision, its
			adjudication history and any pending relevance appeal remain intact.
		</p>
	);
}

function draft(data: FormData) {
	const criteria = data.getAll(formNames.criteria);
	const geography = value(data, formNames.geography);
	return {
		headline: value(data, formNames.headline),
		summary: value(data, formNames.summary),
		body: value(data, formNames.body),
		timeframe: { description: value(data, formNames.timeframe) },
		language: value(data, formNames.language),
		...(geography ? { geography } : {}),
		publishedAt: new Date().toISOString(),
		propositions: data.getAll(formNames.statement).map((text, index) => {
			const falsifiabilityCriteria = String(criteria[index] ?? "").trim();
			return {
				id: `p${index + 1}`,
				statement: String(text).trim(),
				...(falsifiabilityCriteria ? { falsifiabilityCriteria } : {}),
			};
		}),
	};
}

export function Publication({ pool, claim }: { pool: Pool; claim?: Claim }) {
	const { content } = useShell();
	const template = usePolicyDocument(pool, "claimTemplate");
	const evidence = usePolicyDocument(pool, "evidencePolicy");
	const problems = [template, evidence].flatMap((state) =>
		state.state === "inconsistent" ? state.problems : [],
	);
	if (problems.length)
		return (
			<Notice tone="negative" title="Pool rules inconsistent">
				{problems.join(" ")} This form cannot check a claim against unverified
				rules.{" "}
				<Link to={poolSubPath(PATTERN.policies, pool.poolId)}>
					Inspect the recorded policies
				</Link>
			</Notice>
		);
	if (template.state === "unavailable" || evidence.state === "unavailable")
		return (
			<Notice tone="negative" title="Pool rules unavailable">
				The pinned template and evidence policy are needed to check this claim.
				Retry after the gateways recover.
			</Notice>
		);
	if (template.state !== "ok" || evidence.state !== "ok")
		return <p role="status">Reading the pool’s pinned rules…</p>;
	const rules = template.value;
	const policy = evidence.value;
	const classes = sourceClassesOfClaims(rules, policy);
	return (
		<div className="stack">
			{pool.status === "Deprecated" && (
				<Notice tone="caution" title="Deprecated pool">
					The creator has marked this pool as deprecated. Check the successor
					before posting.
				</Notice>
			)}
			<p>
				<Link to={poolSubPath(PATTERN.policies, pool.poolId)}>
					Read {pool.name} policies
				</Link>{" "}
				· Template v{pool.claimTemplate.version} · Evidence policy v
				{pool.evidencePolicy.version}
			</p>
			{claim && (
				<>
					<Notice title={CLAIM_STATUS_LABEL.amendmentPending} tone="caution">
						Submit a complete replacement, including evidence.{" "}
						{rules.amendmentPolicy.notes}
					</Notice>
					<RevisionRisk />
				</>
			)}
			<KeepDraft
				id={
					claim
						? `claim-${claim.claimId}-${claim.currentRevision}`
						: `pool-${pool.poolId}`
				}
			>
				{(kept) => (
					<Action
						claim={claim}
						label={claim ? FINALIZE_AMENDMENT : POST_CLAIM}
						primary
						build={async ({ deployment, data }) => {
							const discardDraft = kept.discardLater();
							const amount = claim
								? claim.authorBondWei
								: requireMinimumBond(
										ether(value(data, formNames.bond)),
										pool.minAuthorBondWei,
									);
							const previous = claim
								? {
										history: (
											await content.fetchJson(
												claim.revisionHistoryCid,
												RevisionHistorySchema,
											)
										).value,
										manifestCid: claim.claimManifestCid,
										revision: claim.currentRevision,
										outcome: claim.adjudicationOutcome,
									}
								: undefined;
							const notes = await attachments(data, claim?.claimId);
							const staged = await stagePublication(
								{ pool, template: rules, evidencePolicy: policy },
								draft(data),
								notes,
								previous,
							);
							const { manifest, warnings, revision } = staged;
							return {
								call: claim
									? prepareFinalizeAmendment({
											deployment,
											claimId: claim.claimId,
											content: revision,
										})
									: prepareCreateClaim({
											deployment,
											poolId: pool.poolId,
											content: revision,
											value: amount,
										}),
								documents: staged.documents,
								onSuccess: discardDraft,
								review: (
									<>
										<p>
											{pool.name} · Revision {manifest.revision} ·{" "}
											{notes.length} evidence item(s)
										</p>
										<strong>{manifest.headline}</strong>
										<p>{manifest.summary}</p>
										<ol>
											{manifest.propositions.map((p) => (
												<li key={p.id}>{p.statement}</li>
											))}
										</ol>
										{warnings.length > 0 && (
											<Notice
												title="Warnings, not editorial approval"
												tone="caution"
											>
												<p>{warnings.map((f) => f.message).join(" · ")}</p>These
												do not prevent publication.
											</Notice>
										)}
										<BondRisk amount={amount} />
										{claim && <RevisionRisk />}
									</>
								),
								result: (receipt) => {
									const claimId = publishedClaimId(deployment, receipt);
									return (
										<p>
											Revision {manifest.revision} of “{manifest.headline}” is
											public.{" "}
											{claimId !== undefined && (
												<>
													<Link to={claimPath(pool.poolId, claimId)}>
														View claim #{String(claimId)}
													</Link>
													.{" "}
												</>
											)}
											Look for it under{" "}
											<Link to={poolSubPath(PATTERN.pending, pool.poolId)}>
												awaiting relevance
											</Link>{" "}
											in <Link to={poolPath(pool.poolId)}>{pool.name}</Link>.
										</p>
									);
								},
							};
						}}
					>
						<Section title={`${CLAIM_TEXT} and article`}>
							<Input
								label="Headline"
								name={formNames.headline}
								hint={rules.fieldValidationRules.headline?.description}
							/>
							<Text
								label="Summary"
								name={formNames.summary}
								hint={rules.fieldValidationRules.summary?.description}
							/>
							<Text
								label={ARTICLE}
								name={formNames.body}
								rows={9}
								hint="Write in Markdown. Keep sensitive information out of the public record."
							/>
							<Input
								label="Language"
								name={formNames.language}
								defaultValue="en"
								hint={rules.fieldValidationRules.language?.description}
							/>
							<Input
								label="Geography"
								name={formNames.geography}
								required={false}
								hint="Optional"
							/>
							<Input
								label="Timeframe"
								name={formNames.timeframe}
								hint="When should the propositions below be evaluated?"
							/>
						</Section>
						<Repeater
							title="Testable propositions"
							intro={rules.challengeabilityRequirements.guidelines.join(" ")}
							add="Add another proposition"
							initialRows={kept.rows(formNames.statement)}
						>
							{(i) => (
								<div key={`proposition-${i}`}>
									<Text
										label={`Proposition ${i + 1}`}
										name={formNames.statement}
									/>
									<Input
										label={`${FALSIFIABILITY_CRITERIA} ${i + 1}`}
										name={formNames.criteria}
										required={false}
										hint="What evidence would disprove this?"
									/>
								</div>
							)}
						</Repeater>
						<Repeater
							title={INITIAL_EVIDENCE}
							intro={
								<>
									{ACCEPTED_SOURCES}:{" "}
									{policy.admissibleSourceClasses.join(", ")}.{" "}
									{policy.supportingSourceClasses &&
										`${SUPPORTING_SOURCES}: ${policy.supportingSourceClasses.join(", ")}. `}
									{policy.insufficientEvidenceRule}
								</>
							}
							add="Add another piece of evidence"
							initialRows={kept.rows(EVIDENCE_TITLE)}
						>
							{(i) => (
								<EvidenceFields
									key={`evidence-${i}`}
									index={i}
									classes={classes}
								/>
							)}
						</Repeater>
						<Section title={AUTHOR_BOND}>
							{!claim && (
								<Input
									label={`${AUTHOR_BOND} (ETH)`}
									inputMode="decimal"
									name={formNames.bond}
									hint={`At least ${formatEther(pool.minAuthorBondWei)} ETH in this pool. A small bond builds confidence slowly.`}
								/>
							)}
							<BondRisk {...(claim ? { amount: claim.authorBondWei } : {})} />
						</Section>
					</Action>
				)}
			</KeepDraft>
		</div>
	);
}

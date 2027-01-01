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
import {
	ACCEPTED_SOURCES,
	ARTICLE,
	AUTHORS_BOND,
	CLAIM_TEXT,
	INITIAL_EVIDENCE,
	NO_LONGER_RECOMMENDED,
	PUBLISH_A_CLAIM,
	PUBLISH_CLAIM,
	PUBLISH_REVISION,
	SUPPORTING_SOURCES,
	WHAT_WOULD_PROVE_IT_FALSE,
} from "../copy/labels.ts";
import { CLAIM_STATUS_LABEL, noVerdictTerms } from "../copy/status.ts";
import {
	claimPath,
	PAGE_TITLE,
	PATTERN,
	poolPath,
	poolSubPath,
} from "../routes.ts";
import { Link, useShell } from "../shell/index.ts";
import { usePolicyDocument } from "../shell/usePolicyDocument.ts";
import { EthAmount, Notice, Section, Woodcut } from "../ui/index.ts";
import { ether, minimumBondHint, requireMinimumBond } from "./amounts.ts";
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
				<h1>{PUBLISH_A_CLAIM}</h1>
				<p className="dek">
					Put a bond behind a public, testable claim. No editor approves it.
					Anyone can challenge any statement under this newspaper’s rules.
				</p>
			</header>
			<PoolPicker query={query}>
				{(pool) => <Publication pool={pool} />}
			</PoolPicker>
		</div>
	);
}

export const debunkingTerms =
	"If the court upholds a challenge to one statement, the whole claim closes. The challenger receives the author's bond as it was when the challenge was filed, and the author loses reputation in this newspaper.";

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
			Until you publish the revision, the last published one can still be
			challenged. Publishing resets confidence to zero and starts a revision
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
			<Notice tone="negative" title="Newspaper rules inconsistent">
				{problems.join(" ")} This form cannot check a claim against unverified
				rules.{" "}
				<Link to={poolSubPath(PATTERN.policies, pool.poolId)}>
					Inspect the recorded policies
				</Link>
			</Notice>
		);
	if (template.state === "unavailable" || evidence.state === "unavailable")
		return (
			<Notice tone="negative" title="Newspaper rules unavailable">
				The pinned template and evidence policy are needed to check this claim.
				Retry after the gateways recover.
			</Notice>
		);
	if (template.state !== "ok" || evidence.state !== "ok")
		return <p role="status">Reading the newspaper’s pinned rules…</p>;
	const rules = template.value;
	const policy = evidence.value;
	const classes = sourceClassesOfClaims(rules, policy);
	return (
		<div className="stack">
			{pool.status === "Deprecated" && (
				<Notice tone="caution" title={NO_LONGER_RECOMMENDED}>
					The founder no longer recommends this newspaper. Check for a successor
					before publishing.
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
					<Notice title={CLAIM_STATUS_LABEL.beingRevised} tone="caution">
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
						label={claim ? PUBLISH_REVISION : PUBLISH_CLAIM}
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
												{PAGE_TITLE.pending}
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
								hint="When should the statements below be evaluated?"
							/>
						</Section>
						<Repeater
							title="Testable statements"
							intro={rules.challengeabilityRequirements.guidelines.join(" ")}
							add="Add another statement"
							initialRows={kept.rows(formNames.statement)}
						>
							{(i) => (
								<div key={`statement-${i}`}>
									<Text
										label={`Statement ${i + 1}`}
										name={formNames.statement}
									/>
									<Input
										label={`${WHAT_WOULD_PROVE_IT_FALSE} ${i + 1}`}
										name={formNames.criteria}
										required={false}
										hint="Name the evidence that would."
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
						<Section title={AUTHORS_BOND}>
							{!claim && (
								<Input
									label={`${AUTHORS_BOND} (ETH)`}
									inputMode="decimal"
									name={formNames.bond}
									hint={`${minimumBondHint(pool.minAuthorBondWei)} A small bond builds confidence slowly.`}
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

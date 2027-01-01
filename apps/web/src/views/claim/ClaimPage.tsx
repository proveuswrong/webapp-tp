import { articleDocument, type ClaimManifest } from "@truth-post/content";
import { type ClaimDetail, isArchiveEligible } from "@truth-post/sdk";
import { useId } from "react";
import {
	ARTICLE,
	STATEMENTS,
	WHAT_WOULD_PROVE_IT_FALSE,
} from "../../copy/labels.ts";
import { claimStatus, earlierRevisionRecord } from "../../copy/status.ts";
import { Link, type RouteProps } from "../../router/Router.tsx";
import { PARAM, parseId, poolPath } from "../../routes.ts";
import { Slot } from "../../shell/actionMount.tsx";
import { DataSources, GatewayNote } from "../../shell/DataSources.tsx";
import { useShell } from "../../shell/ShellContext.tsx";
import { type ContentState, useContent } from "../../shell/useContent.ts";
import { useRead } from "../../shell/useRead.ts";
import {
	Article,
	ClaimScore,
	Hash,
	Notice,
	Section,
	StatusBadge,
} from "../../ui/index.ts";
import { fallbackHeadline, useClaimManifest } from "../ClaimHeadline.tsx";
import { DeprecatedPoolNotice } from "../PoolHeader.tsx";
import { Loading, NotFound, ReadFailure } from "../ReadFailure.tsx";
import { ChallengesSection } from "./ChallengesSection.tsx";
import {
	EvidenceSection,
	PinnedPoliciesSection,
	RevisionHistorySection,
	RoundsSection,
} from "./RecordSections.tsx";
import { BondSection, ScoresSection } from "./ScoresSection.tsx";

const ACTIONS_ANCHOR = "act";

function ContentUnavailable({
	state,
	what,
}: {
	state: Extract<ContentState<unknown>, { state: "unavailable" }>;
	what: string;
}) {
	const { gatewayLabel } = useShell();
	return (
		<Notice tone="caution" title={`${what} is unavailable`}>
			<p>
				It could not be fetched and verified against its onchain identifier. The
				chain record on this page is complete and unaffected.
			</p>
			{state.attempts.length > 0 ? (
				<ul>
					{state.attempts.map((attempt) => (
						<li key={attempt.url}>
							{gatewayLabel(attempt.gatewayId)}:{" "}
							{attempt.error ?? "no verified response"}
						</li>
					))}
				</ul>
			) : (
				<p>{state.reason}</p>
			)}
		</Notice>
	);
}

function Statements({ manifest }: { manifest: ClaimManifest }) {
	return (
		<Section title={STATEMENTS}>
			<p className="meta">Timeframe: {manifest.timeframe.description}</p>
			<ol className="statements">
				{manifest.propositions.map((proposition) => (
					<li key={proposition.id}>
						<p>{proposition.statement}</p>
						{proposition.falsifiabilityCriteria ? (
							<p className="meta">
								{WHAT_WOULD_PROVE_IT_FALSE}:{" "}
								{proposition.falsifiabilityCriteria}
							</p>
						) : null}
					</li>
				))}
			</ol>
		</Section>
	);
}

function ArticleSection({ cid }: { cid: string }) {
	const body = useContent(cid, articleDocument.read);
	const { gatewayLabel } = useShell();
	if (body.state === "loading") return <Loading what="article" />;
	if (body.state === "unavailable")
		return <ContentUnavailable state={body} what="The article" />;
	return (
		<Section title={ARTICLE}>
			<Article body={body.value.body} format={body.value.format} />
			{body.value.citations && body.value.citations.length > 0 ? (
				<>
					<h3>Citations</h3>
					<ol>
						{body.value.citations.map((citation) => (
							<li key={citation.label}>{citation.label}</li>
						))}
					</ol>
				</>
			) : null}
			<GatewayNote attempts={body.attempts} gatewayLabel={gatewayLabel} />
		</Section>
	);
}

function ClaimArticle({ detail }: { detail: ClaimDetail }) {
	const { claim, pool } = detail;
	const manifest = useClaimManifest(claim);
	const { gatewayLabel } = useShell();
	const status = claimStatus(claim);
	const earlier = earlierRevisionRecord(claim);
	const headline =
		manifest.state === "ok" ? manifest.value.headline : fallbackHeadline(claim);
	const headlineId = useId();
	return (
		<article aria-labelledby={headlineId}>
			<header className="page-header">
				<p className="kicker">
					<Link to={poolPath(pool.poolId)}>{pool.name}</Link>
					<span>Claim {claim.claimId.toString()}</span>
					<span>Revision {claim.currentRevision}</span>
				</p>
				<p className="cluster">
					<StatusBadge tone={status.tone} label={status.label} />
					<ClaimScore claim={claim} score={claim.relevanceScore} />
				</p>
				<h1 id={headlineId}>{headline}</h1>
				{manifest.state === "ok" ? (
					<p className="dek">{manifest.value.summary}</p>
				) : null}
				<p className="meta">{status.explanation}</p>
				{earlier ? <p className="meta">{earlier}</p> : null}
				{isArchiveEligible(claim) ? null : (
					<p>
						<a href={`#${ACTIONS_ANCHOR}`}>Challenge or act on this claim</a>
					</p>
				)}
				<DeprecatedPoolNotice pool={pool} />
			</header>
			{manifest.state === "unavailable" ? (
				<ContentUnavailable state={manifest} what="The claim text" />
			) : null}
			{manifest.state === "ok" ? (
				<>
					<GatewayNote
						attempts={manifest.attempts}
						gatewayLabel={gatewayLabel}
					/>
					{manifest.value.articleBodyCid === claim.articleBodyCid ? null : (
						<Notice tone="caution" title="The claim text names another article">
							<p>
								The claim text points to article{" "}
								<Hash
									value={manifest.value.articleBodyCid}
									label="Article named by the claim text"
								/>
								, but the chain record for this revision points to{" "}
								<Hash
									value={claim.articleBodyCid}
									label="Article on the chain record"
								/>
								. The article below is the one on the chain record.
							</p>
						</Notice>
					)}
				</>
			) : null}
			<div className="claim__sheet">
				<div>
					{manifest.state === "ok" ? (
						<Statements manifest={manifest.value} />
					) : null}
					<ArticleSection cid={claim.articleBodyCid} />
				</div>
				<div className="claim__record">
					<ScoresSection detail={detail} />
					<BondSection detail={detail} />
					<RoundsSection detail={detail} />
					<RevisionHistorySection detail={detail} />
					<PinnedPoliciesSection detail={detail} />
				</div>
				<EvidenceSection detail={detail} />
			</div>
			<div className="desk" id={ACTIONS_ANCHOR}>
				<ChallengesSection detail={detail} />
				<Slot name="claim.actions" props={{ detail }} titled />
			</div>
		</article>
	);
}

export function ClaimPage({ params }: RouteProps) {
	const { config } = useShell();
	const poolId = parseId(params[PARAM.pool]);
	const claimId = parseId(params[PARAM.claim]);
	const detail = useRead(
		(source) =>
			poolId === null || claimId === null
				? Promise.resolve(null)
				: source.getClaim(poolId, claimId, config.deploymentId),
		[poolId, claimId, config.deploymentId],
	);
	if (detail.state === "loading") return <Loading what="claim" />;
	if (detail.state === "error")
		return <ReadFailure error={detail.error} what="The claim" />;
	if (detail.data === null)
		return <NotFound what="Claim" provenance={detail.provenance} />;
	return (
		<div aria-busy={detail.refreshing}>
			<DataSources answer={detail} asOfBlock={detail.data.currentBlock} />
			<ClaimArticle detail={detail.data} />
		</div>
	);
}

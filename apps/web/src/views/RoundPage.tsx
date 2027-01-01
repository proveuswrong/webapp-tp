import {
	type AppealChain,
	type AppealChainStatus,
	type AppealLevel,
	type AppealPosition,
	type Claim,
	type ClaimDetail,
	RELEVANCE_QUORUM_DENOMINATOR,
	RELEVANCE_QUORUM_NUMERATOR,
	type RelevanceRound,
	WAD,
} from "@truth-post/sdk";
import { useId } from "react";
import {
	FINAL_SCORE,
	FUNDING_TARGET,
	PROPOSED_SCORE,
	SERVICE_BUDGET,
} from "../copy/labels.ts";
import { PARAMETER_LABEL } from "../copy/parameters.ts";
import {
	APPEAL_LEVEL_STATUS,
	describeCancelReason,
	ROUND_PHASES,
	ROUND_STATUS,
	ROUND_STEP_LABEL,
	type RoundStep,
	SCORE_ORIGIN_LABEL,
} from "../copy/round.ts";
import { Link, type RouteProps } from "../router/Router.tsx";
import {
	appealLevelAnchor,
	claimPath,
	PARAM,
	parseId,
	poolPath,
	roundPath,
} from "../routes.ts";
import { Slot } from "../shell/actionMount.tsx";
import { DataSources } from "../shell/DataSources.tsx";
import { useShell } from "../shell/ShellContext.tsx";
import { useRead } from "../shell/useRead.ts";
import {
	DefinitionList,
	EthAmount,
	FractionValue,
	RelevanceScore,
	RoundScore,
	Section,
	StatusBadge,
	Time,
	Timeline,
	type TimelineStep,
} from "../ui/index.ts";
import { useClaimManifest } from "./ClaimHeadline.tsx";
import { Loading, NotFound, ReadFailure } from "./ReadFailure.tsx";

const DEADLINE_NOT_SET_BEFORE_DRAFT = 0n;

function phaseDeadlines(
	round: RelevanceRound,
): readonly (readonly [RoundStep, bigint])[] {
	if (round.commitClosesAt === DEADLINE_NOT_SET_BEFORE_DRAFT) return [];
	return [
		["CommitOpen", round.commitClosesAt],
		["RevealOpen", round.revealClosesAt],
		["Scoring", round.proofClosesAt],
	];
}

function roundSteps(round: RelevanceRound): TimelineStep[] {
	const currentIndex = ROUND_PHASES.findIndex(
		(phase) => phase === round.status,
	);
	const deadline = new Map(phaseDeadlines(round));
	return ROUND_PHASES.map((phase, index) => {
		const closes = deadline.get(phase);
		const finished = round.status === "Finalized" && phase === "Finalized";
		const state: TimelineStep["state"] =
			index < currentIndex || finished
				? "done"
				: index === currentIndex
					? "current"
					: "upcoming";
		return {
			key: phase,
			label: ROUND_STEP_LABEL[phase],
			state,
			...(closes !== undefined
				? {
						when: (
							<>
								Closes <Time seconds={closes} />
							</>
						),
					}
				: {}),
			...(phase === "Finalized" && round.finalizedAt !== null
				? { when: <Time seconds={round.finalizedAt} /> }
				: {}),
		};
	});
}

function CancelledLifecycle({ round }: { round: RelevanceRound }) {
	if (phaseDeadlines(round).length === 0) {
		return (
			<p>
				The round was cancelled before its jury was drawn, so it never had
				deadlines to commit, reveal or prove a leak.
			</p>
		);
	}
	return (
		<>
			<p>The round's scheduled deadlines were:</p>
			<DefinitionList
				compact
				items={phaseDeadlines(round).map(([phase, closes]) => ({
					term: `${ROUND_STEP_LABEL[phase]} closes`,
					detail: <Time seconds={closes} />,
				}))}
			/>
		</>
	);
}

const APPEAL_CHAIN_STATUS_LABEL: Readonly<Record<AppealChainStatus, string>> = {
	Open: "Open",
	Finalized: "Final",
	CancelledPreContest: "Cancelled before contest",
};

function wadFraction(value: bigint) {
	return { numerator: value, denominator: WAD };
}

function RoundBreakdown({ round }: { round: RelevanceRound }) {
	const drawnSeats = round.draftedCurators.reduce(
		(sum, seat) => sum + seat.seats,
		0,
	);
	const revealedSeats = round.revealedScores.reduce(
		(sum, score) => sum + score.seats,
		0,
	);
	return (
		<DefinitionList
			items={[
				{
					term: "Issued score, the seat-weighted median",
					detail: <RoundScore round={round} label="Score" />,
				},
				{
					term: "Dispersion (standard deviation from the median)",
					detail:
						round.stdDevWad !== null ? (
							<FractionValue value={wadFraction(round.stdDevWad)} />
						) : (
							"Not computed"
						),
				},
				{
					term: PARAMETER_LABEL.epsilonSigmaWad,
					detail: <FractionValue value={wadFraction(round.epsilonSigmaWad)} />,
				},
				{
					term: "Seats",
					detail: `${revealedSeats} of ${drawnSeats} drawn seats revealed (target ${round.targetRoundSize}). Quorum: valid reveals for at least ${RELEVANCE_QUORUM_NUMERATOR} in ${RELEVANCE_QUORUM_DENOMINATOR} drawn seats.`,
				},
				{
					term: "Curators holding these seats",
					detail: `${round.draftedCurators.length}`,
				},
				{ term: "Commitments", detail: `${round.commitments.length}` },
				{
					term: "Coherent curators",
					detail: `${round.coherentCurators.length}`,
				},
				{
					term: "Proved leak reports",
					detail: `${round.preRevealLeakReports.length}`,
				},
				{
					term: `${SERVICE_BUDGET} reserved`,
					detail: <EthAmount wei={round.reservedRoundRewardWei} />,
				},
				{
					term: "Service fees assigned",
					detail: (
						<>
							<EthAmount wei={round.rewardSummary.totalEthServiceFeesWei} />
							<span className="meta">
								{" "}
								The fee of each curator who revealed on time, or of the reporter
								where a leak was proved.
							</span>
						</>
					),
				},
				{ term: "Snapshot block", detail: round.snapshotBlock.toString() },
			]}
		/>
	);
}

function PositionRow({
	detail,
	round,
	chain,
	level,
	position,
}: {
	detail: ClaimDetail;
	round: RelevanceRound;
	chain: AppealChain;
	level: AppealLevel;
	position: AppealPosition;
}) {
	return (
		<li className="card">
			<p className="cluster">
				<span>
					{PROPOSED_SCORE} <FractionValue value={position.proposedScore} />
				</span>
				{position.fullyFunded ? (
					<StatusBadge tone="info" label="Fully funded" />
				) : null}
				{position.cancelled ? (
					<StatusBadge tone="neutral" label="Cancelled" />
				) : null}
			</p>
			<label className="meta">
				Funding <EthAmount wei={position.fundedWei} /> of{" "}
				<EthAmount wei={position.targetWei} />
				<progress
					max={position.targetWei.toString()}
					value={position.fundedWei.toString()}
				/>
			</label>
			<p className="meta">
				{position.contributions.length}{" "}
				{position.contributions.length === 1 ? "contribution" : "contributions"}
				{position.payoutAllocationWei !== null ? (
					<>
						; payout allocation <EthAmount wei={position.payoutAllocationWei} />
					</>
				) : null}
			</p>
			<Slot
				name="appeal.position"
				props={{ detail, round, chain, level, position }}
			/>
		</li>
	);
}

function AppealLevelCard({
	detail,
	round,
	chain,
	level,
}: {
	detail: ClaimDetail;
	round: RelevanceRound;
	chain: AppealChain;
	level: AppealLevel;
}) {
	const { claim } = detail;
	const outcome = APPEAL_LEVEL_STATUS[level.levelStatus];
	const titleId = useId();
	return (
		<li
			id={appealLevelAnchor(level.level)}
			className="card"
			aria-labelledby={titleId}
		>
			<h3 id={titleId}>
				Appeal level {level.level}{" "}
				<StatusBadge tone={outcome.tone} label={outcome.label} />
			</h3>
			<p className="meta">{outcome.explanation}</p>
			<DefinitionList
				compact
				items={[
					{
						term: "Score under appeal",
						detail: (
							<Link
								to={roundPath(
									claim.poolId,
									claim.claimId,
									level.referencedRoundId,
								)}
							>
								Round {level.referencedRoundId.toString()}
							</Link>
						),
					},
					{
						term: "Admission closes",
						detail: <Time seconds={level.admissionClosesAt} />,
					},
					{
						term: "Funding closes",
						detail: <Time seconds={level.fundingClosesAt} />,
					},
					{
						term: FUNDING_TARGET,
						detail: <EthAmount wei={level.positionTargetWei} />,
					},
					{
						term: "Planned appeal jury",
						detail: `${level.plannedJurySize} seats`,
					},
					{
						term: "Maximum service fees",
						detail: <EthAmount wei={level.maxFeeWei} />,
					},
					...(level.netPotWei !== null
						? [
								{
									term: "Net pot",
									detail: <EthAmount wei={level.netPotWei} />,
								},
							]
						: []),
				]}
			/>
			{level.positions.length > 0 ? (
				<ul
					className="card-list"
					aria-label={`Proposed scores at level ${level.level}`}
				>
					{level.positions.map((position) => (
						<PositionRow
							key={position.positionId.toString()}
							detail={detail}
							round={round}
							chain={chain}
							level={level}
							position={position}
						/>
					))}
				</ul>
			) : (
				<p>No score has been proposed at this level.</p>
			)}
			<Slot name="appeal.actions" props={{ detail, round, chain, level }} />
		</li>
	);
}

function AppealChainSection({
	detail,
	round,
	chain,
}: {
	detail: ClaimDetail;
	round: RelevanceRound;
	chain: AppealChain;
}) {
	return (
		<Section title={`Appeal chain ${chain.chainId.toString()}`}>
			<DefinitionList
				compact
				items={[
					{
						term: "Status",
						detail: APPEAL_CHAIN_STATUS_LABEL[chain.status],
					},
					{
						term: FINAL_SCORE,
						detail:
							chain.status === "Open" && chain.terminalScore === null ? (
								"Not settled while the appeal chain is open"
							) : (
								<>
									<RelevanceScore
										score={chain.terminalScore}
										label="Score"
										final={chain.status !== "Open"}
									/>
									{chain.terminalScoreOrigin ? (
										<span className="meta">
											{" "}
											{SCORE_ORIGIN_LABEL[chain.terminalScoreOrigin]}.
										</span>
									) : null}
								</>
							),
					},
					...(chain.finalizedAt !== null
						? [
								{
									term: "Settled",
									detail: <Time seconds={chain.finalizedAt} />,
								},
							]
						: []),
				]}
			/>
			<ol className="card-list">
				{chain.levels.map((level) => (
					<AppealLevelCard
						key={level.level}
						detail={detail}
						round={round}
						chain={chain}
						level={level}
					/>
				))}
			</ol>
		</Section>
	);
}

function chainsForRound(
	detail: ClaimDetail,
	round: RelevanceRound,
): AppealChain[] {
	return detail.appealChains.filter(
		(chain) =>
			chain.originRoundId === round.roundId ||
			chain.chainId === round.appealChainId,
	);
}

function ScoredHeadline({ claim }: { claim: Claim }) {
	const manifest = useClaimManifest(claim);
	if (manifest.state !== "ok") return null;
	return (
		<p className="dek">
			<Link to={claimPath(claim.poolId, claim.claimId)}>
				{manifest.value.headline}
			</Link>
		</p>
	);
}

export function RoundPage({ params }: RouteProps) {
	const { config } = useShell();
	const poolId = parseId(params[PARAM.pool]);
	const claimId = parseId(params[PARAM.claim]);
	const roundId = parseId(params[PARAM.round]);
	const detail = useRead(
		(source) =>
			poolId === null || claimId === null
				? Promise.resolve(null)
				: source.getClaim(poolId, claimId, config.deploymentId),
		[poolId, claimId, config.deploymentId],
	);
	if (detail.state === "loading") return <Loading what="round" />;
	if (detail.state === "error")
		return <ReadFailure error={detail.error} what="The round" />;
	const data = detail.data;
	const round = data?.rounds.find((candidate) => candidate.roundId === roundId);
	if (!data || !round)
		return <NotFound what="Round" provenance={detail.provenance} />;
	const status = ROUND_STATUS[round.status];
	return (
		<div aria-busy={detail.refreshing}>
			<DataSources answer={detail} asOfBlock={data.currentBlock} />
			<header className="page-header">
				<p className="kicker">
					<Link to={poolPath(round.poolId)}>{data.pool.name}</Link>
					<Link to={claimPath(round.poolId, round.claimId)}>
						Claim {round.claimId.toString()}
					</Link>
					<span>Revision {round.revision}</span>
				</p>
				<p className="cluster">
					<StatusBadge tone={status.tone} label={status.label} />
				</p>
				<h1>
					{round.isAppeal
						? `Appeal jury round ${round.roundId}`
						: `Relevance round ${round.roundId}`}
				</h1>
				{round.revision === data.claim.currentRevision ? (
					<ScoredHeadline claim={data.claim} />
				) : null}
				<p className="meta">
					{status.explanation}
					{round.cancelReason
						? ` Reason: ${describeCancelReason(round.cancelReason)}`
						: null}
				</p>
			</header>
			<Section title="Lifecycle">
				{round.status === "Cancelled" ? (
					<CancelledLifecycle round={round} />
				) : (
					<Timeline
						label={`Round ${round.roundId.toString()} lifecycle`}
						steps={roundSteps(round)}
					/>
				)}
			</Section>
			<Section title="Breakdown">
				<RoundBreakdown round={round} />
			</Section>
			<Slot name="round.actions" props={{ detail: data, round }} />
			{chainsForRound(data, round).map((chain) => (
				<AppealChainSection
					key={chain.chainId.toString()}
					detail={data}
					round={round}
					chain={chain}
				/>
			))}
		</div>
	);
}

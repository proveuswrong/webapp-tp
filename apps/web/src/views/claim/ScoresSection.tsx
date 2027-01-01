import { type ClaimDetail, isMainFeedEligible } from "@truth-post/sdk";
import { AUTHOR_BOND } from "../../copy/labels.ts";
import { SCORE_ORIGIN_LABEL } from "../../copy/round.ts";
import { CONFIDENCE_DISCLAIMER, CONFIDENCE_SCORE } from "../../copy/score.ts";
import { formatDuration } from "../../format/time.ts";
import { Link } from "../../router/Router.tsx";
import { roundPath } from "../../routes.ts";
import {
	ClaimScore,
	ConfidenceValue,
	DefinitionList,
	EthAmount,
	FractionValue,
	Section,
	Time,
} from "../../ui/index.ts";
import { OpenAppeal } from "./OpenAppeal.tsx";

const ACCRUAL_LABEL = {
	Accruing: "Accruing while the claim is live and unchallenged",
	Paused:
		"Paused: the claim is under dispute, being amended or pending withdrawal",
	Terminated: "Frozen: the claim is no longer live",
} as const;

export function ScoresSection({ detail }: { detail: ClaimDetail }) {
	const { claim, confidence } = detail;
	const current = claim.revisions.find(
		(revision) => revision.revision === claim.currentRevision,
	);
	const openAppeals = detail.appealChains.filter(
		(chain) => chain.status === "Open",
	);
	const appealsHoldRounds = openAppeals.length > 0;
	const percentile = isMainFeedEligible(claim)
		? confidence.displayPercentile
		: null;
	return (
		<Section title="Scores">
			<div className="columns">
				<div>
					<h3>Relevance of revision {claim.currentRevision}</h3>
					<p className="figure-big">
						<ClaimScore claim={claim} score={claim.relevanceScore} />
					</p>
					{current?.adoptedScoreOrigin ? (
						<p className="figure-caption">
							{SCORE_ORIGIN_LABEL[current.adoptedScoreOrigin]}
							{current.adoptedRoundId !== null ? (
								<>
									{" "}
									(
									<Link
										to={roundPath(
											claim.poolId,
											claim.claimId,
											current.adoptedRoundId,
										)}
									>
										round {current.adoptedRoundId.toString()}
									</Link>
									).
								</>
							) : (
								"."
							)}
						</p>
					) : (
						<p className="figure-caption">
							This revision has no adopted score of its own. Scores of earlier
							revisions stay with those revisions and are never carried over.
						</p>
					)}
					{appealsHoldRounds ? (
						<p className="meta">
							No ordinary relevance round starts while a score can be appealed
							or is under appeal. Once that has ended, the next can start after
							another{" "}
							{formatDuration(detail.pool.relevanceParams.cadenceSeconds)}.
						</p>
					) : claim.nextRelevanceRoundAt !== null ? (
						<p className="meta">
							A relevance round can start from{" "}
							<Time seconds={claim.nextRelevanceRoundAt} />, once someone
							schedules the pool's due rounds and its budget covers them.
						</p>
					) : null}
					{openAppeals.map((chain) => (
						<OpenAppeal
							key={chain.chainId.toString()}
							claim={claim}
							chain={chain}
						/>
					))}
				</div>
				<div>
					<h3>{CONFIDENCE_SCORE}</h3>
					<p className="figure-big">
						<ConfidenceValue integral={confidence.confidenceIntegral} />
					</p>
					<DefinitionList
						compact
						items={[
							{
								term: "Accrual",
								detail: ACCRUAL_LABEL[confidence.accrualState],
							},
							{
								term: "Percentile in this pool",
								detail: percentile ? (
									<FractionValue value={percentile} />
								) : (
									"Shown only while the claim is in the main feed"
								),
							},
							{
								term: AUTHOR_BOND,
								detail: <EthAmount wei={claim.authorBondWei} />,
							},
						]}
					/>
					<p className="figure-caption">{CONFIDENCE_DISCLAIMER}</p>
				</div>
			</div>
		</Section>
	);
}

export function BondSection({ detail }: { detail: ClaimDetail }) {
	const { claim } = detail;
	return (
		<Section title="Bond">
			<DefinitionList
				items={[
					{
						term: "Current bond",
						detail: <EthAmount wei={claim.authorBondWei} />,
					},
					...(claim.pendingBondAdjustmentWei !== null &&
					claim.bondAdjustmentEffectiveAt !== null
						? [
								{
									term: "Pending adjustment",
									detail: (
										<>
											<EthAmount wei={claim.pendingBondAdjustmentWei} /> takes
											effect <Time seconds={claim.bondAdjustmentEffectiveAt} />
										</>
									),
								},
							]
						: []),
					...(claim.withdrawalAvailableAt !== null
						? [
								{
									term: "Withdrawal available",
									detail: <Time seconds={claim.withdrawalAvailableAt} />,
								},
							]
						: []),
					...(claim.pausedWithdrawalSeconds !== null
						? [
								{
									term: "Withdrawal paused",
									detail: `${formatDuration(claim.pausedWithdrawalSeconds)} of the cooldown left once no challenge remains`,
								},
							]
						: []),
				]}
			/>
		</Section>
	);
}

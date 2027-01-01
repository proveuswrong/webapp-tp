import type { AppealChain, Claim } from "@truth-post/sdk";
import { APPEAL_LEVEL_STATUS } from "../../copy/round.ts";
import { Link } from "../../router/Router.tsx";
import { appealLevelAnchor, roundPath } from "../../routes.ts";
import { DefinitionList, EthAmount, Notice, Time } from "../../ui/index.ts";

export function OpenAppeal({
	claim,
	chain,
}: {
	claim: Claim;
	chain: AppealChain;
}) {
	const level = chain.levels.at(-1);
	if (!level) return null;
	const status = APPEAL_LEVEL_STATUS[level.levelStatus];
	const details = `${roundPath(claim.poolId, claim.claimId, chain.originRoundId)}#${appealLevelAnchor(level.level)}`;
	return (
		<Notice
			tone={status.tone}
			title={
				level.positions.length > 0
					? `The score of revision ${chain.revision} is under appeal`
					: `The score of revision ${chain.revision} can still be appealed`
			}
		>
			<p>
				{status.label}. {status.explanation}
			</p>
			<DefinitionList
				compact
				items={[
					{
						term: "New scores can be proposed until",
						detail: <Time seconds={level.admissionClosesAt} />,
					},
					{
						term: "Proposed scores can be funded until",
						detail: <Time seconds={level.fundingClosesAt} />,
					},
					{
						term: "Cost of one proposed score, shared by its backers",
						detail: <EthAmount wei={level.positionTargetWei} />,
					},
					{
						term: "Jury, if the appeal is contested",
						detail: `${level.plannedJurySize} seats`,
					},
				]}
			/>
			<p>
				<Link to={details}>See the appeal and the scores proposed</Link>
			</p>
		</Notice>
	);
}

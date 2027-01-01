import {
	CURATE,
	NEWSPAPER_ACTIONS,
	PUBLISH_A_CLAIM,
	START_A_NEWSPAPER,
} from "../copy/labels.ts";
import { PARAM, PATTERN } from "../routes.ts";
import { type ActionExtension, Link } from "../shell/index.ts";
import { WalletMenu } from "../wallet/Wallet.tsx";
import { ClaimActions } from "./Accuracy.tsx";
import { AppealActions, PositionActions } from "./Appeals.tsx";
import { AuthorPage } from "./Author.tsx";
import { ChallengeActions } from "./Challenges.tsx";
import { CuratePage, curatePath } from "./Curator.tsx";
import { CreatePoolPage, PoolActions } from "./Pools.tsx";
import { RequeueClaim, RoundActions, Schedule } from "./Rounds.tsx";
import { ActionsProvider } from "./Transaction.tsx";
import { VotesDue } from "./Votes.tsx";

export const actionExtension: ActionExtension = {
	Provider: ActionsProvider,
	routes: [
		{
			id: "author",
			pattern: PATTERN.author,
			title: PUBLISH_A_CLAIM,
			nav: { label: PUBLISH_A_CLAIM },
			newspaperInQuery: true,
			Component: AuthorPage,
		},
		{
			id: "curate",
			pattern: curatePath,
			title: CURATE,
			nav: { label: CURATE },
			newspaperInQuery: true,
			Component: CuratePage,
		},
		{
			id: "create-pool",
			pattern: PATTERN.createPool,
			title: START_A_NEWSPAPER,
			nav: { label: START_A_NEWSPAPER },
			Component: CreatePoolPage,
		},
	],
	panels: {
		"header.wallet": WalletMenu,
		"page.notices": VotesDue,
		"pool.curator": ({ pool }) => (
			<Link to={`${curatePath}?${PARAM.pool}=${pool.poolId}`}>
				Manage stake and assignments in {pool.name}
			</Link>
		),
		"pool.actions": ({ pool }) => (
			<details>
				<summary>{NEWSPAPER_ACTIONS}</summary>
				<PoolActions pool={pool} />
				<Schedule pool={pool} />
			</details>
		),
		"claim.actions": ({ detail }) => (
			<>
				<ClaimActions detail={detail} />
				<RequeueClaim detail={detail} />
			</>
		),
		"challenge.actions": ChallengeActions,
		"round.actions": RoundActions,
		"appeal.actions": AppealActions,
		"appeal.position": PositionActions,
	},
};

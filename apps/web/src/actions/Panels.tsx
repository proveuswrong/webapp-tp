import { CREATE_A_POOL, CURATE, POST_A_CLAIM } from "../copy/labels.ts";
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
			title: POST_A_CLAIM,
			nav: { label: POST_A_CLAIM },
			Component: AuthorPage,
		},
		{
			id: "curate",
			pattern: curatePath,
			title: CURATE,
			nav: { label: CURATE },
			Component: CuratePage,
		},
		{
			id: "create-pool",
			pattern: PATTERN.createPool,
			title: CREATE_A_POOL,
			nav: { label: CREATE_A_POOL },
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
				<summary>Pool actions</summary>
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

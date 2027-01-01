import { FEED_VIEWS, type Pool } from "@truth-post/sdk";
import {
	NO_LONGER_RECOMMENDED,
	newspaperNumber,
	PUBLISH_A_CLAIM,
} from "../copy/labels.ts";
import { Link, useRouter } from "../router/Router.tsx";
import {
	authorPath,
	FEED_PAGE,
	PAGE_TITLE,
	PATTERN,
	poolPath,
	poolSubPath,
} from "../routes.ts";
import { Notice, StatusBadge } from "../ui/index.ts";

const FEED_TABS = FEED_VIEWS.map((view) => ({
	pattern: PATTERN[FEED_PAGE[view]],
	label: PAGE_TITLE[FEED_PAGE[view]],
}));

export function DeprecatedPoolNotice({ pool }: { pool: Pool }) {
	if (pool.status !== "Deprecated") return null;
	return (
		<Notice tone="caution" title={NO_LONGER_RECOMMENDED}>
			<p>
				This is advice from the founder of this newspaper. Everything in it
				keeps working: its claims can be read and challenged, and new claims can
				still be published here.
				{pool.successorPoolId !== null ? (
					<>
						{" "}
						Its successor is{" "}
						<Link to={poolPath(pool.successorPoolId)}>
							{newspaperNumber(pool.successorPoolId).toLowerCase()}
						</Link>
						.
					</>
				) : (
					" No successor is recorded."
				)}
			</p>
		</Notice>
	);
}

const POOL_RECORD_PAGES = ["policies", "health"] as const;

export function PoolHeader({ pool, title }: { pool: Pool; title?: string }) {
	const { location } = useRouter();
	return (
		<header className="page-header">
			<p className="kicker">
				<span>{newspaperNumber(pool.poolId)}</span>
				<span>{pool.slug}</span>
				{pool.status === "Deprecated" ? (
					<StatusBadge tone="caution" label={NO_LONGER_RECOMMENDED} />
				) : null}
			</p>
			<h1>{title ?? pool.name}</h1>
			<p className="dek">{pool.topicDescription}</p>
			<DeprecatedPoolNotice pool={pool} />
			<div className="bar">
				<nav aria-label="Pages of this newspaper" className="tabs">
					<ul>
						{FEED_TABS.map((tab) => {
							const to = poolSubPath(tab.pattern, pool.poolId);
							return (
								<li key={tab.pattern}>
									<Link to={to} current={location.pathname === to}>
										{tab.label}
									</Link>
								</li>
							);
						})}
					</ul>
				</nav>
				<div className="cluster">
					{POOL_RECORD_PAGES.map((page) => {
						const to = poolSubPath(PATTERN[page], pool.poolId);
						return (
							<Link key={page} to={to} current={location.pathname === to}>
								{PAGE_TITLE[page]}
							</Link>
						);
					})}
					<Link className="button" to={authorPath(pool.poolId)}>
						{PUBLISH_A_CLAIM} in this newspaper
					</Link>
				</div>
			</div>
		</header>
	);
}

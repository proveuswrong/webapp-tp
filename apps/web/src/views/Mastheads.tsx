import { FEED_VIEWS, type Pool } from "@truth-post/sdk";
import type { CSSProperties } from "react";
import {
	A_FACTORY_OF_NEWSPAPERS,
	NO_LONGER_RECOMMENDED,
	newspaperNumber,
	PUBLISH_A_CLAIM,
	START_A_NEWSPAPER,
} from "../copy/labels.ts";
import { CONFIDENCE, WHAT_CONFIDENCE_MEASURES } from "../copy/score.ts";
import { formatDay } from "../format/time.ts";
import { Link } from "../router/Router.tsx";
import {
	authorPath,
	FEED_PAGE,
	FRONT_PAGE,
	PAGE_TITLE,
	PATTERN,
	poolPath,
	poolSubPath,
	SITE_NAME,
} from "../routes.ts";
import { useNewspaper } from "../shell/Newspaper.tsx";
import { classes } from "../ui/classes.ts";
import { Notice } from "../ui/index.ts";

/** How Truth Post presents itself on the home page, where no newspaper is open. */
export function FactoryMasthead() {
	return (
		<div className="factory">
			<div className="factory__words">
				<p className="factory__name">
					<span className="emblem" aria-hidden="true" />
					{SITE_NAME}
				</p>
				<p className="factory__what">{A_FACTORY_OF_NEWSPAPERS}</p>
				<p>
					Anyone can start one, and none has an editor. Authors put a bond
					behind every claim, curators drawn by lot decide how relevant it is,
					and an outside court decides challenges.
				</p>
				<Link className="button" to={PATTERN.createPool}>
					{START_A_NEWSPAPER}
				</Link>
			</div>
			<div className="factory__picture" aria-hidden="true" />
		</div>
	);
}

const FEED_PAGES = FEED_VIEWS.map((view) => FEED_PAGE[view]);
const RECORD_PAGES = ["policies", "health"] as const;

function NewspaperPages({
	pool,
	openPage,
}: {
	pool: Pool;
	openPage: string | undefined;
}) {
	return (
		<div className="bar">
			<nav aria-label="Pages of this newspaper" className="tabs">
				<ul>
					{[...FEED_PAGES, ...RECORD_PAGES].map((page) => (
						<li key={page}>
							<Link
								to={poolSubPath(PATTERN[page], pool.poolId)}
								current={page === openPage}
							>
								{PAGE_TITLE[page]}
							</Link>
						</li>
					))}
				</ul>
			</nav>
			<Link className="button" to={authorPath(pool.poolId)}>
				{PUBLISH_A_CLAIM} in this newspaper
			</Link>
		</div>
	);
}

/** A newspaper's own name over all its pages, set as wide as the page allows on its front page; `openPage` is the open route's id. */
export function NewspaperMasthead({
	openPage,
}: {
	openPage: string | undefined;
}) {
	const newspaper = useNewspaper();
	if (newspaper === null) return null;
	if (newspaper.state === "loading")
		return <div className="nameplate nameplate--unread" />;
	if (newspaper.state === "error" || newspaper.data === null) return null;
	const { pool } = newspaper.data;
	const onFrontPage = openPage === FEED_PAGE[FRONT_PAGE];
	const letters = { "--letters": pool.name.length } as CSSProperties;
	return (
		<div className={classes("nameplate", onFrontPage && "nameplate--front")}>
			<p className="nameplate__name" style={letters}>
				<Link className="nameplate__link" to={poolPath(pool.poolId)}>
					{pool.name}
				</Link>
			</p>
			{onFrontPage ? (
				<p className="nameplate__topic">{pool.topicDescription}</p>
			) : null}
			<div className="nameplate__folio">
				<p>
					{newspaperNumber(pool.poolId)}: no editor, and nobody checked its name
				</p>
				{onFrontPage ? <p>{formatDay(new Date())}</p> : null}
				<p>
					{CONFIDENCE} {WHAT_CONFIDENCE_MEASURES}
				</p>
			</div>
			<NewspaperPages pool={pool} openPage={openPage} />
		</div>
	);
}

/** The founder's advice against the open newspaper, if there is any. */
export function FoundersAdvice() {
	const newspaper = useNewspaper();
	if (newspaper?.state !== "ok" || newspaper.data === null) return null;
	const { status, successorPoolId } = newspaper.data.pool;
	if (status !== "Deprecated") return null;
	return (
		<Notice tone="caution" title={NO_LONGER_RECOMMENDED}>
			<p>
				This is advice from the founder of this newspaper. Everything in it
				keeps working: its claims can be read and challenged, and new claims can
				still be published here.
				{successorPoolId !== null ? (
					<>
						{" "}
						Its successor is{" "}
						<Link to={poolPath(successorPoolId)}>
							{newspaperNumber(successorPoolId).toLowerCase()}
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

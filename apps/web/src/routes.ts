import type { FeedView } from "@truth-post/sdk";
import { buildPath, segments } from "./router/path.ts";

export const SITE_NAME = "Truth Post";

/** Names of the route parameters; patterns, builders and views all read them from here. */
export const PARAM = {
	pool: "poolId",
	claim: "claimId",
	round: "roundId",
} as const;

const NEWSPAPERS = "/newspapers";
const NEWSPAPER = `${NEWSPAPERS}/:${PARAM.pool}`;
const CLAIM = `${NEWSPAPER}/claims/:${PARAM.claim}`;

/** URL patterns of the reading surfaces; build links with the functions below, never by hand. */
export const PATTERN = {
	directory: "/",
	feed: NEWSPAPER,
	dispute: `${NEWSPAPER}/under-challenge`,
	archive: `${NEWSPAPER}/archive`,
	pending: `${NEWSPAPER}/waiting`,
	policies: `${NEWSPAPER}/policies`,
	health: `${NEWSPAPER}/budget-and-curators`,
	claim: CLAIM,
	round: `${CLAIM}/rounds/:${PARAM.round}`,
	status: "/status",
	author: "/author",
	createPool: `${NEWSPAPERS}/new`,
} as const;

export type ReadingPage = Exclude<
	keyof typeof PATTERN,
	"author" | "createPool"
>;

/** The title of each reading page: its heading, document title and navigation label. */
export const PAGE_TITLE: Readonly<Record<ReadingPage, string>> = {
	directory: "Newspapers",
	feed: "Front page",
	dispute: "Under challenge",
	archive: "Archive",
	pending: "Waiting",
	policies: "Policies",
	health: "Budget and curators",
	claim: "Claim",
	round: "Round",
	status: "System status",
};

/** The reading page that shows each feed view. */
export const FEED_PAGE = {
	main: "feed",
	dispute: "dispute",
	archive: "archive",
	pending: "pending",
} as const satisfies Readonly<Record<FeedView, ReadingPage>>;

/** The feed a newspaper opens with. */
export const FRONT_PAGE: FeedView = "main";

export const ORDER_PARAM = "order";

const id = (value: bigint) => value.toString();

export const poolPath = (poolId: bigint) =>
	poolSubPath(PATTERN[FEED_PAGE[FRONT_PAGE]], poolId);
export const poolSubPath = (pattern: string, poolId: bigint) =>
	buildPath(pattern, { [PARAM.pool]: id(poolId) });
export const claimPath = (poolId: bigint, claimId: bigint) =>
	buildPath(PATTERN.claim, {
		[PARAM.pool]: id(poolId),
		[PARAM.claim]: id(claimId),
	});
export const roundPath = (poolId: bigint, claimId: bigint, roundId: bigint) =>
	buildPath(PATTERN.round, {
		[PARAM.pool]: id(poolId),
		[PARAM.claim]: id(claimId),
		[PARAM.round]: id(roundId),
	});
export const authorPath = (poolId: bigint) =>
	`${PATTERN.author}?${new URLSearchParams({ [PARAM.pool]: id(poolId) })}`;
export const appealLevelAnchor = (level: number) => `level-${level}`;

const FORMER_ROOT = "pools";
const lastSegment = (pattern: string) =>
	pattern.slice(pattern.lastIndexOf("/") + 1);
const PRESENT_SEGMENT = new Map([
	["under-dispute", lastSegment(PATTERN.dispute)],
	["awaiting-relevance", lastSegment(PATTERN.pending)],
	["health", lastSegment(PATTERN.health)],
]);

/** Moves a path that starts with the former word for newspapers to its present address; any other stays as it is. */
export function presentPath(pathname: string): string {
	const [root, ...rest] = segments(pathname);
	if (root !== FORMER_ROOT) return pathname;
	return [
		NEWSPAPERS,
		...rest.map((segment) => PRESENT_SEGMENT.get(segment) ?? segment),
	].join("/");
}

/** Parses a decimal identifier from a URL segment; null for anything else. */
export function parseId(segment: string | undefined): bigint | null {
	return segment !== undefined && /^\d+$/.test(segment)
		? BigInt(segment)
		: null;
}

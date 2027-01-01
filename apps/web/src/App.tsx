import { FEED_VIEWS, type FeedView } from "@truth-post/sdk";
import type { ReactNode } from "react";
import {
	Link,
	type RouteDefinition,
	RouterProvider,
	useMatchedRoute,
} from "./router/Router.tsx";
import {
	FEED_PAGE,
	FRONT_PAGE,
	PAGE_TITLE,
	PARAM,
	PATTERN,
	parseId,
	type ReadingPage,
	SITE_NAME,
} from "./routes.ts";
import { RUNTIME_CONFIG_HINT, RUNTIME_CONFIG_PATH } from "./runtimeConfig.ts";
import { ActionProvider, withActionRoutes } from "./shell/actionMount.tsx";
import { Layout } from "./shell/Layout.tsx";
import { NewspaperProvider } from "./shell/Newspaper.tsx";
import { type ConfigState, ShellProvider } from "./shell/ShellContext.tsx";
import { Notice, ToastProvider, Woodcut } from "./ui/index.ts";
import { ClaimPage } from "./views/claim/ClaimPage.tsx";
import { DirectoryPage } from "./views/DirectoryPage.tsx";
import { FeedPage } from "./views/FeedPage.tsx";
import { PoolHealthPage, StatusPage } from "./views/HealthPages.tsx";
import {
	FactoryMasthead,
	FoundersAdvice,
	NewspaperMasthead,
} from "./views/Mastheads.tsx";
import { PoliciesPage } from "./views/PoliciesPage.tsx";
import { RoundPage } from "./views/RoundPage.tsx";

function readingRoute(
	id: ReadingPage,
	Component: RouteDefinition["Component"],
): RouteDefinition {
	return { id, pattern: PATTERN[id], title: PAGE_TITLE[id], Component };
}

function feedRoute(view: FeedView): RouteDefinition {
	return readingRoute(FEED_PAGE[view], (props) => (
		<FeedPage view={view} {...props} />
	));
}

const READING_ROUTES: readonly RouteDefinition[] = [
	readingRoute("directory", DirectoryPage),
	...FEED_VIEWS.filter((view) => view !== FRONT_PAGE).map(feedRoute),
	readingRoute("claim", ClaimPage),
	readingRoute("round", RoundPage),
	readingRoute("policies", PoliciesPage),
	readingRoute("health", PoolHealthPage),
	readingRoute("status", StatusPage),
];
const FRONT_PAGE_ROUTE = feedRoute(FRONT_PAGE);

const ROUTES = withActionRoutes(READING_ROUTES, FRONT_PAGE_ROUTE);
const NAV_ROUTES = ROUTES.filter((route) => route.nav);

const NOT_FOUND_TITLE = "Page not found";

function NotFoundPage() {
	return (
		<header className="page-header">
			<Woodcut name="lantern" />
			<h1>{NOT_FOUND_TITLE}</h1>
			<p className="dek">
				There is no page at this address. Claims, challenges and archives are
				listed under their newspaper:{" "}
				<Link to={PATTERN.directory}>see all newspapers</Link>.
			</p>
		</header>
	);
}

function Routed() {
	const matched = useMatchedRoute(ROUTES);
	const title = matched?.route.title ?? NOT_FOUND_TITLE;
	const inQuery = matched?.route.newspaperInQuery
		? matched.query.get(PARAM.pool)
		: null;
	const poolId = parseId(matched?.params[PARAM.pool] ?? inQuery ?? undefined);
	const atHome = matched?.route.pattern === PATTERN.directory;
	return (
		<NewspaperProvider poolId={poolId}>
			<Layout
				title={title}
				nav={NAV_ROUTES}
				atHome={atHome}
				masthead={
					atHome ? (
						<FactoryMasthead />
					) : (
						<NewspaperMasthead openPage={matched?.route.id} />
					)
				}
				advice={<FoundersAdvice />}
			>
				{matched ? (
					<matched.route.Component
						params={matched.params}
						query={matched.query}
					/>
				) : (
					<NotFoundPage />
				)}
			</Layout>
		</NewspaperProvider>
	);
}

function ConfigurationProblem({ state }: { state: ConfigState }) {
	if (state.status === "loading") {
		return (
			<p className="page meta" role="status">
				Loading deployment configuration…
			</p>
		);
	}
	return (
		<main className="page">
			<h1>{SITE_NAME}</h1>
			<Notice tone="negative" title="Deployment configuration unavailable" live>
				<p>
					The application could not load a valid{" "}
					<code>{RUNTIME_CONFIG_PATH}</code>, so it does not know which chain,
					indexers or gateways to read from.
				</p>
				<p>{state.status === "error" ? state.message : null}</p>
				<p>{RUNTIME_CONFIG_HINT}</p>
			</Notice>
		</main>
	);
}

export function App(): ReactNode {
	return (
		<RouterProvider>
			<ToastProvider>
				<ShellProvider
					fallback={(state) => <ConfigurationProblem state={state} />}
				>
					<ActionProvider>
						<Routed />
					</ActionProvider>
				</ShellProvider>
			</ToastProvider>
		</RouterProvider>
	);
}

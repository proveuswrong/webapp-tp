import { type ReactNode, useEffect, useRef } from "react";
import { formatDay } from "../format/time.ts";
import { Link, type RouteDefinition, useRouter } from "../router/Router.tsx";
import { PAGE_TITLE, PATTERN, SITE_NAME } from "../routes.ts";
import { classes } from "../ui/classes.ts";
import { Notice } from "../ui/index.ts";
import { Slot } from "./actionMount.tsx";
import { Safeguards } from "./Safeguards.tsx";
import { useShell } from "./ShellContext.tsx";
import { ThemeSwitch } from "./ThemeSwitch.tsx";

const MAIN_ID = "main";

function SimulationNotices() {
	const { developmentAdapters } = useShell().config;
	if (!developmentAdapters.arbitrator && !developmentAdapters.randomness)
		return null;
	return (
		<Notice tone="caution" title="Simulated adjudication">
			{developmentAdapters.arbitrator ? (
				<p>
					This deployment uses a development mock arbitrator that anyone can
					drive. Every accuracy ruling shown here is simulated and is not
					decentralized adjudication.
				</p>
			) : null}
			{developmentAdapters.randomness ? (
				<p>
					Curator drafts use block-hash randomness, which a block producer can
					bias, so juror selection is not a secure random draw.
				</p>
			) : null}
		</Notice>
	);
}

function DeploymentNotice() {
	const { config } = useShell();
	if (!config.deprecated) return null;
	return (
		<Notice tone="caution" title="Deprecated deployment">
			<p>
				This deployment is deprecated. Its records stay readable, but new
				activity should use its successor.
			</p>
		</Notice>
	);
}

function useRouteAnnouncement(title: string) {
	const { location } = useRouter();
	const mainRef = useRef<HTMLElement>(null);
	const announcedPath = useRef(location.pathname);
	useEffect(() => {
		document.title = `${title} · ${SITE_NAME}`;
	}, [title]);
	useEffect(() => {
		const navigated = announcedPath.current !== location.pathname;
		announcedPath.current = location.pathname;
		if (navigated && !location.hash) mainRef.current?.focus();
	}, [location.pathname, location.hash]);
	return mainRef;
}

export function Layout({
	title,
	nav,
	children,
}: {
	title: string;
	nav: readonly RouteDefinition[];
	children: ReactNode;
}) {
	const { config } = useShell();
	const { location } = useRouter();
	const mainRef = useRouteAnnouncement(title);
	const onFrontPage = location.pathname === PATTERN.directory;
	return (
		<Safeguards>
			{(safeguardNotices) => (
				<>
					<a className="skip-link" href={`#${MAIN_ID}`}>
						Skip to content
					</a>
					<div className="page">
						<header
							className={classes("masthead", onFrontPage && "masthead--front")}
						>
							<Link className="nameplate" to={PATTERN.directory}>
								<span className="emblem" aria-hidden="true" />
								<span className="nameplate__title">{SITE_NAME}</span>
							</Link>
							<p className="masthead__folio">
								{onFrontPage ? <span>{formatDay(new Date())}</span> : null}
								<span>
									Bonded claims, open to challenge. Confidence measures
									exposure, not truth.
								</span>
							</p>
							<div className="bar">
								<nav className="primary-nav" aria-label="Primary">
									<ul>
										<li>
											<Link to={PATTERN.directory} current={onFrontPage}>
												{PAGE_TITLE.directory}
											</Link>
										</li>
										{nav.map((route) => (
											<li key={route.id}>
												<Link
													to={route.pattern}
													current={location.pathname === route.pattern}
												>
													{route.nav?.label}
												</Link>
											</li>
										))}
										<li>
											<Link
												to={PATTERN.status}
												current={location.pathname === PATTERN.status}
											>
												{PAGE_TITLE.status}
											</Link>
										</li>
									</ul>
								</nav>
								<Slot name="header.wallet" props={{}} />
							</div>
						</header>
						<div className="banner-stack">
							<Slot name="page.notices" props={{}} />
							{safeguardNotices}
							<SimulationNotices />
							<DeploymentNotice />
						</div>
						<main id={MAIN_ID} ref={mainRef} tabIndex={-1}>
							{children}
						</main>
					</div>
					<footer className="site-footer">
						<div className="page site-footer__row">
							<span className="emblem" aria-hidden="true" />
							<div className="site-footer__facts">
								<p>
									{config.label ?? "Unnamed deployment"},{" "}
									{config.profile === "development"
										? "development profile"
										: "reference profile"}
									, chain {config.chainId}
								</p>
								<p>
									Deployment{" "}
									<code className="hash hash--full">{config.deploymentId}</code>
								</p>
								<p>
									The reference profile's pool parameters are illustrative, not
									validated economics.
								</p>
							</div>
							<ThemeSwitch />
						</div>
					</footer>
				</>
			)}
		</Safeguards>
	);
}

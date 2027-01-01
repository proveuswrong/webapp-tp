import type { Pool } from "@truth-post/sdk";
import { CREATE_A_POOL, DEPRECATED } from "../copy/labels.ts";
import { Link } from "../router/Router.tsx";
import { PAGE_TITLE, PATTERN, poolPath } from "../routes.ts";
import { DataSources } from "../shell/DataSources.tsx";
import { useShell } from "../shell/ShellContext.tsx";
import { useRead } from "../shell/useRead.ts";
import { StatusBadge } from "../ui/index.ts";
import { Loading, ReadFailure } from "./ReadFailure.tsx";

function PoolCard({ pool }: { pool: Pool }) {
	const headingId = `pool-${pool.poolId}`;
	const deprecated = pool.status === "Deprecated";
	return (
		<li className="pool">
			<article aria-labelledby={headingId}>
				<p className="kicker">
					<span>Pool {pool.poolId.toString()}</span>
					{deprecated ? (
						<StatusBadge tone="caution" label={DEPRECATED} />
					) : null}
				</p>
				<h2 id={headingId} className="pool__name">
					<Link to={poolPath(pool.poolId)}>{pool.name}</Link>
				</h2>
				<p>{pool.topicDescription}</p>
				{deprecated && pool.successorPoolId !== null ? (
					<p className="meta">
						Succeeded by{" "}
						<Link to={poolPath(pool.successorPoolId)}>
							pool {pool.successorPoolId.toString()}
						</Link>
						.
					</p>
				) : null}
			</article>
		</li>
	);
}

export function DirectoryPage() {
	const { config } = useShell();
	const pools = useRead(
		(source) => source.getPools(config.deploymentId),
		[config.deploymentId],
	);
	return (
		<>
			<header className="page-header">
				<h1>{PAGE_TITLE.directory}</h1>
				<p className="dek">
					Each pool is a publication with its own topic, claim template,
					evidence policy and relevance policy.
				</p>
				<p>
					<Link to={PATTERN.createPool}>{CREATE_A_POOL}</Link>
				</p>
			</header>
			{pools.state === "loading" ? <Loading what="pools" /> : null}
			{pools.state === "error" ? (
				<ReadFailure error={pools.error} what="The pool directory" />
			) : null}
			{pools.state === "ok" ? (
				<div aria-busy={pools.refreshing}>
					<DataSources answer={pools} />
					{pools.data.length === 0 ? (
						<p className="empty">No pool exists in this deployment yet.</p>
					) : (
						<ul className="pools">
							{[...pools.data]
								.sort((a, b) => Number(a.poolId - b.poolId))
								.map((pool) => (
									<PoolCard key={pool.poolId.toString()} pool={pool} />
								))}
						</ul>
					)}
				</div>
			) : null}
			<div className="town" aria-hidden="true" />
		</>
	);
}

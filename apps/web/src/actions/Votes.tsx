import type { CuratorAssignment, Pool } from "@truth-post/sdk";
import { useContext, useEffect, useState } from "react";
import { isAddressEqual } from "viem";
import { MISSED_REVEAL_COST } from "../copy/round.ts";
import { calendarFile } from "../format/calendar.ts";
import { calendarSeconds, chainTime } from "../format/time.ts";
import { roundPath, SITE_NAME } from "../routes.ts";
import { INDEXER_ONLY, Link, useShell } from "../shell/index.ts";
import { Notice, ProtocolClockContext, Time } from "../ui/index.ts";
import { useWallet } from "../wallet/Wallet.tsx";
import { useActions } from "./Transaction.tsx";
import { voteStep } from "./windows.ts";

type Window = Pick<
	CuratorAssignment,
	"roundId" | "claimId" | "commitClosesAt" | "revealClosesAt"
>;

function RevealReminder({
	poolId,
	window: { roundId, claimId, commitClosesAt, revealClosesAt },
}: {
	poolId: bigint;
	window: Window;
}) {
	const { config } = useShell();
	const clock = useContext(ProtocolClockContext);
	if (!clock) return null;
	const start = chainTime(calendarSeconds(commitClosesAt, clock));
	const end = chainTime(calendarSeconds(revealClosesAt, clock));
	if (!start || !end) return null;
	return (
		<a
			download={`reveal-vote-round-${roundId}.ics`}
			href={calendarFile({
				id: `${config.deploymentId}/round/${roundId}`,
				title: `${SITE_NAME}: reveal your vote in round ${roundId}`,
				url: new URL(roundPath(poolId, claimId, roundId), location.origin),
				writtenIso: new Date().toISOString(),
				startIso: start.iso,
				endIso: end.iso,
			})}
		>
			Add a calendar reminder to reveal it
		</a>
	);
}

type Seat = { pool: Pool; assignment: CuratorAssignment };
const REREAD_MS = 120_000;

function useSeats() {
	const { config, read } = useShell();
	const { account } = useWallet();
	const { deploymentId } = config;
	const [answer, setAnswer] = useState<{
		account: string;
		seats: readonly Seat[];
		upToDate: boolean;
	}>();
	useEffect(() => {
		if (!account) return;
		let latest = 0;
		const update = () => {
			const turn = ++latest;
			read(async (source) => {
				const pools = await source.getPools(deploymentId);
				const views = await Promise.all(
					pools.map(({ poolId }) =>
						source.getCurator(poolId, account, deploymentId),
					),
				);
				return pools.flatMap((pool) =>
					views
						.filter(
							(view) =>
								view.poolId === pool.poolId &&
								isAddressEqual(view.curator, account),
						)
						.flatMap((view) => view.activeAssignments)
						.map((assignment) => ({ pool, assignment })),
				);
			}, INDEXER_ONLY).then(
				({ data, provenance }) => {
					if (turn === latest)
						setAnswer({ account, seats: data, upToDate: !provenance.stale });
				},
				() => {
					if (turn === latest)
						setAnswer({ account, seats: [], upToDate: false });
				},
			);
		};
		update();
		const id = window.setInterval(update, REREAD_MS);
		return () => {
			latest = 0;
			window.clearInterval(id);
		};
	}, [account, deploymentId, read]);
	return answer?.account === account ? answer : undefined;
}

type DueVote = Seat & {
	step: Exclude<ReturnType<typeof voteStep>, "none">;
};

function Vote({ pool, assignment, step }: DueVote) {
	const { roundId, claimId, commitClosesAt, revealClosesAt } = assignment;
	return (
		<li>
			<Link to={roundPath(pool.poolId, claimId, roundId)}>
				Round {String(roundId)} on claim {String(claimId)}
			</Link>{" "}
			in {pool.name}:{" "}
			{step === "commit" ? (
				<>
					commit your vote before <Time seconds={commitClosesAt} />, then reveal
					it before <Time seconds={revealClosesAt} />.
				</>
			) : step === "reveal" ? (
				<>
					reveal your sealed vote now, before <Time seconds={revealClosesAt} />.
				</>
			) : (
				<>
					your vote is sealed. Reveal it from <Time seconds={commitClosesAt} />{" "}
					until just before <Time seconds={revealClosesAt} />.{" "}
					<RevealReminder poolId={pool.poolId} window={assignment} />
				</>
			)}
		</li>
	);
}

function DueVotes({ due }: { due: readonly DueVote[] }) {
	const urgent = due.some(({ step }) => step !== "wait");
	return (
		<Notice
			tone={urgent ? "caution" : "info"}
			title={
				urgent ? "You have a seat on a jury: a vote is due" : "Your sealed vote"
			}
			live
		>
			<ul>
				{due.map((vote) => (
					<Vote key={String(vote.assignment.roundId)} {...vote} />
				))}
			</ul>
			<p>{MISSED_REVEAL_COST}</p>
		</Notice>
	);
}

/** Tells a connected curator on every page which votes wait for them. */
export function VotesDue() {
	const { now } = useActions();
	const answer = useSeats();
	if (!answer) return null;
	const due =
		now === undefined
			? []
			: answer.seats.flatMap((seat): DueVote[] => {
					const step = voteStep(seat.assignment, now);
					return step === "none" ? [] : [{ ...seat, step }];
				});
	return (
		<>
			{!answer.upToDate && (
				<Notice tone="neutral" title="Your jury seats could not be checked">
					<p>
						No up-to-date answer came from the indexers. Votes due may be
						missing here, and any shown may be done already. Look again soon if
						you have staked.
					</p>
				</Notice>
			)}
			{due.length > 0 && <DueVotes due={due} />}
		</>
	);
}

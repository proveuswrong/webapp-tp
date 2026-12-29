import {
	formatInteger,
	readSafeguards,
	type SafeguardsStatus,
} from "@truth-post/sdk";
import { type ReactNode, useEffect, useState } from "react";
import { maxUint256 } from "viem";
import { chainSource } from "../data/sources.ts";
import { formatDuration } from "../format/time.ts";
import {
	CalendarTime,
	EthAmount,
	Notice,
	ProtocolClockContext,
} from "../ui/index.ts";
import { useShell } from "./ShellContext.tsx";

const REREAD_MS = 60_000;

function useSafeguards(): SafeguardsStatus | null {
	const { config, refreshed } = useShell();
	const [status, setStatus] = useState<SafeguardsStatus | null>(null);
	useEffect(() => {
		const { rpcUrl } = config;
		if (!rpcUrl) return;
		let current = true;
		const source = chainSource(config, rpcUrl);
		const update = () =>
			refreshed(() => readSafeguards(source)).then(
				(next) => {
					if (current) setStatus(next);
				},
				() => {
					if (current) setStatus(null);
				},
			);
		void update();
		const id = window.setInterval(update, REREAD_MS);
		return () => {
			current = false;
			window.clearInterval(id);
		};
	}, [config, refreshed]);
	return status;
}

function EarlyControl({
	caps,
	powerEndsAt,
}: {
	caps: NonNullable<SafeguardsStatus["caps"]>;
	powerEndsAt: bigint;
}) {
	return (
		<Notice tone="caution" title="Early version under the operator’s control">
			<p>
				Until <CalendarTime seconds={powerEndsAt} /> at the latest, the operator
				can change the contracts’ rules, pause new deposits and stop everything
				for days at a time. A mistake, a dishonest operator or a stolen key
				could cost all money held here, so put in only what you can afford to
				lose.
			</p>
			{caps.etherWei < maxUint256 && (
				<p>
					To limit that risk, new deposits are accepted only while the contracts
					hold at most <EthAmount wei={caps.etherWei} /> in total.
				</p>
			)}
			{caps.stake < maxUint256 && (
				<p>
					Curators can stake at most {formatInteger(caps.stake)} utility-token
					base units in total.
				</p>
			)}
			{caps.bondWei < maxUint256 && (
				<p>
					An author can lock at most <EthAmount wei={caps.bondWei} /> per claim.
				</p>
			)}
		</Notice>
	);
}

function SafeguardNotices({ status }: { status: SafeguardsStatus }) {
	return (
		<>
			{status.stopped && (
				<Notice tone="negative" title="Everything is stopped" live>
					<p>
						The operator has stopped every contract. Nothing can be posted,
						challenged, voted on or paid out until the stop ends, which happens
						by itself within days unless the operator renews it. Deadlines here
						wait as well, but a court’s own stages continue.
					</p>
				</Notice>
			)}
			{status.paused && !status.stopped && (
				<Notice tone="caution" title="New deposits are paused" live>
					<p>
						New claims, larger bonds, stakes, sponsorship and new rounds are
						refused for now. Challenges, running juries, withdrawals and payouts
						continue.
					</p>
				</Notice>
			)}
			{status.behindSeconds > 0n && (
				<Notice tone="neutral" title="Dates after an emergency stop">
					<p>
						Stops have moved deadlines back by{" "}
						{formatDuration(status.behindSeconds)}. Deadlines ahead include
						that. Past dates can read up to that much too early.
					</p>
				</Notice>
			)}
			{status.caps && (
				<EarlyControl caps={status.caps} powerEndsAt={status.powerEndsAt} />
			)}
		</>
	);
}

/** Puts dates below it on the calendar and hands `children` the notices to show. */
export function Safeguards({
	children,
}: {
	children: (notices: ReactNode) => ReactNode;
}) {
	const status = useSafeguards();
	return (
		<ProtocolClockContext.Provider value={status}>
			{children(status && <SafeguardNotices status={status} />)}
		</ProtocolClockContext.Provider>
	);
}

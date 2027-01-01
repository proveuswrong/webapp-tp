import {
	prepareCommit,
	prepareReveal,
	REPORT_GRID,
	type RelevanceRound,
} from "@truth-post/sdk";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Address, formatUnits, type Hex, isAddressEqual } from "viem";
import {
	COMMIT_VOTE,
	EXPORT_BACKUP,
	RESTORE_BACKUP,
	REVEAL_VOTE,
} from "../copy/labels.ts";
import { NO_MESSAGES_SENT } from "../copy/round.ts";
import { PATTERN, poolSubPath } from "../routes.ts";
import { Link, useShell } from "../shell/index.ts";
import { Button, Hash, Notice, Time } from "../ui/index.ts";
import { report, reportDigits } from "./amounts.ts";
import { ballotRef, verifyOpening } from "./ballot.ts";
import { Input } from "./Fields.tsx";
import { fieldNames, problem, value } from "./input.ts";
import {
	createOpening,
	exportNonce,
	exportOpening,
	importOpening,
	type Opening,
	type OpeningRef,
	readOpening,
	type SealRef,
	saveOpening,
} from "./openings.ts";
import { Action } from "./Transaction.tsx";

const formNames = fieldNames("score", "backup", "passphrase");

type Context = { round: RelevanceRound; account: Address };
const scoreText = (vote: Opening) =>
	formatUnits(BigInt(vote.score), reportDigits);

function Warning({ round }: { round: RelevanceRound }) {
	return (
		<Notice tone="caution" title="Keep your vote and its secret private">
			Losing them means you cannot reveal: you forfeit the remaining lock for
			this round to the pool and lose the fee. Sharing them before reveals begin
			exposes you to a leak report, additional confiscation and fee diversion.
			Reveal from <Time seconds={round.commitClosesAt} /> until just before{" "}
			<Time seconds={round.revealClosesAt} />.
		</Notice>
	);
}

export function Voting({
	round,
	account,
	phase,
}: Context & { phase: "commit" | "reveal" }) {
	const { roundId } = round;
	const pending = useRef<Opening | undefined>(undefined);
	const commitment = round.commitments.find((entry) =>
		isAddressEqual(entry.curator, account),
	)?.commitmentHash;
	if (
		round.revealedScores.some((entry) => isAddressEqual(entry.curator, account))
	)
		return <p>Vote revealed. It is your only vote in this round.</p>;
	if (commitment)
		return (
			<Recovery
				key={commitment}
				round={round}
				account={account}
				commitment={commitment}
				canReveal={phase === "reveal"}
			/>
		);
	if (phase === "reveal")
		return (
			<p>
				This account has not committed a vote, so there is nothing to reveal.
				Refresh if your transaction was just confirmed.
			</p>
		);
	return (
		<div className="stack">
			<Warning round={round} />
			<Action
				label={COMMIT_VOTE}
				primary
				build={({ deployment, data }) => {
					const input = value(data, formNames.score);
					const score = report(input);
					const vote =
						pending.current?.score === score
							? pending.current
							: createOpening(input);
					pending.current = vote;
					const ref = ballotRef({ deployment, roundId, account }, vote);
					return {
						call: prepareCommit({
							deployment,
							roundId,
							commitment: ref.commitment,
						}),
						beforeSigning: () => saveOpening(ref, vote),
						review: (
							<>
								<p>
									Round #{String(roundId)} · Commit a vote of {scoreText(vote)}{" "}
									for every seat you hold. It stays sealed: only its hash goes
									on chain. You cannot change it.
								</p>
								<Hash value={ref.commitment} full />
								<p>
									This browser stores the vote and its secret, encrypted, before
									signing. Export a backup after confirmation. Clearing site
									data or using private browsing can destroy it.
								</p>
								<Warning round={round} />
							</>
						),
						result: (
							<>
								<p>
									Committed. Return to this browser to reveal before{" "}
									<Time seconds={round.revealClosesAt} />. A backup is optional.
									You need one only if this browser's data is cleared or you
									reveal from another browser or device; without it you would
									then lose the locked stake.
								</p>
								<p>
									{NO_MESSAGES_SENT} Once an indexer has read your vote, a
									notice at the top of every page shows when to reveal it and
									can add that to your calendar.
								</p>
								<Backup openingRef={ref} vote={vote} />
							</>
						),
					};
				}}
			>
				<Input
					label="Relevance score"
					name={formNames.score}
					autoComplete="off"
					inputMode="decimal"
					hint={
						<>
							0 through {formatUnits(BigInt(REPORT_GRID), reportDigits)}, in
							steps of {formatUnits(1n, reportDigits)}. The{" "}
							<Link to={poolSubPath(PATTERN.policies, round.poolId)}>
								pool's policies
							</Link>{" "}
							say what each range means.
						</>
					}
				/>
			</Action>
		</div>
	);
}

function Recovery({
	round,
	account,
	commitment,
	canReveal,
}: Context & { commitment: Hex; canReveal: boolean }) {
	const { config } = useShell();
	const { roundId } = round;
	const [vote, setVote] = useState<Opening>();
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(true);
	const [restoring, setRestoring] = useState(false);
	const ref = useMemo(
		() => ({
			deploymentId: config.deploymentId,
			roundId,
			account,
			commitment,
		}),
		[config.deploymentId, roundId, account, commitment],
	);
	useEffect(() => {
		let active = true;
		readOpening(ref)
			.then((stored) => {
				if (!active || !stored) return;
				verifyOpening(
					{ deployment: config, roundId, account },
					commitment,
					stored,
				);
				setVote(stored);
			})
			.catch((cause) => {
				if (active) setError(problem(cause));
			})
			.finally(() => {
				if (active) setLoading(false);
			});
		return () => {
			active = false;
		};
	}, [config, roundId, account, commitment, ref]);
	async function restore(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = event.currentTarget;
		const fields = new FormData(form);
		setError("");
		setRestoring(true);
		try {
			const file = fields.get(formNames.backup);
			if (!(file instanceof File) || !file.size)
				throw new Error("Choose an encrypted backup of your vote.");
			const recovered = await importOpening(
				ref,
				await file.text(),
				String(fields.get(formNames.passphrase)),
			);
			verifyOpening(
				{ deployment: config, roundId, account },
				commitment,
				recovered,
			);
			await saveOpening(ref, recovered);
			form.reset();
			setVote(recovered);
		} catch (cause) {
			setError(problem(cause));
		} finally {
			setRestoring(false);
		}
	}
	if (loading)
		return <p role="status">Looking for your vote on this device…</p>;
	return (
		<div className="stack">
			<Warning round={round} />
			{error && <p role="alert">{error}</p>}
			{vote ? (
				<>
					<p>
						The vote saved on this device matches your commitment for round #
						{String(roundId)}.
					</p>
					{canReveal && (
						<Action
							label={REVEAL_VOTE}
							primary
							build={({ deployment }) => {
								verifyOpening(
									{ deployment, roundId, account },
									commitment,
									vote,
								);
								return {
									call: prepareReveal({
										deployment,
										roundId,
										reportThousandths: vote.score,
										salt: vote.salt,
									}),
									review: (
										<p>
											Publish your vote of {scoreText(vote)} and its secret
											permanently for round #{String(roundId)}. Missing the
											deadline instead forfeits your remaining lock.
										</p>
									),
									result:
										"Vote revealed. What you earn and what you get back are settled after the round ends. Its page shows each step.",
								};
							}}
						/>
					)}
					<Backup openingRef={ref} vote={vote} />
				</>
			) : (
				<form onSubmit={restore}>
					<p>
						This device does not hold your vote. Restore your encrypted backup
						for this account and round.
					</p>
					<Input label="Encrypted backup" name={formNames.backup} type="file" />
					<Input
						label="Backup passphrase"
						name={formNames.passphrase}
						type="password"
						autoComplete="off"
					/>
					<Button type="submit" disabled={restoring}>
						{RESTORE_BACKUP}
					</Button>
				</form>
			)}
		</div>
	);
}

export function Backup(
	props:
		| {
				openingRef: OpeningRef;
				vote: Opening;
		  }
		| { sealRef: SealRef },
) {
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);
	async function download(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSaving(true);
		setError("");
		const form = event.currentTarget;
		const passphrase = String(new FormData(form).get(formNames.passphrase));
		try {
			const data =
				"sealRef" in props
					? await exportNonce(props.sealRef, passphrase)
					: await exportOpening(props.openingRef, props.vote, passphrase);
			const href = URL.createObjectURL(
				new Blob([data], { type: "application/json" }),
			);
			const anchor = document.createElement("a");
			anchor.href = href;
			anchor.download =
				"sealRef" in props
					? `leak-report-${props.sealRef.roundId}-${props.sealRef.seal}.json`
					: `vote-${props.openingRef.roundId}-${props.openingRef.account}.json`;
			anchor.click();
			window.setTimeout(() => URL.revokeObjectURL(href));
			form.reset();
		} catch (cause) {
			setError(problem(cause));
		} finally {
			setSaving(false);
		}
	}
	return (
		<form onSubmit={download}>
			<Input
				label="Backup passphrase"
				name={formNames.passphrase}
				type="password"
				autoComplete="new-password"
				hint="Use a unique passphrase. Store it separately from the downloaded file. There is no recovery service."
			/>
			{error && <p role="alert">{error}</p>}
			<Button type="submit" disabled={saving}>
				{EXPORT_BACKUP}
			</Button>
		</form>
	);
}

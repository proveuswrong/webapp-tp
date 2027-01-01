import { prepareOpenSealedLeak } from "@truth-post/sdk";
import { useEffect, useState } from "react";
import { isAddressEqual } from "viem";
import {
	PROVE_LEAK_REPORT,
	REGISTER_LEAK_REPORT,
	REPORT_A_LEAKED_VOTE,
	REPORT_SECRET,
	SAVED_SEAL,
} from "../copy/labels.ts";
import { type SlotProps, useShell } from "../shell/index.ts";
import { Field, Hash, Notice, Time, TokenAmount } from "../ui/index.ts";
import { report } from "./amounts.ts";
import { verifyOpening } from "./ballot.ts";
import { Input } from "./Fields.tsx";
import {
	address,
	fieldNames,
	hashBytes,
	isHashInput,
	problem,
	value,
} from "./input.ts";
import {
	localSeals,
	prepareSealedReport,
	readNonce,
	recoverNonce,
	type SealRef,
} from "./openings.ts";
import { Action } from "./Transaction.tsx";
import { Backup } from "./Voting.tsx";

const formNames = fieldNames(
	"accused",
	"score",
	"salt",
	"nonce",
	"reporter",
	"seal",
	"passphrase",
	"backup",
);

function bytes32(input: string) {
	if (!isHashInput(input))
		throw new Error(
			`Enter exactly ${hashBytes} bytes as hexadecimal, starting with 0x.`,
		);
	return input;
}

function SealRecovery({ roundId }: { roundId: bigint }) {
	const {
		config: { deploymentId },
	} = useShell();
	const [seals, setSeals] = useState<SealRef[]>([]);
	const [error, setError] = useState("");
	useEffect(() => {
		let active = true;
		localSeals({ deploymentId, roundId }).then(
			(rows) => {
				if (active) setSeals(rows);
			},
			(cause) => {
				if (active) setError(problem(cause));
			},
		);
		return () => {
			active = false;
		};
	}, [deploymentId, roundId]);
	return (
		<>
			{error && <p role="alert">{error}</p>}
			<Field
				label={SAVED_SEAL}
				hint="Match the seal in your confirmed registration. Unsubmitted reviews may also appear."
			>
				{(control) => (
					<select {...control} name={formNames.seal}>
						<option value="">Choose a saved seal or recover one below</option>
						{seals.map(({ seal, accused }) => (
							<option key={seal} value={seal}>
								{seal} · {accused}
							</option>
						))}
					</select>
				)}
			</Field>
			<details>
				<summary>Recover from a backup or enter the report secret</summary>
				<Input
					label="Encrypted backup of the report"
					name={formNames.backup}
					type="file"
					required={false}
				/>
				<Input
					label="Passphrase of that backup"
					name={formNames.passphrase}
					type="password"
					autoComplete="off"
					required={false}
				/>
				<Input
					label={REPORT_SECRET}
					name={formNames.nonce}
					type="password"
					autoComplete="off"
					required={false}
					hint="Advanced recovery only. Use the report's original secret, not a new one."
				/>
			</details>
		</>
	);
}

async function proof(
	data: FormData,
	input: Parameters<typeof recoverNonce>[0],
) {
	const selected = value(data, formNames.seal);
	const manual = value(data, formNames.nonce);
	const file = data.get(formNames.backup);
	const backup = file instanceof File && file.size ? await file.text() : "";
	const { sealNonce, ref } = await recoverNonce(input, {
		selected,
		manual,
		backup,
		passphrase: String(data.get(formNames.passphrase)),
	});
	return { call: prepareOpenSealedLeak({ ...input, sealNonce }), ref };
}

export function LeakReport({
	round,
	detail,
	registrationOpen,
}: SlotProps["round.actions"] & { registrationOpen: boolean }) {
	const [selection, setSelection] = useState<string>(REGISTER_LEAK_REPORT);
	const mode = registrationOpen ? selection : PROVE_LEAK_REPORT;
	const { roundId } = round;
	return (
		<details>
			<summary>{REPORT_A_LEAKED_VOTE}</summary>
			<Notice tone="caution" title="New leak reports close when reveals begin">
				{REGISTER_LEAK_REPORT} before <Time seconds={round.commitClosesAt} />{" "}
				and before anyone else proves a leak by the same curator. Prove it
				before <Time seconds={round.proofClosesAt} />. The earliest registration
				that is proved wins.
			</Notice>
			{registrationOpen && (
				<Field label="Reporting method">
					{(control) => (
						<select
							{...control}
							value={mode}
							onChange={(e) => setSelection(e.currentTarget.value)}
						>
							{[REGISTER_LEAK_REPORT, PROVE_LEAK_REPORT].map((name) => (
								<option key={name}>{name}</option>
							))}
						</select>
					)}
				</Field>
			)}
			<Action
				key={mode}
				label={mode}
				build={async ({ account, deployment, data }) => {
					const accused = address(value(data, formNames.accused));
					const commitment = round.commitments.find((item) =>
						isAddressEqual(item.curator, accused),
					)?.commitmentHash;
					if (!commitment)
						throw new Error(
							"The indexer shows no commitment by that curator in this round. If they have just committed, refresh the page and try again.",
						);
					const salt = bytes32(value(data, formNames.salt));
					const reportThousandths = report(value(data, formNames.score));
					verifyOpening({ account: accused, deployment, roundId }, commitment, {
						salt,
						score: reportThousandths,
					});
					const input = {
						deployment,
						roundId,
						accused,
						salt,
						reportThousandths,
					};
					const reporter =
						mode === PROVE_LEAK_REPORT
							? address(value(data, formNames.reporter))
							: account;
					const { call, ref } =
						mode === REGISTER_LEAK_REPORT
							? await prepareSealedReport({ ...input, reporter })
							: await proof(data, { ...input, reporter });
					const policy = detail.pool.relevanceParams;
					const weight = round.draftedCurators.find((item) =>
						isAddressEqual(item.curator, accused),
					)?.weight;
					const cap =
						weight !== undefined
							? weight * BigInt(policy.leakSlashMultiplier)
							: undefined;
					return {
						call,
						...(mode === REGISTER_LEAK_REPORT && ref
							? {
									beforeSigning: async () => {
										await readNonce(ref);
									},
								}
							: {}),
						review: (
							<>
								<p>
									Round #{String(roundId)} · {mode} against{" "}
									<code>{accused}</code>.
								</p>
								<p>
									Reporter: <Hash value={reporter} full />
								</p>
								{ref && (
									<p>
										Seal: <Hash value={ref.seal} full />
									</p>
								)}
								<p>
									{mode === REGISTER_LEAK_REPORT
										? "Only the seal goes onchain now. This device saved the report secret, encrypted. It did not save the leaked vote or its secret. Keep those separately and enter them again to prove the report. Losing any of the three prevents proof."
										: "This makes the leaked vote and its secret public. The first accepted proof confiscates tokens immediately, from the unlocked deposit first and then this round’s lock."}
								</p>
								<p>
									The earliest qualifying reporter receives{" "}
									{cap !== undefined ? (
										<>
											up to <TokenAmount amount={cap} />
										</>
									) : (
										"the confiscated tokens"
									)}{" "}
									plus any curator pay that curator earned. No reward is
									guaranteed.
								</p>
							</>
						),
						result:
							mode === REGISTER_LEAK_REPORT && ref ? (
								<>
									<p>
										Leak report registered with the seal{" "}
										<Hash value={ref.seal} full />. Back up the report secret
										now. Enter the leaked vote and its secret again before{" "}
										<Time seconds={round.proofClosesAt} />.
									</p>
									<Backup sealRef={ref} />
								</>
							) : (
								"The leak is proved. Who is paid depends on the order of registration."
							),
					};
				}}
			>
				<Input label="Accused curator" name={formNames.accused} />
				<Input
					label="Leaked vote"
					name={formNames.score}
					autoComplete="off"
					inputMode="decimal"
				/>
				<Input
					label="Secret of the leaked vote"
					name={formNames.salt}
					type="password"
					autoComplete="off"
				/>
				{mode === PROVE_LEAK_REPORT && <SealRecovery roundId={roundId} />}
				{mode === PROVE_LEAK_REPORT && (
					<Input
						label="Original reporter"
						name={formNames.reporter}
						hint="The reporter bound into the registered seal, not necessarily the caller."
					/>
				)}
			</Action>
		</details>
	);
}

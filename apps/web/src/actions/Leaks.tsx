import { prepareOpenSealedLeak } from "@truth-post/sdk";
import { useEffect, useState } from "react";
import { isAddressEqual } from "viem";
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

const prove = "Open a sealed report";
const register = "Register a sealed report";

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
				label="Seal saved on this device"
				hint="Match the seal in your confirmed registration. Unsubmitted reviews may also appear."
			>
				{(control) => (
					<select {...control} name={formNames.seal}>
						<option value="">Choose a local seal or use recovery below</option>
						{seals.map(({ seal, accused }) => (
							<option key={seal} value={seal}>
								{seal} · {accused}
							</option>
						))}
					</select>
				)}
			</Field>
			<details>
				<summary>Recover from backup or enter a nonce manually</summary>
				<Input
					label="Encrypted seal backup"
					name={formNames.backup}
					type="file"
					required={false}
				/>
				<Input
					label="Passphrase for the seal backup"
					name={formNames.passphrase}
					type="password"
					autoComplete="off"
					required={false}
				/>
				<Input
					label="Secret seal nonce"
					name={formNames.nonce}
					type="password"
					autoComplete="off"
					required={false}
					hint="Advanced recovery only. Use the original nonce, not a new one."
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
	const [selection, setSelection] = useState(register);
	const mode = registrationOpen ? selection : prove;
	const { roundId } = round;
	return (
		<details>
			<summary>Report a leak</summary>
			<Notice tone="caution" title="New leak reports close when reveals begin">
				Register a sealed report before <Time seconds={round.commitClosesAt} />{" "}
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
							{[register, prove].map((name) => (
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
						mode === prove ? address(value(data, formNames.reporter)) : account;
					const { call, ref } =
						mode === register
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
						...(mode === register && ref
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
									{mode === register
										? "Only the seal goes on chain now. This device saved your random nonce encrypted. It did not save the leaked score or salt. Keep them separately and enter them again to prove the report. Losing any of these secrets prevents proof."
										: "This makes the score and salt public. The first accepted proof confiscates tokens immediately, from the unlocked deposit first and then this round’s lock."}
								</p>
								<p>
									The earliest qualifying reporter receives{" "}
									{cap !== undefined ? (
										<>
											up to <TokenAmount amount={cap} />
										</>
									) : (
										"the confiscated utility tokens"
									)}{" "}
									plus any earned service fee for that curator. No reward is
									guaranteed.
								</p>
							</>
						),
						result:
							mode === register && ref ? (
								<>
									<p>
										Seal registered: <Hash value={ref.seal} full />. Back up the
										nonce now. Supply the leaked score and salt again before{" "}
										<Time seconds={round.proofClosesAt} />.
									</p>
									<Backup sealRef={ref} />
								</>
							) : (
								"Leak proof recorded. The final recipient depends on registration order."
							),
					};
				}}
			>
				<Input label="Accused curator" name={formNames.accused} />
				<Input
					label="Leaked score"
					name={formNames.score}
					autoComplete="off"
					inputMode="decimal"
				/>
				<Input
					label="Leaked salt"
					name={formNames.salt}
					type="password"
					autoComplete="off"
				/>
				{mode === prove && <SealRecovery roundId={roundId} />}
				{mode === prove && (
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

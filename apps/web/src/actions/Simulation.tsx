import {
	type Dispute,
	mockRulings as outcomes,
	prepareAdvancePhase,
	prepareAppeal,
	prepareExecuteRuling,
	prepareGiveRuling,
} from "@truth-post/sdk";
import type { ReactNode } from "react";
import { COURT_CASE, UPDATE_CASE_STATUS } from "../copy/labels.ts";
import { Field, Notice } from "../ui/index.ts";
import { integer } from "./amounts.ts";
import { Input } from "./Fields.tsx";
import { fieldNames, value } from "./input.ts";
import { Action, useActions } from "./Transaction.tsx";

const formNames = fieldNames("ruling", "window");

export function Simulation({
	dispute,
	reviewPrice,
}: {
	dispute: Dispute;
	reviewPrice: () => ReactNode;
}) {
	const { externalDisputeId, appealDeadline } = dispute;
	const { calendarNow } = useActions();
	const phase =
		dispute.phase === "Appeal" &&
		appealDeadline !== null &&
		calendarNow !== undefined &&
		calendarNow >= appealDeadline
			? "Executable"
			: dispute.phase;
	const review = (
		<p>
			Local simulation only. Anyone can change this test case. This is not
			decentralized adjudication.
		</p>
	);
	const next = phase === "Evidence" ? "Commit" : "Reveal";
	return (
		<Notice tone="caution" title="Development simulation · mock court">
			<div className="stack">
				{review}
				<p>
					{COURT_CASE} #{String(externalDisputeId)} · {phase}. Use{" "}
					{UPDATE_CASE_STATUS} to copy phase changes into the challenge record.
				</p>
				{(phase === "Evidence" || phase === "Commit") && (
					<Action
						label="Advance phase"
						build={({ deployment }) => ({
							call: prepareAdvancePhase({ deployment, externalDisputeId }),
							review: (
								<>
									{review}
									<p>
										Close {phase} and open {next}. Earlier submissions stop
										being accepted.
									</p>
								</>
							),
							result: `Simulation advanced to ${next}.`,
						})}
					/>
				)}
				{phase === "Reveal" && (
					<Action
						label="Give ruling"
						build={({ deployment, data }) => {
							const ruling = outcomes.find(
								(outcome) => outcome === value(data, formNames.ruling),
							);
							if (!ruling) throw new Error("Select a ruling.");
							const appealWindowSeconds = integer(
								value(data, formNames.window),
							);
							const opensAppeal = appealWindowSeconds > 0n;
							return {
								call: prepareGiveRuling({
									deployment,
									externalDisputeId,
									ruling,
									appealWindowSeconds,
								}),
								review: (
									<>
										{review}
										<p>
											Record {ruling}.{" "}
											{opensAppeal
												? `Open appeals for ${appealWindowSeconds} seconds.`
												: "Skip appeals permanently."}{" "}
											Execution is separate.
										</p>
									</>
								),
								result: opensAppeal
									? "Appeals open until the mock deadline."
									: "The simulated ruling is ready to execute.",
							};
						}}
					>
						<Field label="Ruling">
							{(control) => (
								<select
									{...control}
									name={formNames.ruling}
									defaultValue="ChallengeFailed"
								>
									{outcomes.map((option) => (
										<option key={option}>{option}</option>
									))}
								</select>
							)}
						</Field>
						<Input
							label="Appeal window (seconds)"
							name={formNames.window}
							hint="Zero skips appeals. Otherwise the window closes at its onchain deadline."
							inputMode="numeric"
							defaultValue="0"
						/>
					</Action>
				)}
				{phase === "Appeal" && (
					<Action
						label="Simulate appeal"
						build={({ deployment }) => ({
							call: prepareAppeal({ deployment, externalDisputeId }),
							review: (
								<>
									{review}
									<p>
										Replace the pending ruling with another simulated evidence
										round. No mock fee is charged.
									</p>
								</>
							),
							result: "A new evidence round is open.",
						})}
					/>
				)}
				{phase === "Executable" && (
					<Action
						label="Execute ruling"
						build={({ deployment }) => ({
							call: prepareExecuteRuling({ deployment, externalDisputeId }),
							review: (
								<>
									{review}
									<p>Apply the mock ruling.</p>
									{reviewPrice()}
								</>
							),
							result:
								"Mock ruling delivered. Check the challenge for the recorded outcome.",
						})}
					/>
				)}
			</div>
		</Notice>
	);
}

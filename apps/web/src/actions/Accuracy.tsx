import {
	type Claim,
	prepareApplyBondAdjustment,
	prepareCompleteWithdrawal,
	prepareInitiateAmendment,
	prepareInitiateBondAdjustment,
	prepareInitiateWithdrawal,
	prepareWithdrawCredit,
} from "@truth-post/sdk";
import { isAddressEqual } from "viem";
import {
	ADJUST_BOND,
	APPLY_BOND_ADJUSTMENT,
	BONDS_AND_CHALLENGE_REFUNDS,
	COLLECT_BONDS_AND_CHALLENGE_REFUNDS,
	COMPLETE_WITHDRAWAL,
	REQUEST_WITHDRAWAL,
	REVISE_CLAIM,
} from "../copy/labels.ts";
import { WITHDRAWAL_PAUSE_RULE } from "../copy/status.ts";
import type { SlotProps } from "../shell/index.ts";
import { EthAmount, Hash, Notice, Section, Time } from "../ui/index.ts";
import { useWallet } from "../wallet/Wallet.tsx";
import { BondRisk, Publication, RevisionRisk } from "./Author.tsx";
import {
	bondChange,
	ether,
	minimumBondHint,
	requireMinimumBond,
} from "./amounts.ts";
import { EvidenceAction, FileChallenge } from "./Challenges.tsx";
import { Input } from "./Fields.tsx";
import { address, fieldNames, value } from "./input.ts";
import { Action, useActions, useContract } from "./Transaction.tsx";
import { claimActions } from "./windows.ts";

const formNames = fieldNames("receiver", "newBond");

export function AccuracyCredit() {
	const { account } = useWallet();
	const state = useContract<bigint>(account, async (reads) =>
		account ? reads.creditOf(account) : 0n,
	);
	if (!account) return null;
	if (state?.error)
		return (
			<p role="alert">
				Could not read your bonds and challenge refunds. {state.error}
			</p>
		);
	if (!state?.data) return null;
	const amount = state.data;
	return (
		<Section title={BONDS_AND_CHALLENGE_REFUNDS} level={3}>
			<p>
				<EthAmount wei={amount} /> available across claims. Curator pay, token
				rewards and appeal money are collected separately.
			</p>
			<Action
				label={COLLECT_BONDS_AND_CHALLENGE_REFUNDS}
				build={async ({ deployment, data, reads }) => {
					const receiver = address(value(data, formNames.receiver));
					const total = await reads.creditOf(account);
					return {
						call: prepareWithdrawCredit({ deployment, receiver }),
						review: (
							<p>
								Transfer the entire current balance, now{" "}
								<EthAmount wei={total} />, to <Hash value={receiver} full />.
								Check this address. Anything added before inclusion will be sent
								too.
							</p>
						),
						result: "The full amount was collected.",
					};
				}}
			>
				<Input
					label="Address to send the bonds and challenge refunds to"
					identifier
					key={account}
					name={formNames.receiver}
					defaultValue={account}
				/>
			</Action>
		</Section>
	);
}

const adjustmentTerms =
	"A challenge, revision or withdrawal during the grace period cancels the change and returns any increase to the author's bonds and challenge refunds. After the grace period these actions apply it first.";
const withdrawalTerms = `${WITHDRAWAL_PAUSE_RULE} After cooldown, anyone can complete withdrawal.`;

function PendingAdjustment({ claim }: { claim: Claim }) {
	if (
		claim.bondAdjustmentEffectiveAt === null ||
		claim.pendingBondAdjustmentWei === null
	)
		return null;
	return (
		<Notice tone="caution" title="Bond adjustment pending">
			The bond changes to <EthAmount wei={claim.pendingBondAdjustmentWei} /> on
			application from <Time seconds={claim.bondAdjustmentEffectiveAt} />.{" "}
			{adjustmentTerms}
		</Notice>
	);
}

export function ClaimActions({ detail }: SlotProps["claim.actions"]) {
	const { claim, pool } = detail;
	const { claimId, authorBondWei } = claim;
	const { account } = useWallet();
	const { now } = useActions();
	const options = claimActions(claim, account, now ?? 0n);
	const owner = account && isAddressEqual(account, claim.author);
	const args = { claimId };
	return (
		<div className="stack">
			{!account && (
				<p>
					Connect a wallet to act. Only the author can revise the claim, change
					the bond or request withdrawal.
				</p>
			)}
			<PendingAdjustment claim={claim} />
			{options.includes("finalize") && (
				<Publication pool={pool} claim={claim} />
			)}
			{options.includes("adjust") && (
				<Section title="Adjust author's bond" level={3}>
					<p>
						Current bond: <EthAmount wei={authorBondWei} />. It stays at risk
						during the {String(pool.protocolGracePeriodSeconds)} second grace
						period.
					</p>
					<Action
						claim={claim}
						label={ADJUST_BOND}
						build={({ deployment, data }) => {
							const newBondWei = requireMinimumBond(
								ether(value(data, formNames.newBond)),
								pool.minAuthorBondWei,
							);
							const { send, releaseLater } = bondChange(
								authorBondWei,
								newBondWei,
							);
							return {
								call: prepareInitiateBondAdjustment({
									deployment,
									claimId,
									newBondWei,
									value: send,
								}),
								review: (
									<>
										<p>
											Claim #{String(claimId)}:{" "}
											<EthAmount wei={authorBondWei} /> to{" "}
											<EthAmount wei={newBondWei} />. Lock{" "}
											<EthAmount wei={send} /> now.{" "}
											<EthAmount wei={releaseLater} /> joins your bonds and
											challenge refunds only when the change takes effect.
										</p>
										<p>
											Anyone can apply the change after{" "}
											{String(pool.protocolGracePeriodSeconds)} seconds.{" "}
											{adjustmentTerms}
										</p>
										<BondRisk amount={newBondWei} />
									</>
								),
								result:
									"Adjustment requested. Confidence continues at the old rate until application.",
							};
						}}
					>
						<Input
							label="New bond (ETH)"
							name={formNames.newBond}
							inputMode="decimal"
							hint={minimumBondHint(pool.minAuthorBondWei)}
						/>
					</Action>
				</Section>
			)}
			{options.includes("apply") && (
				<Action
					claim={claim}
					label={APPLY_BOND_ADJUSTMENT}
					build={({ deployment }) => ({
						call: prepareApplyBondAdjustment({ deployment, ...args }),
						review: (
							<>
								<PendingAdjustment claim={claim} />
								<p>
									Change the confidence accrual rate now. Any decrease joins the
									author’s bonds and challenge refunds, not the caller’s.
								</p>
							</>
						),
						result: "The new bond is active.",
					})}
				/>
			)}
			{options.includes("amend") && (
				<Action
					claim={claim}
					label={REVISE_CLAIM}
					build={({ deployment }) => ({
						call: prepareInitiateAmendment({ deployment, ...args }),
						review: (
							<>
								<p>
									Claim #{String(claimId)} opens for revision. Confidence pauses
									and the claim leaves the front page. A revision cannot be
									cancelled once started.
								</p>
								<RevisionRisk />
								<BondRisk amount={authorBondWei} />
								<PendingAdjustment claim={claim} />
							</>
						),
						result:
							"The claim is open for revision. Publish a complete replacement to resume confidence.",
					})}
				/>
			)}
			{options.includes("withdraw") && (
				<Action
					claim={claim}
					label={REQUEST_WITHDRAWAL}
					build={({ deployment }) => ({
						call: prepareInitiateWithdrawal({ deployment, ...args }),
						review: (
							<>
								<p>
									Claim #{String(claimId)} enters a{" "}
									{String(pool.withdrawalCooldownSeconds)} second cooldown.
									Confidence pauses. {withdrawalTerms}
								</p>
								<BondRisk amount={authorBondWei} />
								<PendingAdjustment claim={claim} />
							</>
						),
						result:
							"Cooldown started. Check the claim for the earliest completion time.",
					})}
				/>
			)}
			{claim.withdrawalAvailableAt !== null && (
				<p>
					Withdrawal available from{" "}
					<Time seconds={claim.withdrawalAvailableAt} />. {withdrawalTerms}
				</p>
			)}
			{options.includes("complete") && (
				<Action
					claim={claim}
					label={COMPLETE_WITHDRAWAL}
					build={({ deployment }) => ({
						call: prepareCompleteWithdrawal({ deployment, ...args }),
						review: (
							<p>
								Withdraw claim #{String(claimId)} for good. The author's bond of{" "}
								<EthAmount wei={authorBondWei} /> joins the author's bonds and
								challenge refunds. The public history remains.
							</p>
						),
						result:
							"The claim is withdrawn. The author can now collect the bond.",
					})}
				/>
			)}
			{owner &&
				options.includes("challenge") &&
				claim.operationalState !== "Challenged" && (
					<details>
						<summary>Evidence from the author</summary>
						<EvidenceAction detail={detail} />
					</details>
				)}
			{options.includes("challenge") && <FileChallenge detail={detail} />}
			<AccuracyCredit />
		</div>
	);
}

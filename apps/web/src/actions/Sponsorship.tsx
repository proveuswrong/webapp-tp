import {
	type Pool,
	prepareGiveSponsorNotice,
	prepareTopUp,
	prepareWithdrawSponsorship,
	sponsorshipWithdrawn,
} from "@truth-post/sdk";
import { type Address, formatEther } from "viem";
import {
	ANNOUNCE_WITHDRAWAL,
	CANCEL_ANNOUNCEMENT,
	TOP_UP_BUDGET,
	WITHDRAW_SPONSORSHIP,
	YOUR_SPONSORSHIP,
} from "../copy/labels.ts";
import { formatDuration } from "../format/time.ts";
import { EthAmount, RoundCost, Section, Time } from "../ui/index.ts";
import { useWallet } from "../wallet/Wallet.tsx";
import { ether } from "./amounts.ts";
import { Input } from "./Fields.tsx";
import { positive, value } from "./input.ts";
import { Action, useActions, useContract } from "./Transaction.tsx";
import { sponsorStep } from "./windows.ts";

const amountField = "amount";
const withdrawNothing = 0n;

export function Sponsorship({ pool }: { pool: Pool }) {
	const { account } = useWallet();
	return (
		<>
			<TopUp pool={pool} />
			{account && <Holding key={account} pool={pool} account={account} />}
		</>
	);
}

const partBehindRunningRounds = (
	amount: bigint,
	reservedWei: bigint,
	whole: bigint,
) => (whole === 0n ? 0n : (amount * reservedWei) / whole);

function TopUp({ pool }: { pool: Pool }) {
	return (
		<Action
			label={TOP_UP_BUDGET}
			build={async ({ deployment, data, reads }) => {
				const amount = positive(ether(value(data, amountField)));
				const [noticeSeconds, fund] = await Promise.all([
					reads.sponsorNoticeSeconds(),
					reads.sponsorFund(pool.poolId),
				]);
				const setAsideWei = partBehindRunningRounds(
					amount,
					fund.reservedWei,
					fund.freeWei + fund.reservedWei + amount,
				);
				return {
					call: prepareTopUp({
						deployment,
						poolId: pool.poolId,
						value: amount,
					}),
					review: (
						<>
							<p>
								Add <EthAmount wei={amount} /> to the budget of {pool.name}. Its
								rounds spend the newspaper’s own income first and then the money
								of all sponsors, each in the same proportion. You can take back
								what they have not spent or reserved,{" "}
								{formatDuration(noticeSeconds)} after announcing it. There is no
								yield or ownership right.
							</p>
							{setAsideWei > 0n && (
								<p>
									About <EthAmount wei={setAsideWei} /> of your payment is set
									aside at once for rounds that are already running. You get
									back your part of what they do not spend.
								</p>
							)}
						</>
					),
					result:
						"The budget is topped up. Scheduling still requires a due claim and sufficient funds.",
				};
			}}
		>
			<Input
				label="Budget top-up (ETH)"
				name={amountField}
				inputMode="decimal"
				hint={
					<>
						Anyone can add to the newspaper’s budget. A full ordinary round
						needs <RoundCost reserveWei={pool.roundReserveWei} />.
					</>
				}
			/>
		</Action>
	);
}

function Holding({ pool, account }: { pool: Pool; account: Address }) {
	const { poolId } = pool;
	const { now } = useActions();
	const held = useContract(
		`sponsorship:${poolId}:${account}`,
		async (reads) => ({
			...(await reads.sponsorship(poolId, account)),
			noticeSeconds: await reads.sponsorNoticeSeconds(),
			fund: await reads.sponsorFund(poolId),
		}),
	);
	if (held?.error)
		return <p role="alert">Cannot read your sponsorship. {held.error}</p>;
	if (!held?.data?.shares || now === undefined) return null;
	const { withdrawableWei, withdrawableFrom, withdrawableUntil } = held.data;
	const step = sponsorStep(held.data, now);
	const { fund, shares } = held.data;
	const setAsideWei = partBehindRunningRounds(
		shares,
		fund.reservedWei,
		fund.shares,
	);
	return (
		<Section title={YOUR_SPONSORSHIP} level={3}>
			<p>
				Rounds have left <EthAmount wei={withdrawableWei} /> of your money
				unspent and unreserved. It keeps paying for rounds until you withdraw
				it, so this can shrink.
				{setAsideWei > 0n && (
					<>
						{" "}
						Another <EthAmount wei={setAsideWei} /> is set aside for running
						rounds. What they do not spend comes back to you.
					</>
				)}
			</p>
			{step === "announce" ? (
				withdrawableWei > 0n && (
					<Announce
						pool={pool}
						account={account}
						noticeSeconds={held.data.noticeSeconds}
						withdrawableWei={withdrawableWei}
					/>
				)
			) : (
				<>
					<p>
						You announced a withdrawal. It is possible from{" "}
						<Time seconds={withdrawableFrom} /> until just before{" "}
						<Time seconds={withdrawableUntil} />. After that you have to
						announce it again.
					</p>
					<div className="cluster">
						{step === "withdraw" && (
							<Action
								label={WITHDRAW_SPONSORSHIP}
								primary
								build={({ deployment }) => ({
									call: prepareWithdrawSponsorship({
										deployment,
										poolId,
										receiver: account,
									}),
									review: (
										<p>
											Send the announced part of your sponsorship of {pool.name}{" "}
											to your wallet. What a round has reserved stays behind as
											yours and needs a new announcement.
										</p>
									),
									result: (receipt) => {
										const paid = sponsorshipWithdrawn(deployment, receipt);
										return (
											paid && (
												<p>
													Sent <EthAmount wei={paid.amount} /> to your wallet.
												</p>
											)
										);
									},
								})}
							/>
						)}
						<Action
							label={CANCEL_ANNOUNCEMENT}
							build={({ deployment }) => ({
								call: prepareGiveSponsorNotice({
									deployment,
									poolId,
									shares: withdrawNothing,
								}),
								review: (
									<p>
										Leave your money in the budget of {pool.name}. You can
										announce a withdrawal again while rounds have left some of
										it unspent and unreserved.
									</p>
								),
								result: "The announcement is cancelled.",
							})}
						/>
					</div>
				</>
			)}
		</Section>
	);
}

function Announce({
	pool,
	account,
	noticeSeconds,
	withdrawableWei,
}: {
	pool: Pool;
	account: Address;
	noticeSeconds: bigint;
	withdrawableWei: bigint;
}) {
	return (
		<Action
			label={ANNOUNCE_WITHDRAWAL}
			build={async ({ deployment, data, reads }) => {
				const amount = positive(ether(value(data, amountField)));
				const current = await reads.sponsorship(pool.poolId, account);
				if (amount > current.withdrawableWei)
					throw new Error("This is more than you can take back.");
				return {
					call: prepareGiveSponsorNotice({
						deployment,
						poolId: pool.poolId,
						shares: (current.shares * amount) / current.withdrawableWei,
					}),
					review: (
						<p>
							Announce that you will take back <EthAmount wei={amount} /> from{" "}
							{pool.name}, less what rounds cost it until then. You can withdraw
							in {formatDuration(noticeSeconds)}.
						</p>
					),
					result: "The withdrawal is announced. Come back in time to make it.",
				};
			}}
		>
			<Input
				label="Amount to take back (ETH)"
				name={amountField}
				inputMode="decimal"
				defaultValue={formatEther(withdrawableWei)}
			/>
		</Action>
	);
}

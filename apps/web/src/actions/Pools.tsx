import {
	createdPoolId,
	REFERENCE_NEWS_POOL_DEFAULTS as defaults,
	type Pool,
	prepareCreatePool,
	prepareDeprecatePool,
	prepareSetSuccessor,
	prepareTopUp,
	WAD,
} from "@truth-post/sdk";
import { isAddressEqual } from "viem";
import {
	COURT,
	COURT_ADDRESS,
	COURT_DATA,
	COURT_IDENTIFIER,
	START_A_NEWSPAPER,
	START_NEWSPAPER,
	TOP_UP_BUDGET,
} from "../copy/labels.ts";
import { PATTERN, poolPath } from "../routes.ts";
import { Link, type SlotProps, useRead, useShell } from "../shell/index.ts";
import {
	DefinitionList,
	EthAmount,
	Hash,
	Notice,
	Section,
	Woodcut,
} from "../ui/index.ts";
import { useWallet } from "../wallet/Wallet.tsx";
import { ether, integer } from "./amounts.ts";
import { Input, Text } from "./Fields.tsx";
import { hashBytes, positive, value } from "./input.ts";
import {
	challenge,
	keys,
	policyDrafts,
	poolFields,
	publication,
	relevance,
	reputation,
	stagePool,
} from "./poolDraft.ts";
import { Action } from "./Transaction.tsx";

const successorField = "successor";
const budgetField = "amount";
const removeHint = 0n;
function group<K extends keyof Omit<typeof defaults, "illustrativeOnly">>(
	title: string,
	labels: Record<K, string>,
) {
	return {
		title,
		fields: keys(labels).map((key) => ({ key, label: labels[key] })),
	};
}
const groups = [
	group("Publication and challenges", { ...publication, ...challenge }),
	group("Juries and appeals", relevance),
	group("Author reputation", reputation),
];

export function CreatePoolPage() {
	const { config } = useShell();
	const newsPoolId = BigInt(config.newsPoolId);
	const seed = useRead(
		(source) => source.getPool(newsPoolId, config.deploymentId),
		[newsPoolId, config.deploymentId],
	);
	if (seed.state === "loading")
		return <p role="status">Reading deployment settings…</p>;
	const dispute =
		seed.state === "ok" ? seed.data?.pool.challengeParams : undefined;
	return (
		<div className="desk">
			<header className="page-header">
				<Woodcut name="press" />
				<h1>{START_A_NEWSPAPER}</h1>
				<p className="dek">
					Anyone can start a newspaper. Its documents, rules and parameters
					cannot change after registration, and it has no editor: nobody can
					remove a claim, not even you. As its founder you can later stop
					recommending it or suggest a successor.
				</p>
			</header>
			<Action
				label={START_NEWSPAPER}
				primary
				build={async ({ deployment, data }) => {
					const staged = await stagePool(data);
					const { config: pool, warnings } = staged;
					return {
						call: prepareCreatePool({ deployment, config: pool }),
						documents: staged.documents,
						review: (
							<>
								<strong>
									{pool.name} · {pool.slug}
								</strong>
								<p>{pool.topicDescription}</p>
								<p>
									These rules are permanent. No funds are deposited now. A full
									ordinary round needs <EthAmount wei={staged.floor} /> in the
									budget.
								</p>
								{warnings.length > 0 && (
									<Notice tone="caution" title="Onchain rules take precedence">
										{warnings.map((f) => f.message).join(" · ")}
									</Notice>
								)}
								<p>
									{COURT_ADDRESS}:{" "}
									<Hash full value={pool.challenge.arbitrator} />
								</p>
								{deployment.developmentAdapters.arbitrator &&
									isAddressEqual(
										pool.challenge.arbitrator,
										deployment.addresses.arbitrator,
									) && (
										<Notice tone="caution" title="Simulation">
											The deployed court is a mock, not decentralized
											adjudication.
										</Notice>
									)}
								<details>
									<summary>Immutable parameters</summary>
									<DefinitionList
										compact
										items={groups.flatMap(({ fields }) =>
											fields.map(({ key, label }) => ({
												term: label,
												detail: value(data, key),
											})),
										)}
									/>
								</details>
							</>
						),
						result: (receipt) => {
							const id = createdPoolId(deployment, receipt);
							return (
								<p>
									{pool.name} is registered.{" "}
									{id === undefined ? (
										<Link to={PATTERN.directory}>
											Find it among the newspapers
										</Link>
									) : (
										<Link to={poolPath(id)}>View newspaper #{String(id)}</Link>
									)}{" "}
									to top up its budget with a separate transaction.
								</p>
							);
						},
					};
				}}
			>
				<Section title="Identity">
					<Input
						label="Newspaper name"
						hint="Nobody checks names, and two newspapers can share one. Do not pose as an existing publication."
						name={poolFields.name}
					/>
					<Input
						label="Short name"
						name={poolFields.slug}
						hint="Lowercase letters, digits and single hyphens, for example city-news."
					/>
					<Text label="Topic description" name={poolFields.topicDescription} />
				</Section>
				<Section title="Public rules">
					<p>
						Edit these structured documents before publishing. The template
						describes what a claim contains. The policies guide accuracy
						challenges and relevance assessments.
					</p>
					{keys(policyDrafts).map((key) => {
						const { label, document } = policyDrafts[key];
						return (
							<details key={key}>
								<summary>{label}</summary>
								<Text
									name={key}
									label={label}
									rows={14}
									hint="Edit as JSON. Keep schema and version fields."
									initial={JSON.stringify(document, null, 2)}
								/>
							</details>
						);
					})}
				</Section>
				<Section title="Economic parameters">
					<Notice tone="caution" title="Illustrative reference defaults">
						These are not validated values. Use whole numbers. One basis point
						is 0.01%. Scaled values use {WAD.toString()} units per one.
					</Notice>
					{groups.map(({ title, fields }) => (
						<details key={title}>
							<summary>{title}</summary>
							{fields.map(({ key, label }) => (
								<Input
									key={key}
									name={key}
									label={label}
									inputMode="numeric"
									defaultValue={String(defaults[key])}
								/>
							))}
						</details>
					))}
				</Section>
				<Section title={COURT}>
					{config.developmentAdapters.arbitrator && (
						<Notice tone="caution" title="Development simulation">
							The deployed mock court is not decentralized adjudication. Anyone
							can simulate rulings.
						</Notice>
					)}
					<Input
						label={COURT_ADDRESS}
						identifier
						name={poolFields.arbitrator}
						defaultValue={dispute?.arbitrator ?? config.addresses.arbitrator}
					/>
					<Input
						label={COURT_IDENTIFIER}
						identifier
						name={poolFields.ddrProviderId}
						hint={`${hashBytes} bytes encoded as hexadecimal, starting with 0x.`}
						defaultValue={dispute?.ddrProviderId}
					/>
					<Input
						label={COURT_DATA}
						identifier
						name={poolFields.arbitratorExtraData}
						defaultValue={dispute?.arbitratorExtraData ?? "0x"}
					/>
				</Section>
				<p>
					After registration, you can top up the newspaper’s budget from its
					page. Ordinary rounds need a sufficient budget. A contested appeal can
					use its own pot to cover a shortfall.
				</p>
			</Action>
		</div>
	);
}

function FounderActions({ pool }: { pool: Pool }) {
	const { poolId } = pool;
	return (
		<Section title="Discovery settings" level={3}>
			<div className="stack">
				{pool.status === "Active" && (
					<Action
						label="Stop recommending this newspaper"
						build={({ deployment }) => ({
							call: prepareDeprecatePool({ deployment, poolId }),
							review: (
								<p>
									Stop recommending {pool.name} for good. Its activity, rules
									and funds remain untouched.
								</p>
							),
							result: "The newspaper is marked as no longer recommended.",
						})}
					/>
				)}
				<Action
					label="Set successor"
					build={({ deployment, data }) => {
						const successorPoolId = integer(value(data, successorField));
						return {
							call: prepareSetSuccessor({
								deployment,
								poolId,
								successorPoolId,
							}),
							review: (
								<p>
									{successorPoolId === removeHint
										? "Remove the discovery hint."
										: `Suggest newspaper #${successorPoolId} to readers of ${pool.name}.`}{" "}
									No claims, stakes or funds move.
								</p>
							),
							result: "The successor hint was updated.",
						};
					}}
				>
					<Input
						label="Number of the successor"
						name={successorField}
						hint={`Enter ${removeHint} to remove the hint.`}
						inputMode="numeric"
						defaultValue={pool.successorPoolId?.toString()}
					/>
				</Action>
			</div>
		</Section>
	);
}
export function PoolActions({ pool }: SlotProps["pool.actions"]) {
	const { account } = useWallet();
	return (
		<div className="stack">
			<Action
				label={TOP_UP_BUDGET}
				build={({ deployment, data }) => {
					const amount = positive(ether(value(data, budgetField)));
					return {
						call: prepareTopUp({
							deployment,
							poolId: pool.poolId,
							value: amount,
						}),
						review: (
							<p>
								Give <EthAmount wei={amount} /> to {pool.name} for curator pay.
								There is no refund, yield or ownership right.
							</p>
						),
						result:
							"The budget is topped up. Scheduling still requires a due claim and sufficient funds.",
					};
				}}
			>
				<Input
					label="Budget top-up (ETH)"
					name={budgetField}
					inputMode="decimal"
					hint={
						<>
							Anyone can add to the newspaper’s budget. A full ordinary round
							needs <EthAmount wei={pool.roundRewardFloorWei} />.
						</>
					}
				/>
			</Action>
			{account && isAddressEqual(account, pool.createdBy) ? (
				<FounderActions pool={pool} />
			) : (
				<p>
					Only the founder can stop recommending this newspaper or suggest a
					successor.
				</p>
			)}
		</div>
	);
}

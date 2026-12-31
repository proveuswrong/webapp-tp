import type {
	Account,
	Address,
	Chain,
	Hex,
	PublicClient,
	Transport,
	WalletClient,
} from "viem";

export type PreparedCall = Readonly<{
	chainId: number;
	address: Address;
	data: Hex;
	value: bigint;
}>;

/**
 * Gas that a change of stake can need beyond its estimate. The ledger keeps one checkpoint per Ethereum block in up to
 * 26 places: the first change in a block creates them, for about 530,000 gas more than a later one that overwrites them.
 */
export const NEW_BLOCK_GAS_RESERVE = 1_000_000n;

export async function submitPreparedCall({
	publicClient,
	walletClient,
	call,
}: {
	publicClient: PublicClient;
	walletClient: WalletClient<Transport, Chain, Account>;
	call: PreparedCall;
}) {
	const { address, chainId, data, value } = call;
	const { account, chain } = walletClient;
	if (
		chain.id !== chainId ||
		(await publicClient.getChainId()) !== chainId ||
		(await walletClient.getChainId()) !== chainId
	)
		throw new Error(
			"The signing or reading network differs from the reviewed deployment.",
		);
	const code = await publicClient.getCode({ address });
	if (!code || code === "0x")
		throw new Error("No contract is deployed at the reviewed destination.");
	const request = { account, to: address, data, value };
	await publicClient.call(request);
	const blockTag = "pending";
	const [estimate, block] = await Promise.all([
		publicClient.estimateGas({ ...request, blockTag }),
		publicClient.getBlock({ blockTag }),
	]);
	const padded = estimate + NEW_BLOCK_GAS_RESERVE;
	const gas = padded < block.gasLimit ? padded : block.gasLimit;
	const hash = await walletClient.sendTransaction({
		...request,
		gas,
		chain,
	});
	return {
		hash,
		async waitForReceipt() {
			let replaced = false;
			const receipt = await publicClient.waitForTransactionReceipt({
				hash,
				onReplaced: ({ reason }) => {
					if (reason !== "repriced") replaced = true;
				},
			});
			if (replaced)
				throw new Error("The reviewed transaction was replaced or cancelled.");
			return receipt;
		},
	};
}

import { type Infer, s } from "@truth-post/content";
import {
	type Address,
	BaseError,
	type Chain,
	createWalletClient,
	custom,
	getAddress,
	http,
	type Transport,
	UserRejectedRequestError,
	type WalletClient,
} from "viem";
import { foundry } from "viem/chains";
import { parsedAs, storageSlot } from "../shell/browserStorage.ts";

function developmentEndpoint(chain: Chain) {
	const endpoint = chain.rpcUrls.default.http[0];
	if (chain.id !== foundry.id || !endpoint || !URL.canParse(endpoint))
		return undefined;
	const { protocol, hostname } = new URL(endpoint);
	return ["http:", "https:"].includes(protocol) &&
		["localhost", "127.0.0.1", "[::1]"].includes(hostname)
		? endpoint
		: undefined;
}

export const isDevelopment = (chain: Chain) => !!developmentEndpoint(chain);

const SESSION_KINDS = ["injected", "synthetic"] as const;
type SessionKind = (typeof SESSION_KINDS)[number];

function session(
	kind: SessionKind,
	chain: Chain,
	transport: Transport,
	account: Address,
) {
	return { kind, client: createWalletClient({ chain, transport, account }) };
}
export type Session = ReturnType<typeof session>;

const networkNeeded = ({ name, id }: Chain) =>
	`Wrong network. Switch to ${name} (chain ${id}) and reconnect.`;

type NetworkClient = Pick<Session["client"], "chain" | "getChainId">;
const onExpectedNetwork = async (client: NetworkClient) =>
	(await client.getChainId()) === client.chain.id;

async function verifyNetwork(client: NetworkClient) {
	if (!(await onExpectedNetwork(client)))
		throw new Error(networkNeeded(client.chain));
}

function activeAccount(accounts: Address[]) {
	const [address] = accounts;
	if (!address) throw new Error("Your wallet did not share an account.");
	return address;
}

export async function verifySession({ client, kind }: Session) {
	await verifyNetwork(client);
	const accounts = await client.getAddresses();
	const selected = client.account.address;
	if (
		kind === "synthetic"
			? !accounts.includes(selected)
			: activeAccount(accounts) !== selected
	)
		throw new Error("The wallet account changed. Reconnect and review again.");
}

type Provider = { request(request: { method: string }): Promise<unknown> };
const injectedTransport = (provider: Provider) =>
	custom(provider, { retryCount: 0 });

async function selectNetwork(client: WalletClient<Transport, Chain>) {
	if (await onExpectedNetwork(client)) return;
	try {
		await client.switchChain(client.chain);
	} catch (cause) {
		if (
			cause instanceof BaseError &&
			cause.walk((inner) => inner instanceof UserRejectedRequestError)
		)
			throw new Error(networkNeeded(client.chain));
		await client.addChain({ chain: client.chain });
		await client.switchChain(client.chain);
	}
	await verifyNetwork(client);
}

export async function connectInjected(chain: Chain, provider: Provider) {
	const transport = injectedTransport(provider);
	const client = createWalletClient({ chain, transport });
	const address = activeAccount(await client.requestAddresses());
	await selectNetwork(client);
	return session("injected", chain, transport, address);
}

const RememberedSchema = s.object({
	kind: s.oneOf(SESSION_KINDS),
	account: s.string(),
});
type Remembered = Infer<typeof RememberedSchema>;

/** Takes up an earlier session without a wallet prompt. Rejects if its account or network is not in use any more. */
export async function reconnect(
	chain: Chain,
	provider: Provider | undefined,
	remembered: Remembered,
) {
	const { kind } = remembered;
	const account = getAddress(remembered.account);
	const restored =
		kind === "synthetic"
			? (await syntheticAccounts(chain)).find(
					({ client }) => client.account.address === account,
				)
			: provider && session(kind, chain, injectedTransport(provider), account);
	if (!restored) throw new Error("The earlier account is not available.");
	await verifySession(restored);
	return restored;
}

const lastSession = (deploymentId: string) =>
	storageSlot("localStorage", `wallet.${deploymentId}`);

export const rememberedSession = (deploymentId: string) =>
	parsedAs(RememberedSchema, lastSession(deploymentId).read());

export function rememberSession(
	deploymentId: string,
	current: Session | undefined,
) {
	const remembered: Remembered | undefined = current && {
		kind: current.kind,
		account: current.client.account.address,
	};
	lastSession(deploymentId).write(
		remembered ? JSON.stringify(remembered) : null,
	);
}

export async function syntheticAccounts(chain: Chain) {
	const endpoint = developmentEndpoint(chain);
	if (!endpoint)
		throw new Error("Synthetic accounts require a local development network.");
	const transport = http(endpoint, {
		retryCount: 0,
		fetchOptions: { redirect: "error" },
	});
	const client = createWalletClient({ chain, transport });
	await verifyNetwork(client);
	const addresses = await client.getAddresses();
	return addresses.map((address) =>
		session("synthetic", chain, transport, address),
	);
}

import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { type Address, numberToHex } from "viem";
import { foundry, mainnet } from "viem/chains";
import {
	connectInjected,
	isDevelopment,
	reconnect,
	syntheticAccounts,
	verifySession,
} from "./connect.ts";

const alice: Address = "0x0000000000000000000000000000000000000001";
const bob: Address = "0x0000000000000000000000000000000000000002";

const network = (url: string) => ({
	...foundry,
	rpcUrls: { default: { http: [url] } },
});

test("test funds require a loopback node and a local chain configuration", async () => {
	assert.equal(isDevelopment(network("http://localhost:8545")), true);
	const remote = network("https://localhost.example.org");
	const wrongId = { ...foundry, id: mainnet.id };
	assert.equal(isDevelopment(remote), false);
	assert.equal(isDevelopment(wrongId), false);
	await assert.rejects(syntheticAccounts(remote), /local/);
	await assert.rejects(syntheticAccounts(wrongId), /local/);
});

test("a local node must confirm the chain before exposing its unlocked accounts", async () => {
	let chainId: number = mainnet.id;
	const server = createServer(async (req, res) => {
		let body = "";
		for await (const chunk of req) body += chunk;
		const { id, method } = JSON.parse(body);
		const result =
			method === "eth_chainId" ? numberToHex(chainId) : [alice, bob];
		res.setHeader("Content-Type", "application/json");
		res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		assert.ok(address && typeof address === "object");
		const chain = network(`http://127.0.0.1:${address.port}`);
		await assert.rejects(syntheticAccounts(chain), /network/);
		chainId = foundry.id;
		const sessions = await syntheticAccounts(chain);
		const second = sessions.at(1);
		assert.ok(second);
		assert.equal(second.client.account.address, bob);
		await verifySession(second);
	} finally {
		server.close();
	}
});

test("switching the injected signer or network invalidates a reviewed transaction", async () => {
	let accounts = [alice, bob];
	let chainId: number = foundry.id;
	const provider = {
		async request({ method }: { method: string }) {
			return method === "eth_chainId" ? numberToHex(chainId) : accounts;
		},
	};
	const session = await connectInjected(foundry, provider);
	assert.equal(session.client.account.address, alice);
	await verifySession(session);
	accounts = [bob, alice];
	await assert.rejects(verifySession(session), /account/);
	accounts = [alice];
	chainId = mainnet.id;
	await assert.rejects(verifySession(session), /network/);
	await assert.rejects(connectInjected(foundry, provider), /network/);
});

test("a wallet granting no accounts leaves the reader disconnected", async () => {
	await assert.rejects(
		connectInjected(foundry, { request: async () => [] }),
		/account/,
	);
});

test("an earlier connection returns without a wallet prompt, and only for the same account and network", async () => {
	let accounts = [alice];
	let chainId: number = foundry.id;
	const asked: string[] = [];
	const provider = {
		async request({ method }: { method: string }) {
			asked.push(method);
			return method === "eth_chainId" ? numberToHex(chainId) : accounts;
		},
	};
	const earlier = { kind: "injected", account: alice } as const;
	const restored = await reconnect(foundry, provider, earlier);
	assert.equal(restored.client.account.address, alice);
	assert.ok(!asked.includes("eth_requestAccounts"));
	accounts = [bob];
	await assert.rejects(reconnect(foundry, provider, earlier), /account/);
	accounts = [alice];
	chainId = mainnet.id;
	await assert.rejects(reconnect(foundry, provider, earlier), /network/);
	await assert.rejects(reconnect(foundry, undefined, earlier), /available/);
});

test("connecting moves the wallet to the right network, adding it where the wallet lacks it, unless the person declines", async () => {
	const unknownChain = 4902;
	const userRejected = 4001;
	const known = new Set<number>();
	const asked: string[] = [];
	let declines = false;
	let chainId: number = mainnet.id;
	const provider = {
		async request({
			method,
			params,
		}: {
			method: string;
			params?: { chainId: string }[];
		}) {
			asked.push(method);
			if (method === "eth_requestAccounts") return [alice];
			if (method === "eth_chainId") return numberToHex(chainId);
			if (declines)
				throw Object.assign(new Error("Declined"), { code: userRejected });
			const requested = Number(params?.[0]?.chainId);
			if (method === "wallet_addEthereumChain") known.add(requested);
			else if (!known.has(requested))
				throw Object.assign(new Error("Unknown"), { code: unknownChain });
			else chainId = requested;
			return null;
		},
	};
	declines = true;
	await assert.rejects(connectInjected(foundry, provider), /Switch to/);
	assert.ok(asked.includes("wallet_switchEthereumChain"));
	assert.ok(!asked.includes("wallet_addEthereumChain"));
	declines = false;
	const session = await connectInjected(foundry, provider);
	assert.equal(session.client.account.address, alice);
	assert.deepEqual([...known], [foundry.id]);
});

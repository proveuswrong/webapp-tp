import { type ContentClient, createContentClient } from "@truth-post/content";
import {
	type ChainSource,
	createChainSourceHandle,
	createIndexerClient,
	createIndexerSourceHandle,
	createTruthPostChain,
	type DeploymentConfig,
	type ReadSource,
	type SourceHandle,
} from "@truth-post/sdk";
import { createPublicClient, http } from "viem";

function hostLabel(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return url;
	}
}

function ordinal(index: number): number {
	return index + 1;
}

export function chainSource(
	config: DeploymentConfig,
	rpcUrl: string,
): ChainSource {
	const client = createPublicClient({
		chain: createTruthPostChain(config.chainId, rpcUrl),
		transport: http(rpcUrl),
	});
	return { config, client };
}

/**
 * The read sources in failover order: each configured indexer, then the chain itself when the
 * deployment names an RPC endpoint, which answers only the reads that need no indexer.
 */
export function readHandles(
	config: DeploymentConfig,
): SourceHandle<ReadSource>[] {
	const indexers = (config.indexerUrls ?? []).map((baseUrl, index) =>
		createIndexerSourceHandle(
			baseUrl,
			`Indexer ${ordinal(index)} (${hostLabel(baseUrl)})`,
			createIndexerClient({ baseUrl }),
			config.chainId,
		),
	);
	return config.rpcUrl
		? [...indexers, createChainSourceHandle(chainSource(config, config.rpcUrl))]
		: indexers;
}

export type GatewayInfo = { id: string; label: string; baseUrl: string };

export function gateways(config: DeploymentConfig): GatewayInfo[] {
	return (config.gatewayUrls ?? []).map((baseUrl, index) => ({
		id: `gateway-${ordinal(index)}`,
		label: `Gateway ${ordinal(index)} (${hostLabel(baseUrl)})`,
		baseUrl,
	}));
}

export function contentClient(config: DeploymentConfig): ContentClient {
	return createContentClient({
		gateways: gateways(config).map(({ id, baseUrl }) => ({ id, baseUrl })),
	});
}

import fsp from "node:fs/promises";
import {
	type DeploymentConfig,
	type DevelopmentAccount,
	parseDeploymentConfig,
} from "@truth-post/sdk";
import {
	STACK_CHAIN_ID,
	type StackUrls,
	SYNTHETIC_ACCOUNTS,
} from "../stack-config.ts";
import { writeJsonAtomic } from "./json-file.ts";

export type DeploymentRecord = DeploymentConfig;

export interface RuntimeDeploymentConfig extends DeploymentConfig {
	readonly rpcUrl: string;
	readonly indexerUrls: readonly string[];
	readonly gatewayUrls: readonly string[];
	readonly developmentAccounts: readonly DevelopmentAccount[];
}

export function validateDeploymentRecord(raw: unknown): DeploymentRecord {
	return parseDeploymentConfig(raw);
}

export async function readDeploymentRecord(
	deploymentPath: string,
): Promise<DeploymentRecord> {
	const rawText = await fsp.readFile(deploymentPath, "utf8");
	return validateDeploymentRecord(JSON.parse(rawText) as unknown);
}

export function buildRuntimeConfig(
	deployment: DeploymentRecord,
	urls: StackUrls,
	publicGatewayUrl?: string,
): RuntimeDeploymentConfig {
	const hasSyntheticAccounts = deployment.chainId === STACK_CHAIN_ID;
	const developmentAccounts: readonly DevelopmentAccount[] = (
		hasSyntheticAccounts ? SYNTHETIC_ACCOUNTS : []
	).map(({ index, address, label, role }) => ({
		index,
		address,
		label,
		role,
	}));
	return parseDeploymentConfig({
		...deployment,
		rpcUrl: urls.rpc,
		indexerUrls: [...urls.indexers],
		gatewayUrls: [...urls.gateways],
		...(publicGatewayUrl === undefined ? {} : { publicGatewayUrl }),
		developmentAccounts,
	}) as RuntimeDeploymentConfig;
}

export async function writeRuntimeConfigFromDeployment(options: {
	readonly deploymentPath: string;
	readonly outputPath: string;
	readonly urls: StackUrls;
	readonly publicGatewayUrl?: string | undefined;
}): Promise<RuntimeDeploymentConfig> {
	const deployment = await readDeploymentRecord(options.deploymentPath);
	const runtimeConfig = buildRuntimeConfig(
		deployment,
		options.urls,
		options.publicGatewayUrl,
	);
	await writeJsonAtomic(options.outputPath, runtimeConfig);
	return runtimeConfig;
}

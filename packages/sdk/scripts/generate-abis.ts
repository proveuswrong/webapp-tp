import { execFileSync } from "node:child_process";
import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { type Abi, keccak256 } from "viem";
import type { DeploymentAddressKey } from "../src/types.ts";
import { requireContracts } from "./contracts.ts";

const targets = {
	releaseDirectory: "IReleaseDirectory",
	safeguards: "ISafeguards",
	utilityToken: "TestUtilityToken",
	stakeVault: "StakeVault",
	curatorTax: "CuratorTax",
	developmentFund: "DevelopmentFund",
	randomness: "IRandomnessSource",
	arbitrator: "MockArbitrator",
	poolRegistry: "IPoolRegistry",
	reputationLedger: "IReputationLedger",
	claimRegistry: "IClaimRegistry",
	challengeManager: "IChallengeManager",
	stakeLedger: "ICuratorStakeLedger",
	poolBudgetLedger: "IPoolBudgetLedger",
	ordinaryRoundScheduler: "IOrdinaryRoundScheduler",
	relevanceEngine: "IRelevanceEngine",
	appealChains: "IAppealChains",
} satisfies Record<DeploymentAddressKey, string>;
const contractsDeclaringErrors = [
	"ReleaseDirectory",
	"Safeguards",
	targets.utilityToken,
	targets.stakeVault,
	targets.curatorTax,
	targets.developmentFund,
	"ChainlinkRandomness",
	"BlockhashRandomness",
	"KlerosV2Court",
	targets.arbitrator,
	"PoolRegistry",
	"ReputationLedger",
	"ClaimRegistry",
	"ChallengeManager",
	"CuratorStakeLedger",
	"PoolBudgetLedger",
	"OrdinaryRoundScheduler",
	"RelevanceEngine",
	"AppealChains",
];
type Artifact = {
	abi: Abi;
	metadata: {
		sources: Record<string, { keccak256: string }>;
		settings: { compilationTarget: Record<string, string> };
	};
};
type Layout = { root: URL; src: string; out: string };
function binding({ root, src, out }: Layout, name: string) {
	const matches = globSync(`${out}/*.sol/${name}.json`, { cwd: root })
		.map(
			(path) =>
				JSON.parse(readFileSync(new URL(path, root), "utf8")) as Artifact,
		)
		.filter((artifact) =>
			Object.entries(artifact.metadata.settings.compilationTarget).some(
				([file, contract]) => file.startsWith(src) && contract === name,
			),
		);
	const [artifact, ...duplicates] = matches;
	if (!artifact?.abi.length || duplicates.length)
		throw new Error(
			`Expected one Foundry artifact for ${name}. Run forge build in contracts first.`,
		);
	return artifact;
}

function enumBindings(source: string) {
	const stripped = source.replace(
		/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
		" ",
	);
	const lines: string[] = [];
	for (const match of stripped.matchAll(/\benum\s+(\w+)\s*\{([^}]*)\}/g)) {
		const [, type, body] = match;
		if (!type || !body) throw new Error("Invalid Solidity enumeration.");
		const key = type.charAt(0).toLowerCase() + type.slice(1);
		const names = body.split(",").map((item) => item.trim());
		if (names.some((name) => !/^\w+$/.test(name)))
			throw new Error(`Invalid enum member: ${type}`);
		lines.push(
			`export const ${key}Names = ${JSON.stringify(names)} as const;`,
			`export const ${key}Code = Object.fromEntries(${key}Names.map((name,code)=>[name,code])) as Readonly<Record<typeof ${key}Names[number],number>>;`,
		);
	}
	return lines;
}

function currentSources(
	{ root, src }: Layout,
	name: string,
	{ metadata }: Artifact,
) {
	return Object.entries(metadata.sources)
		.filter(([file]) => file.startsWith(src))
		.map(([file, meta]) => {
			const bytes = readFileSync(new URL(file, root));
			if (keccak256(bytes) !== meta.keccak256)
				throw new Error(
					`Stale artifact for ${name}: rebuild ${file} with forge build.`,
				);
			return [file, bytes.toString("utf8")] as const;
		});
}

function errorBindings(layout: Layout) {
	const byDefinition = new Map<string, Abi[number]>();
	for (const name of contractsDeclaringErrors) {
		const artifact = binding(layout, name);
		currentSources(layout, name, artifact);
		for (const item of artifact.abi)
			if (item.type === "error") byDefinition.set(JSON.stringify(item), item);
	}
	return [...byDefinition].sort().map(([, error]) => error);
}

export function generateAbiModule(root: URL) {
	const { src, out } = JSON.parse(
		execFileSync("forge", ["config", "--json"], {
			cwd: root,
			encoding: "utf8",
		}),
	) as Pick<Layout, "src" | "out">;
	const layout = { root, src: `${src}/`, out };
	const lines: string[] = [];
	const sources = new Map<string, string>();
	for (const [key, name] of Object.entries(targets)) {
		const artifact = binding(layout, name);
		lines.push(
			`export const ${key}Abi = ${JSON.stringify(artifact.abi)} as const;`,
		);
		for (const [file, source] of currentSources(layout, name, artifact))
			sources.set(file, source);
	}
	lines.push(
		`export const contractErrorsAbi = ${JSON.stringify(errorBindings(layout))} as const;`,
	);
	lines.push(
		`export const contracts = {${Object.keys(targets)
			.map((key) => `${key}:${key}Abi`)
			.join(",")}} as const;`,
	);
	for (const file of [...sources.keys()].sort())
		lines.push(...enumBindings(sources.get(file) ?? ""));
	return `${lines.join("\n")}\n`;
}

export function buildAbiModule(root: URL) {
	execFileSync("forge", ["build", "--skip", "test", "--skip", "script"], {
		cwd: root,
		stdio: "inherit",
	});
	return generateAbiModule(root);
}

if (
	process.argv[1] &&
	pathToFileURL(process.argv[1]).href === import.meta.url
) {
	const text = buildAbiModule(requireContracts());
	const output = new URL(import.meta.resolve("@truth-post/sdk/abis"));
	mkdirSync(new URL(".", output), { recursive: true });
	writeFileSync(output, text);
}

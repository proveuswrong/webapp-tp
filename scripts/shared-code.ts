import { execFile } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { resolveRepoRoot, runCliMain } from "./lib/services.ts";
import { STACK_CHECKOUT_ENV_VARS } from "./stack-config.ts";

const run = promisify(execFile);

/** The packages this repository copies from the indexer repository, where they are changed. */
export const SHARED_PACKAGES = ["packages/content", "packages/sdk"] as const;
export type SharedPackage = (typeof SHARED_PACKAGES)[number];
export const SHARED_CODE_RECORD = "packages/shared-code.json";
const PACKAGE_ONLY_THE_ORIGIN_HOLDS = "packages/indexer";
const REGULAR_FILE_MODE = "100644";

/** Git tree identifier of each shared package: it covers names, modes and contents. */
export type SharedTrees = Readonly<Record<SharedPackage, string>>;

/** What the copy was taken from: a commit of the origin and the trees it had there. */
export interface SharedCodeRecord {
	readonly commit: string;
	readonly trees: SharedTrees;
}

async function git(root: string, args: readonly string[]): Promise<string> {
	const { stdout } = await run("git", ["-C", root, ...args]);
	return stdout.trim();
}

async function eachPackage(
	tree: (shared: SharedPackage) => Promise<string>,
): Promise<SharedTrees> {
	const trees: Partial<Record<SharedPackage, string>> = {};
	for (const shared of SHARED_PACKAGES) {
		trees[shared] = await tree(shared);
	}
	return trees as SharedTrees;
}

async function directoryTree(
	root: string,
	commit: string,
	directory: string,
): Promise<string> {
	const entry = await git(root, ["ls-tree", "-d", commit, "--", directory]);
	const [, , tree] = entry.split(/\s+/);
	if (tree === undefined) {
		throw new Error(`${directory} is not a directory at ${commit}.`);
	}
	return tree;
}

/** The shared packages as committed at `commit` in the checkout at `root`. */
export async function committedSharedTrees(
	root: string,
	commit = "HEAD",
): Promise<SharedTrees> {
	const resolved = await git(root, [
		"rev-parse",
		"--verify",
		`${commit}^{commit}`,
	]);
	return eachPackage((shared) => directoryTree(root, resolved, shared));
}

/** The shared packages as staged in the checkout at `root`. */
export async function stagedSharedTrees(root: string): Promise<SharedTrees> {
	return eachPackage((shared) =>
		git(root, ["write-tree", `--prefix=${shared}/`]),
	);
}

async function copyStatus(root: string): Promise<readonly string[]> {
	const status = await run("git", [
		"-C",
		root,
		"status",
		"--porcelain",
		"--untracked-files=all",
		"--",
		...SHARED_PACKAGES,
		SHARED_CODE_RECORD,
	]);
	return status.stdout.split("\n").filter((line) => line.length > 0);
}

/** Paths in the shared packages and their record whose working tree differs from what is staged, untracked ones that git does not ignore included. */
export async function unstagedSharedChanges(
	root: string,
): Promise<readonly string[]> {
	const WORKTREE_COLUMN = 1;
	return (await copyStatus(root)).filter(
		(line) => line[WORKTREE_COLUMN] !== " ",
	);
}

async function repositoryDirectory(root: string): Promise<string> {
	return fsp.realpath(
		await git(root, [
			"rev-parse",
			"--path-format=absolute",
			"--git-common-dir",
		]),
	);
}

export async function readSharedCodeRecord(
	root: string,
): Promise<SharedCodeRecord> {
	const raw = await fsp.readFile(path.join(root, SHARED_CODE_RECORD), "utf8");
	return JSON.parse(raw) as SharedCodeRecord;
}

/** The root of the indexer checkout named by the environment, or undefined when none is named. */
export async function resolveOriginRoot(
	env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<string | undefined> {
	const indexerDir = env[STACK_CHECKOUT_ENV_VARS.indexerDir]?.trim();
	if (indexerDir === undefined || indexerDir.length === 0) return undefined;
	return git(indexerDir, ["rev-parse", "--show-toplevel"]);
}

/**
 * The head commit of the origin checkout and the shared packages committed there. Refuses the
 * checkout at `root` as its own origin, and a head without the directory of the indexer package
 * or of a shared one.
 */
export async function readOriginHead(
	root: string,
	originRoot: string,
): Promise<SharedCodeRecord> {
	if (
		(await repositoryDirectory(root)) ===
		(await repositoryDirectory(originRoot))
	) {
		throw new Error("The copy cannot be its own origin.");
	}
	const commit = await git(originRoot, [
		"rev-parse",
		"--verify",
		"HEAD^{commit}",
	]);
	await directoryTree(originRoot, commit, PACKAGE_ONLY_THE_ORIGIN_HOLDS);
	return { commit, trees: await committedSharedTrees(originRoot, commit) };
}

/**
 * Replaces the shared packages under `root` with those committed at the head of `originRoot`
 * and records the origin commit, staging both. Git moves the trees, so names, modes and contents
 * arrive exactly. The origin head is read once and fetched by its identifier, and the next index
 * is built aside, so every refusal happens before the copy is touched; git then applies the
 * change in one step. Beyond the origins `readOriginHead` refuses, it refuses a copy with
 * uncommitted or untracked files in the shared packages or their record, and an ignored file in
 * the way of an incoming one, which git would replace silently.
 */
export async function syncSharedCode(
	root: string,
	originRoot: string,
): Promise<SharedCodeRecord> {
	const pending = await copyStatus(root);
	if (pending.length > 0) {
		throw new Error(
			`The copy has uncommitted or untracked files in the shared packages or their record:\n${pending.join("\n")}`,
		);
	}
	const record = await readOriginHead(root, originRoot);
	await git(root, ["fetch", "--quiet", "--no-tags", originRoot, record.commit]);
	const staged = await git(root, ["write-tree"]);
	const next = await treeWithCopy(root, staged, record);
	const inTheWay = await untrackedFilesInTheWay(root, staged, next);
	if (inTheWay.length > 0) {
		throw new Error(
			`The copy has ignored files in the way:\n${inTheWay.join("\n")}`,
		);
	}
	await git(root, ["read-tree", "-m", "-u", staged, next]);
	return record;
}

async function treeWithCopy(
	root: string,
	staged: string,
	record: SharedCodeRecord,
): Promise<string> {
	const scratch = await fsp.mkdtemp(path.join(os.tmpdir(), "shared-code-"));
	const env = { ...process.env, GIT_INDEX_FILE: path.join(scratch, "index") };
	const draft = async (args: readonly string[]): Promise<string> => {
		const { stdout } = await run("git", ["-C", root, ...args], { env });
		return stdout.trim();
	};
	try {
		const recordFile = path.join(scratch, "record.json");
		await fsp.writeFile(recordFile, `${JSON.stringify(record, null, "\t")}\n`);
		const recordBlob = await git(root, [
			"hash-object",
			"-w",
			"--no-filters",
			recordFile,
		]);
		await draft(["read-tree", staged]);
		await draft([
			"rm",
			"-r",
			"--cached",
			"--quiet",
			"--ignore-unmatch",
			"--",
			...SHARED_PACKAGES,
		]);
		for (const shared of SHARED_PACKAGES) {
			await draft(["read-tree", `--prefix=${shared}/`, record.trees[shared]]);
		}
		await draft([
			"update-index",
			"--add",
			"--cacheinfo",
			`${REGULAR_FILE_MODE},${recordBlob},${SHARED_CODE_RECORD}`,
		]);
		return await draft(["write-tree"]);
	} finally {
		await fsp.rm(scratch, { recursive: true, force: true });
	}
}

const ONE_CHARACTER_PER_BYTE = "latin1";

async function gitPaths(
	root: string,
	command: string,
	args: readonly string[],
): Promise<readonly string[]> {
	const { stdout } = await run("git", ["-C", root, command, "-z", ...args], {
		encoding: ONE_CHARACTER_PER_BYTE,
	});
	return stdout.split("\0").filter((file) => file.length > 0);
}

function parentDirectories(file: string): readonly string[] {
	const parts = file.split("/");
	return parts.slice(1).map((_, depth) => parts.slice(0, depth + 1).join("/"));
}

async function untrackedFilesInTheWay(
	root: string,
	staged: string,
	next: string,
): Promise<readonly string[]> {
	const incoming = await gitPaths(root, "diff-tree", [
		"-r",
		"--name-only",
		"--diff-filter=A",
		staged,
		next,
	]);
	const untracked = await gitPaths(root, "ls-files", [
		"--others",
		"--",
		...SHARED_PACKAGES,
		SHARED_CODE_RECORD,
	]);
	const untrackedFiles = new Set(untracked);
	const directoriesHoldingUntracked = new Set(
		untracked.flatMap(parentDirectories),
	);
	const inTheWay = incoming.flatMap((file) => [
		...[file, ...parentDirectories(file)].filter((spot) =>
			untrackedFiles.has(spot),
		),
		...(directoriesHoldingUntracked.has(file) ? [file] : []),
	]);
	return [...new Set(inTheWay)].map((file) =>
		Buffer.from(file, ONE_CHARACTER_PER_BYTE).toString(),
	);
}

async function main(): Promise<void> {
	const originRoot = await resolveOriginRoot();
	if (originRoot === undefined) {
		throw new Error(
			`Set ${STACK_CHECKOUT_ENV_VARS.indexerDir} to the indexer checkout to copy from.`,
		);
	}
	const record = await syncSharedCode(resolveRepoRoot(), originRoot);
	process.stdout.write(
		`Shared packages copied from ${originRoot} at ${record.commit}.\n`,
	);
}

runCliMain(import.meta.url, main);

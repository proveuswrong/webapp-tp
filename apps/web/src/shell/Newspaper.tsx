import type { PoolRecord } from "@truth-post/sdk";
import { createContext, type ReactNode, useContext } from "react";
import { useShell } from "./ShellContext.tsx";
import { type ReadState, useRead } from "./useRead.ts";

type OpenNewspaper = ReadState<PoolRecord | null> | null;

const NewspaperContext = createContext<OpenNewspaper | undefined>(undefined);

/** Shares one read of the newspaper `poolId` between the masthead and the pages under it. */
export function NewspaperProvider({
	poolId,
	children,
}: {
	poolId: bigint | null;
	children: ReactNode;
}) {
	const { config } = useShell();
	const newspaper = useRead(
		(source) =>
			poolId === null
				? Promise.resolve(null)
				: source.getPool(poolId, config.deploymentId),
		[poolId, config.deploymentId],
	);
	return (
		<NewspaperContext.Provider value={poolId === null ? null : newspaper}>
			{children}
		</NewspaperContext.Provider>
	);
}

/** The read of the newspaper the address names, or null where it names none. */
export function useNewspaper(): OpenNewspaper {
	const newspaper = useContext(NewspaperContext);
	if (newspaper === undefined)
		throw new Error("useNewspaper must be used inside NewspaperProvider");
	return newspaper;
}

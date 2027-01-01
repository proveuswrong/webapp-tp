import type { PoolRecord } from "@truth-post/sdk";
import type { ReactNode } from "react";
import { useNewspaper } from "../shell/Newspaper.tsx";
import type { ReadAnswer } from "../shell/useRead.ts";
import { Loading, NotFound, ReadFailure } from "./ReadFailure.tsx";

/** Shows a page of the newspaper the address names, or why there is none to show. */
export function OpenNewspaper({
	children,
}: {
	children: (answer: ReadAnswer<PoolRecord>) => ReactNode;
}) {
	const newspaper = useNewspaper();
	if (newspaper === null) return <NotFound what="Newspaper" />;
	if (newspaper.state === "loading") return <Loading what="newspaper" />;
	if (newspaper.state === "error")
		return <ReadFailure error={newspaper.error} what="The newspaper" />;
	const { data } = newspaper;
	if (data === null)
		return <NotFound what="Newspaper" provenance={newspaper.provenance} />;
	return children({ ...newspaper, data });
}

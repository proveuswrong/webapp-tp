import { type ComponentType, Fragment, type ReactNode, useId } from "react";
import { actionExtension } from "../actions/index.ts";
import { NEWSPAPER_ACTIONS, PROPOSED_SCORE } from "../copy/labels.ts";
import type { RouteDefinition } from "../router/Router.tsx";
import { SectionHeader } from "../ui/index.ts";
import type { SlotName, SlotProps } from "./extension.ts";

/**
 * The route table the router matches: reading routes, then action routes, then `catchAll`, the
 * front page pattern that would otherwise read an action path such as `/newspapers/new` as a newspaper.
 */
export function withActionRoutes(
	reading: readonly RouteDefinition[],
	catchAll: RouteDefinition,
): readonly RouteDefinition[] {
	return [...reading, ...(actionExtension.routes ?? []), catchAll];
}

export function ActionProvider({ children }: { children: ReactNode }) {
	const Provider = actionExtension.Provider ?? Fragment;
	return <Provider>{children}</Provider>;
}

const UNLABELLED_SLOT = "page.notices" satisfies SlotName;
type LabelledSlot = Exclude<SlotName, typeof UNLABELLED_SLOT>;
const isLabelled = (name: SlotName): name is LabelledSlot =>
	name !== UNLABELLED_SLOT;
const SLOT_LABEL: Record<LabelledSlot, string> = {
	"header.wallet": "Wallet",
	"pool.actions": NEWSPAPER_ACTIONS,
	"pool.curator": "Curator actions",
	"claim.actions": "Claim actions",
	"challenge.actions": "Challenge actions",
	"round.actions": "Round actions",
	"appeal.actions": "Appeal actions",
	"appeal.position": `${PROPOSED_SCORE} actions`,
};

/**
 * Shows the action panel registered for `name`. A panel in a section of its own also gets a
 * heading, which only screen readers meet unless `titled`.
 */
export function Slot<Name extends SlotName>({
	name,
	props,
	titled = false,
}: {
	name: Name;
	props: SlotProps[Name];
	titled?: boolean;
}) {
	const labelId = useId();
	const Panel = actionExtension.panels?.[name] as
		| ComponentType<SlotProps[Name]>
		| undefined;
	if (!Panel) return null;
	if (!isLabelled(name)) return <Panel {...props} />;
	const label = SLOT_LABEL[name];
	if (name === "header.wallet") {
		return (
			<section
				className="slot slot--inline"
				aria-label={label}
				data-slot={name}
			>
				<Panel {...props} />
			</section>
		);
	}
	return (
		<section className="slot" aria-labelledby={labelId} data-slot={name}>
			<SectionHeader
				id={labelId}
				title={label}
				level={2}
				spokenOnly={!titled}
			/>
			<Panel {...props} />
		</section>
	);
}

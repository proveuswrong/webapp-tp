import type { CSSProperties } from "react";
import bundle from "../assets/bundle.svg";
import hourglass from "../assets/hourglass.svg";
import lantern from "../assets/lantern.svg";
import lighthouse from "../assets/lighthouse.svg";
import magnifier from "../assets/magnifier.svg";
import press from "../assets/press.svg";
import quill from "../assets/quill.svg";
import scales from "../assets/scales.svg";

const WOODCUTS = {
	bundle,
	hourglass,
	lantern,
	lighthouse,
	magnifier,
	press,
	quill,
	scales,
} as const;

export type WoodcutName = keyof typeof WOODCUTS;

/** A decorative woodcut above a page's title, printed in the colour of its text. */
export function Woodcut({ name }: { name: WoodcutName }) {
	const picture = {
		"--woodcut": `url("${WOODCUTS[name]}")`,
	} as CSSProperties;
	return <span className="woodcut" style={picture} aria-hidden="true" />;
}

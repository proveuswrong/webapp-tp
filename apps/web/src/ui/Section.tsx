import { type ReactNode, useId } from "react";
import { HeadingLevelContext } from "./headingLevel.ts";

type SectionHeaderProps = {
	id: string;
	title: string;
	level: 2 | 3;
	aside?: ReactNode;
	spokenOnly?: boolean | undefined;
};

type SectionProps = Pick<SectionHeaderProps, "title" | "aside" | "spokenOnly"> &
	Partial<Pick<SectionHeaderProps, "id" | "level">> & {
		children: ReactNode;
	};

/** A section's title, which `id` lets the section name itself by; `spokenOnly` leaves it to screen readers. */
export function SectionHeader({
	id,
	title,
	level,
	aside,
	spokenOnly = false,
}: SectionHeaderProps) {
	const Heading = `h${level}` as const;
	return (
		<header className={spokenOnly ? "visually-hidden" : "section__header"}>
			<Heading id={id} className="section__title">
				{title}
			</Heading>
			{aside}
		</header>
	);
}

export function Section({
	title,
	level = 2,
	children,
	id,
	aside,
	spokenOnly,
}: SectionProps) {
	const headingId = useId();
	return (
		<section
			className={`section section--level${level}`}
			aria-labelledby={headingId}
			id={id}
		>
			<SectionHeader
				id={headingId}
				title={title}
				level={level}
				aside={aside}
				spokenOnly={spokenOnly}
			/>
			<HeadingLevelContext.Provider value={level}>
				{children}
			</HeadingLevelContext.Provider>
		</section>
	);
}

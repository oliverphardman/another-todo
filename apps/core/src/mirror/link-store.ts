export interface ListLink {
	readonly local: string;
	readonly base: string;
}

export interface TaskLink {
	readonly local: string;
	readonly list: string | null;
	readonly base: string;
	readonly done?: boolean;
}

export interface Links {
	readonly lists: Readonly<Record<string, ListLink>>;
	readonly tasks: Readonly<Record<string, TaskLink>>;
}

export interface LinkStore {
	load(providerId: string): Promise<Links>;
	save(providerId: string, links: Links): Promise<void>;
	clear(): Promise<void>;
}

export const NO_LINKS: Links = { lists: {}, tasks: {} };

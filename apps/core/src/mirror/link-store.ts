export interface Agreement {
	readonly base: string;
	readonly mine: string;
}

export interface ListLink extends Agreement {
	readonly local: string;
}

export interface TaskLink extends Agreement {
	readonly local: string;
	readonly list: string | null;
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

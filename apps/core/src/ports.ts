export interface Clock {
	now(): Date;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export const GLOBAL_FETCHER: Fetcher = (url, init) => fetch(url, init);

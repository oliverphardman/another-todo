export interface Clock {
	now(): Date;
}

export class SystemClock implements Clock {
	now(): Date {
		return new Date();
	}
}

export interface IdGenerator {
	next(): string;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export const GLOBAL_FETCHER: Fetcher = (url, init) => fetch(url, init);

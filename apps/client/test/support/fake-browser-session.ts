import type { BrowserSession } from "../../src/auth/browser-session";

export class FakeBrowserSession implements BrowserSession {
	readonly redirectUri = "https://todo.example.com/auth/callback";
	visited: string[] = [];
	fragment: string | null = "code=granted";
	failure: Error | null = null;

	async authorize(url: string): Promise<string | null> {
		this.visited.push(url);
		if (this.failure !== null) {
			throw this.failure;
		}
		return this.fragment === null ? null : `${this.redirectUri}#${this.fragment}`;
	}
}

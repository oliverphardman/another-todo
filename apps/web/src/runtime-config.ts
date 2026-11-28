export type Env = Readonly<Record<string, string | undefined>>;

export interface RuntimeConfigData {
	readonly serverUrl: string;
	readonly enforced: boolean;
	readonly microsoftClientId?: string;
	readonly googleClientId?: string;
	readonly googleClientSecret?: string;
}

export class RuntimeConfig {
	constructor(private readonly data: RuntimeConfigData) {}

	static from(env: Env): RuntimeConfig {
		const read = (name: string) => env[name]?.trim() || undefined;
		const serverUrl = read("ENFORCED_SERVER_URL");
		return new RuntimeConfig({
			serverUrl: serverUrl ?? "",
			enforced: serverUrl !== undefined,
			microsoftClientId: read("MICROSOFT_CLIENT_ID"),
			googleClientId: read("GOOGLE_CLIENT_ID"),
			googleClientSecret: read("GOOGLE_CLIENT_SECRET"),
		});
	}

	script(): string {
		return `window.__ATD_CONFIG__ = ${JSON.stringify(this.data)};`;
	}
}

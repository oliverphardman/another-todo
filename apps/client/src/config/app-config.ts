import type { OAuthKind } from "../accounts/oauth-kind";
import type { IdentityProvider } from "../auth/authorization-server";

export type Authentication = "none" | "password" | "external";

export const DEVICE = "device";

export interface AppConfig {
	readonly hosted: boolean;
	readonly serverUrl: string;
	readonly apiUrl: string;
	readonly authUrl: string;
	readonly clientId: string;
	readonly realtimeUrl: string;
	readonly microsoftClientId: string;
	readonly googleClientId: string;
	readonly googleClientSecret: string;
	readonly scheme: string;
	readonly authentication: Authentication;
	readonly providers: readonly IdentityProvider[];
	readonly notice: string | null;
	readonly maxUploadBytes: number;
	readonly defaultSettings: unknown;
	readonly presetThemes: boolean;
	readonly providerLinks: boolean;
	readonly cloudSync: boolean;
	readonly accountSignIn: readonly OAuthKind[];
	readonly registration: boolean;
}

export interface BuildConfig {
	readonly standalone: boolean;
	readonly microsoftClientId: string;
	readonly googleClientId: string;
	readonly googleClientSecret: string;
	readonly scheme: string;
	readonly enforcedServerUrl: string | null;
}

export interface SignInSettings {
	readonly url: string;
	readonly clientId: string;
}

export interface ServerInfo {
	readonly authentication: Authentication;
	readonly providers: readonly IdentityProvider[];
	readonly notice: string | null;
	readonly realtimeUrl: string | null;
	readonly signIn: SignInSettings | null;
	readonly maxUploadBytes: number;
	readonly defaultSettings: unknown;
	readonly presetThemes: boolean;
	readonly providerLinks: boolean;
	readonly cloudSync: boolean;
	readonly accountSignIn: readonly OAuthKind[];
	readonly registration: boolean;
}

export interface RuntimeConfig {
	readonly serverUrl: string;
	readonly enforced: boolean;
}

const MICROSOFT_CLIENT_ID = "dbb91251-9be4-4765-8e99-f20806a78f1a";

export class AppConfigReader {
	static read(
		env: Record<string, string | undefined>,
		platform: string,
		runtime: RuntimeConfig | undefined = (globalThis as { __ATD_CONFIG__?: RuntimeConfig })
			.__ATD_CONFIG__,
		origin: string | undefined = globalThis.location?.origin,
	): BuildConfig {
		return {
			standalone: platform !== "web",
			microsoftClientId: env.EXPO_PUBLIC_MICROSOFT_CLIENT_ID || MICROSOFT_CLIENT_ID,
			googleClientId: env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "",
			googleClientSecret: env.EXPO_PUBLIC_GOOGLE_CLIENT_SECRET || "",
			scheme: "anothertodo",
			enforcedServerUrl: AppConfigReader.enforced(env, runtime, origin),
		};
	}

	static compose(build: BuildConfig, serverUrl: string, info: ServerInfo): AppConfig {
		const url = AppConfigReader.trimmed(serverUrl);
		return {
			hosted: true,
			serverUrl: url,
			apiUrl: url,
			authUrl: AppConfigReader.trimmed(info.signIn?.url),
			clientId: info.signIn?.clientId ?? "",
			realtimeUrl: info.realtimeUrl ?? `${url.replace(/^http/, "ws")}/realtime`,
			microsoftClientId: build.microsoftClientId,
			googleClientId: build.googleClientId,
			googleClientSecret: build.googleClientSecret,
			scheme: build.scheme,
			authentication: info.authentication,
			providers: AppConfigReader.providers(info),
			notice: info.notice,
			maxUploadBytes: info.maxUploadBytes,
			defaultSettings: info.defaultSettings,
			presetThemes: info.presetThemes,
			providerLinks: info.providerLinks,
			cloudSync: info.cloudSync,
			accountSignIn: info.accountSignIn,
			registration: info.registration,
		};
	}

	static onDevice(build: BuildConfig): AppConfig {
		return {
			...AppConfigReader.compose(build, "", {
				authentication: "none",
				providers: [],
				notice: null,
				realtimeUrl: "",
				signIn: null,
				maxUploadBytes: 0,
				defaultSettings: null,
				presetThemes: true,
				providerLinks: false,
				cloudSync: false,
				accountSignIn: [],
				registration: false,
			}),
			hosted: false,
		};
	}

	private static providers(info: ServerInfo): readonly IdentityProvider[] {
		return info.authentication === "external" && info.providers.length === 0
			? ["Microsoft"]
			: info.providers;
	}

	private static enforced(
		env: Record<string, string | undefined>,
		runtime: RuntimeConfig | undefined,
		origin: string | undefined,
	): string | null {
		if (runtime?.enforced === true) {
			return AppConfigReader.trimmed(runtime.serverUrl || origin);
		}
		const built = AppConfigReader.trimmed(env.EXPO_PUBLIC_ENFORCED_SERVER_URL);
		return built === "" ? null : built;
	}

	private static trimmed(value: string | undefined): string {
		return (value ?? "").trim().replace(/\/+$/, "");
	}
}

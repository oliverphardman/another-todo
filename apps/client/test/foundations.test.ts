import { SystemClock } from "@atd/core";
import { describe, expect, it, vi } from "vitest";
import { AppConfigReader } from "../src/config/app-config";
import { RandomIdGenerator } from "../src/domain/ports";
import { Observable } from "../src/state/observable";

class Counter extends Observable<number> {
	increment(): void {
		this.set(this.get() + 1);
	}
}

describe("Observable", () => {
	it("notifies subscribers until they unsubscribe", () => {
		const counter = new Counter(0);
		const listener = vi.fn();
		const unsubscribe = counter.subscribe(listener);
		counter.increment();
		unsubscribe();
		counter.increment();
		expect(listener).toHaveBeenCalledTimes(1);
		expect(counter.get()).toBe(2);
	});

	it("tolerates listeners that unsubscribe while being notified", () => {
		const counter = new Counter(0);
		const calls: string[] = [];
		const first = counter.subscribe(() => {
			calls.push("first");
			first();
		});
		counter.subscribe(() => calls.push("second"));
		counter.increment();
		counter.increment();
		expect(calls).toEqual(["first", "second", "second"]);
	});
});

describe("ports", () => {
	it("provides real time and unique ids", () => {
		const before = Date.now();
		expect(new SystemClock().now().getTime()).toBeGreaterThanOrEqual(before);
		const ids = new RandomIdGenerator();
		expect(ids.next()).toMatch(/^[0-9a-f-]{36}$/);
		expect(ids.next()).not.toBe(ids.next());
	});

	it("builds version 4 ids from its random source", () => {
		const filled = (value: number) =>
			new RandomIdGenerator({ bytes: (length) => new Uint8Array(length).fill(value) }).next();
		expect(filled(0x00)).toBe("00000000-0000-4000-8000-000000000000");
		expect(filled(0xff)).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
	});

	it("creates ids on engines without a crypto global, such as Hermes", () => {
		vi.stubGlobal("crypto", undefined);
		const ids = new RandomIdGenerator();
		expect(ids.next()).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);
		expect(ids.next()).not.toBe(ids.next());
		vi.unstubAllGlobals();
	});

	it("generated ids satisfy the API's id rule", () => {
		expect(new RandomIdGenerator().next()).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
	});
});

describe("AppConfigReader", () => {
	it("starts with no enforced server and no external sign-in", () => {
		expect(AppConfigReader.read({}, "android", undefined, undefined)).toEqual({
			standalone: true,
			microsoftClientId: "dbb91251-9be4-4765-8e99-f20806a78f1a",
			googleClientId: "",
			googleClientSecret: "",
			scheme: "anothertodo",
			enforcedServerUrl: null,
		});
	});

	it("can do without a server everywhere but on the web", () => {
		const standalone = (platform: string) => AppConfigReader.read({}, platform).standalone;
		expect(["ios", "android", "macos", "windows", "web"].map(standalone)).toEqual([
			true,
			true,
			true,
			true,
			false,
		]);
	});

	it("reads the build-time settings and trims trailing slashes", () => {
		expect(
			AppConfigReader.read(
				{
					EXPO_PUBLIC_ENFORCED_SERVER_URL: " https://todo.example.com// ",
					EXPO_PUBLIC_MICROSOFT_CLIENT_ID: "dev-ms",
					EXPO_PUBLIC_GOOGLE_CLIENT_ID: "dev-google",
					EXPO_PUBLIC_GOOGLE_CLIENT_SECRET: "dev-secret",
				},
				"android",
			),
		).toEqual({
			standalone: true,
			microsoftClientId: "dev-ms",
			googleClientId: "dev-google",
			googleClientSecret: "dev-secret",
			scheme: "anothertodo",
			enforcedServerUrl: "https://todo.example.com",
		});
	});

	it("prefers the sign-in client a hosted web app is configured with", () => {
		expect(
			AppConfigReader.read({ EXPO_PUBLIC_GOOGLE_CLIENT_ID: "built" }, "web", {
				serverUrl: "",
				enforced: false,
				googleClientId: "run-google",
				googleClientSecret: "run-secret",
			}),
		).toMatchObject({ googleClientId: "run-google", googleClientSecret: "run-secret" });
	});

	it("lets the runtime configuration of a hosted web app enforce its server", () => {
		const env = { EXPO_PUBLIC_ENFORCED_SERVER_URL: "https://built.example.com" };
		expect(
			AppConfigReader.read(env, "web", { serverUrl: "https://api.example.com/", enforced: true })
				.enforcedServerUrl,
		).toBe("https://api.example.com");
		expect(
			AppConfigReader.read(
				env,
				"web",
				{ serverUrl: "", enforced: true },
				"https://todo.example.com",
			).enforcedServerUrl,
		).toBe("https://todo.example.com");
		expect(
			AppConfigReader.read(env, "web", { serverUrl: "https://x.example.com", enforced: false })
				.enforcedServerUrl,
		).toBe("https://built.example.com");
	});

	it("reads the runtime configuration and origin from the page by default", () => {
		vi.stubGlobal("__ATD_CONFIG__", { serverUrl: "", enforced: true });
		expect(AppConfigReader.read({}, "web").enforcedServerUrl).toBe(globalThis.location.origin);
		vi.unstubAllGlobals();
	});

	it("offers Microsoft on an external server and what the server lists otherwise", () => {
		const build = AppConfigReader.read({}, "android", undefined, undefined);
		const info = {
			notice: null,
			realtimeUrl: null,
			signIn: null,
			maxUploadBytes: 10485760,
			defaultSettings: null,
			presetThemes: true,
			providerLinks: true,
			cloudSync: false,
		} as const;
		expect(
			AppConfigReader.compose(build, "https://x", {
				...info,
				authentication: "external",
				providers: [],
			}).providers,
		).toEqual(["Microsoft"]);
		expect(
			AppConfigReader.compose(build, "https://x", {
				...info,
				authentication: "password",
				providers: ["Microsoft"],
			}).providers,
		).toEqual(["Microsoft"]);
	});

	it("signs in where the server says to", () => {
		const config = AppConfigReader.compose(
			AppConfigReader.read({}, "android", undefined, undefined),
			"https://api.example.com",
			{
				authentication: "external",
				providers: [],
				notice: null,
				realtimeUrl: null,
				signIn: { url: "https://auth.example.com/", clientId: "app" },
				maxUploadBytes: 10485760,
				defaultSettings: null,
				presetThemes: true,
				providerLinks: true,
				cloudSync: false,
			},
		);
		expect(config).toMatchObject({ authUrl: "https://auth.example.com", clientId: "app" });
	});

	it("combines the build and the server's answers", () => {
		const build = AppConfigReader.read({}, "android", undefined, undefined);
		const base = {
			authentication: "password",
			providers: [],
			notice: "Hello",
			signIn: null,
			maxUploadBytes: 10485760,
			defaultSettings: null,
			presetThemes: true,
			providerLinks: true,
			cloudSync: false,
		} as const;
		expect(
			AppConfigReader.compose(build, "https://todo.example.com/", { ...base, realtimeUrl: null }),
		).toMatchObject({
			serverUrl: "https://todo.example.com",
			apiUrl: "https://todo.example.com",
			realtimeUrl: "wss://todo.example.com/realtime",
			authentication: "password",
			notice: "Hello",
			authUrl: "",
			clientId: "",
		});
		expect(
			AppConfigReader.compose(build, "http://localhost:3000", { ...base, realtimeUrl: null })
				.realtimeUrl,
		).toBe("ws://localhost:3000/realtime");
		expect(
			AppConfigReader.compose(build, "https://x.example.com", {
				...base,
				realtimeUrl: "wss://rt.example.com/dev",
			}).realtimeUrl,
		).toBe("wss://rt.example.com/dev");
	});
});

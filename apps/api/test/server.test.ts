import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { directoryOf } from "../src/infrastructure/local/local-providers";
import { SqliteDatabase } from "../src/infrastructure/local/sqlite-database";

describe("self-hosted server entry point", () => {
	let directory: string;

	beforeEach(() => {
		vi.resetModules();
		directory = mkdtempSync(join(tmpdir(), "atd-server-"));
		vi.stubEnv("PORT", "0");
		vi.stubEnv("DATA_DIR", directory);
		vi.stubEnv("ADMIN_PASSWORD", "admin-password");
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		SqliteDatabase.close(directory);
	});

	async function start() {
		const { server } = await import("../src/server");
		await vi.waitFor(() => expect(server.listening).toBe(true));
		return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
	}

	it("serves the API with the local providers and stops on SIGTERM", async () => {
		const { server, base } = await start();
		expect(await (await fetch(`${base}/config`)).json()).toEqual({
			authentication: "password",
			providers: [],
			notice: null,
			realtimeUrl: null,
			signIn: null,
			maxUploadBytes: 10485760,
			presetThemes: true,
			providerLinks: true,
			cloudSync: true,
			accountSignIn: [],
			registration: false,
			defaultSettings: {},
		});
		expect((await fetch(`${base}/tasks`)).status).toBe(401);
		expect((await fetch(`${base}/`)).status).toBe(404);
		process.emit("SIGTERM");
		await vi.waitFor(() => expect(server.listening).toBe(false));
	});

	it("is headless: it serves no web app, even when told where one is", async () => {
		vi.stubEnv("WEB_DIR", directory);
		const { server, base } = await start();
		for (const path of ["/", "/index.html", "/runtime-config.js"]) {
			expect((await fetch(`${base}${path}`)).status).toBe(404);
		}
		server.close();
	});

	it("runs without Cloud Sync when its interval is zero", async () => {
		vi.stubEnv("CLOUD_SYNC_INTERVAL_MINUTES", "0");
		const { server, base } = await start();
		expect(await (await fetch(`${base}/config`)).json()).toMatchObject({ cloudSync: false });
		process.emit("SIGTERM");
		await vi.waitFor(() => expect(server.listening).toBe(false));
	});

	it("runs the demo configuration: enforced user and a notice", async () => {
		vi.stubEnv("ENFORCED_USERNAME", "demo");
		vi.stubEnv("SERVER_NOTICE", "Shared demo");
		const { server, base } = await start();
		expect((await fetch(`${base}/tasks`)).status).toBe(200);
		server.close();
	});

	it("keeps its data in ./data unless told otherwise", () => {
		expect(directoryOf({})).toBe("./data");
		expect(directoryOf({ DATA_DIR: "/srv/atd" })).toBe("/srv/atd");
	});

	it("fails fast on a bad provider", async () => {
		vi.stubEnv("DATA_PROVIDER", "mongo");
		await expect(import("../src/server")).rejects.toThrow("DATA_PROVIDER must be one of");
	});
});

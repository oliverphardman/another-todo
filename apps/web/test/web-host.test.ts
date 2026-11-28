import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { RuntimeConfig } from "../src/runtime-config";
import { WebHost } from "../src/web-host";

const servers: Server[] = [];

afterEach(() => {
	servers.splice(0).forEach((server) => server.close());
});

function site(withIndex = true): string {
	const directory = mkdtempSync(join(tmpdir(), "atd-web-"));
	if (withIndex) {
		writeFileSync(join(directory, "index.html"), "<html>app</html>");
	}
	mkdirSync(join(directory, "assets"));
	writeFileSync(join(directory, "assets", "app.js"), "console.log(1)");
	writeFileSync(join(directory, "manifest.json"), "{}");
	return directory;
}

async function start(directory: string, env = {}): Promise<string> {
	const server = new WebHost(directory, RuntimeConfig.from(env)).application().listen(0);
	servers.push(server);
	await new Promise((resolve) => server.once("listening", resolve));
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("WebHost", () => {
	it("serves the built client and falls back to the index for the app's own routes", async () => {
		const base = await start(site());
		for (const path of ["/", "/auth/callback", "/auth/google"]) {
			const page = await fetch(`${base}${path}`);
			expect(await page.text()).toBe("<html>app</html>");
			expect(page.headers.get("cache-control")).toBe("no-cache");
		}
		const asset = await fetch(`${base}/assets/app.js`);
		expect(await asset.text()).toBe("console.log(1)");
		expect(asset.headers.get("cache-control")).toBe("public,max-age=31536000,immutable");
		expect(asset.headers.get("x-content-type-options")).toBe("nosniff");
		expect(asset.headers.get("referrer-policy")).toBe("no-referrer");
		expect(asset.headers.get("x-powered-by")).toBeNull();
		expect((await fetch(`${base}/manifest.json`)).headers.get("cache-control")).toBe("no-cache");
	});

	it("tells the app how it is configured, without caching", async () => {
		const base = await start(site(), { ENFORCED_SERVER_URL: "https://todo.example.com" });
		const runtime = await fetch(`${base}/runtime-config.js`);
		expect(runtime.headers.get("content-type")).toContain("javascript");
		expect(runtime.headers.get("cache-control")).toBe("no-store");
		expect(await runtime.text()).toBe(
			'window.__ATD_CONFIG__ = {"serverUrl":"https://todo.example.com","enforced":true};',
		);
	});

	it("serves a client installed under a hidden folder", async () => {
		const hidden = join(mkdtempSync(join(tmpdir(), "atd-web-")), ".hidden");
		mkdirSync(hidden);
		writeFileSync(join(hidden, "index.html"), "<html>app</html>");
		const base = await start(hidden);
		expect(await (await fetch(`${base}/auth/callback`)).text()).toBe("<html>app</html>");
	});

	it("answers not found when there is no built client", async () => {
		const base = await start(site(false));
		expect((await fetch(`${base}/anything`)).status).toBe(404);
	});
});

describe("RuntimeConfig", () => {
	it("leaves the server open to choice and passes sign-in clients that are set", () => {
		expect(RuntimeConfig.from({ ENFORCED_SERVER_URL: " " }).script()).toBe(
			'window.__ATD_CONFIG__ = {"serverUrl":"","enforced":false};',
		);
		expect(
			RuntimeConfig.from({
				MICROSOFT_CLIENT_ID: "m",
				GOOGLE_CLIENT_ID: "g",
				GOOGLE_CLIENT_SECRET: "s",
				SECRET_KEY: "never",
			}).script(),
		).toBe(
			'window.__ATD_CONFIG__ = {"serverUrl":"","enforced":false,"microsoftClientId":"m","googleClientId":"g","googleClientSecret":"s"};',
		);
	});
});

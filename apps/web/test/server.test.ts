import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPort } from "../src/port";

describe("web entry point", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.stubEnv("PORT", "0");
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	async function start() {
		const { server } = await import("../src/server");
		await vi.waitFor(() => expect(server.listening).toBe(true));
		return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
	}

	it("serves WEB_DIR and stops on SIGTERM", async () => {
		const directory = mkdtempSync(join(tmpdir(), "atd-site-"));
		writeFileSync(join(directory, "index.html"), "<html>app</html>");
		vi.stubEnv("WEB_DIR", directory);
		const { server, base } = await start();
		expect(await (await fetch(`${base}/`)).text()).toBe("<html>app</html>");
		process.emit("SIGTERM");
		await vi.waitFor(() => expect(server.listening).toBe(false));
	});

	it("serves ./web by default", async () => {
		vi.stubEnv("WEB_DIR", "");
		const { server, base } = await start();
		expect((await fetch(`${base}/`)).status).toBe(404);
		server.close();
	});
});

describe("readPort", () => {
	it("defaults to 8080 and refuses what is not a port", () => {
		expect(readPort(undefined)).toBe(8080);
		expect(readPort(" ")).toBe(8080);
		expect(readPort("80")).toBe(80);
		for (const value of ["x", "-1", "70000", "1.5"]) {
			expect(() => readPort(value)).toThrow("Invalid PORT");
		}
	});
});

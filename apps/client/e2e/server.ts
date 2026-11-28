import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export interface RunningService {
	readonly url: string;
	stop(): Promise<void>;
}

async function freePort(): Promise<number> {
	const probe = createServer();
	await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
	const { port } = probe.address() as AddressInfo;
	await new Promise((done) => probe.close(done));
	return port;
}

async function ready(url: string, child: ChildProcess): Promise<void> {
	for (let attempt = 0; attempt < 200; attempt += 1) {
		if (child.exitCode !== null) {
			throw new Error(`The service exited with ${child.exitCode}`);
		}
		try {
			if ((await fetch(url)).ok) {
				return;
			}
		} catch {
			await new Promise((done) => setTimeout(done, 100));
		}
	}
	throw new Error(`The service did not answer at ${url}`);
}

export async function startService(
	bundle: string,
	health: string,
	environment: (port: number, directory: string) => Record<string, string>,
): Promise<RunningService> {
	const path = resolve(__dirname, "../..", bundle);
	if (!existsSync(path)) {
		throw new Error(`${path} is missing: run pnpm build in that package first`);
	}
	const port = await freePort();
	const directory = mkdtempSync(join(tmpdir(), "atd-e2e-"));
	const child: ChildProcess = spawn(process.execPath, [path], {
		env: {
			NODE_ENV: "production",
			PATH: process.env.PATH,
			PORT: String(port),
			...environment(port, directory),
		},
		stdio: ["ignore", "ignore", "inherit"],
	});
	const url = `http://127.0.0.1:${port}`;
	await ready(`${url}${health}`, child);
	return {
		url,
		stop: async () => {
			const exited = new Promise((done) => child.once("exit", done));
			child.kill("SIGTERM");
			await exited;
			rmSync(directory, { recursive: true, force: true });
		},
	};
}

export const startServer = () =>
	startService("api/dist/server.mjs", "/config", (port, directory) => ({
		DATA_DIR: directory,
		ADMIN_PASSWORD: "end-to-end-password",
		PUBLIC_API_URL: `http://127.0.0.1:${port}`,
	}));

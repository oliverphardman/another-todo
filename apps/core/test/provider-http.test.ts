import { afterEach, describe, expect, it, vi } from "vitest";
import { StaticAccessToken } from "../src/auth/access-token";
import { AuthRequiredError, ProviderRejectedError, ProviderUnavailableError } from "../src/errors";
import { ProviderHttp, ProviderStatusError } from "../src/http/provider-http";
import type { Fetcher } from "../src/ports";
import { json, recording } from "./support/http";

const http = (fetcher?: Fetcher) =>
	new ProviderHttp("Service", new StaticAccessToken("token"), fetcher);

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("ProviderHttp", () => {
	it("sends the token and a JSON body, and reads the answer", async () => {
		const { calls, fetcher } = recording(async () => json({ ok: true }));
		expect(await http(fetcher).send("POST", "https://s.test/a", { b: 1 })).toEqual({ ok: true });
		expect(calls[0]).toMatchObject({ method: "POST", body: { b: 1 } });
		expect(calls[0]!.headers.get("authorization")).toBe("Bearer token");
		expect(calls[0]!.headers.get("content-type")).toBe("application/json");
	});

	it("sends no content type without a body and accepts an empty answer", async () => {
		const { calls, fetcher } = recording(async () => new Response(null, { status: 204 }));
		expect(await http(fetcher).send("DELETE", "https://s.test/a")).toBeUndefined();
		expect(calls[0]!.headers.get("content-type")).toBeNull();
	});

	it.each([
		[401, AuthRequiredError],
		[403, ProviderRejectedError],
		[404, ProviderRejectedError],
		[408, ProviderUnavailableError],
		[429, ProviderUnavailableError],
		[503, ProviderUnavailableError],
	])("translates status %i and keeps it as the cause", async (status, expected) => {
		const error = await http(async () => new Response("no", { status }))
			.send("GET", "https://s.test")
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(expected);
		expect((error as Error).cause).toBeInstanceOf(ProviderStatusError);
		expect((error as Error).cause).toMatchObject({ service: "Service", status });
	});

	it("treats a connection failure as temporary", async () => {
		const failing = http(async () => {
			throw new TypeError("failed to fetch");
		});
		await expect(failing.send("GET", "https://s.test")).rejects.toBeInstanceOf(
			ProviderUnavailableError,
		);
	});

	it("uses the global fetch by default", async () => {
		const fetched = vi.fn(async () => json([]));
		vi.stubGlobal("fetch", fetched);
		expect(await http().send("GET", "https://s.test")).toEqual([]);
		expect(fetched).toHaveBeenCalledTimes(1);
	});
});

describe("errors", () => {
	it("have names and readable defaults", () => {
		expect(
			[new ProviderUnavailableError(), new ProviderRejectedError(), new AuthRequiredError()].map(
				(error) => [error.name, error.message],
			),
		).toEqual([
			["ProviderUnavailableError", "The provider is unavailable"],
			["ProviderRejectedError", "The provider refused the change"],
			["AuthRequiredError", "Sign in required"],
		]);
	});
});

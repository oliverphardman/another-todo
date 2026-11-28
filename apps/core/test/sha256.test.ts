import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ProviderIds } from "../src/provider-ids";
import { Base64Url, Sha256 } from "../src/sha256";

describe("Sha256", () => {
	it("matches the platform digest for messages around every padding boundary", () => {
		for (const length of [0, 1, 3, 55, 56, 63, 64, 65, 119, 120, 1000]) {
			const message = randomBytes(length);
			expect(Buffer.from(Sha256.digest(message)).toString("hex")).toBe(
				createHash("sha256").update(message).digest("hex"),
			);
		}
		expect(Buffer.from(Sha256.digest(new TextEncoder().encode("abc"))).toString("hex")).toBe(
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
		);
	});
});

describe("Base64Url", () => {
	it("encodes with the URL alphabet and no padding", () => {
		for (const length of [0, 1, 2, 3, 4, 5, 32]) {
			const bytes = randomBytes(length);
			expect(Base64Url.encode(bytes)).toBe(bytes.toString("base64url"));
		}
		expect(Base64Url.encode(Uint8Array.from([0xfb, 0xff]))).toBe("-_8");
		for (const length of [0, 1, 2, 3, 4, 5, 33]) {
			const bytes = randomBytes(length);
			expect(Buffer.from(Base64Url.decode(bytes.toString("base64url")))).toEqual(bytes);
		}
		expect(() => Base64Url.decode("a+b")).toThrow("Not base64url");
	});
});

describe("ProviderIds", () => {
	it("derives stable, distinct UUIDs", () => {
		const id = ProviderIds.derive("microsoft", "list");
		expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		expect(ProviderIds.derive("microsoft", "list")).toBe(id);
		expect(ProviderIds.derive("microsoftlist")).not.toBe(id);
	});

	it("digests text", () => {
		expect(ProviderIds.digest("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
	});
});

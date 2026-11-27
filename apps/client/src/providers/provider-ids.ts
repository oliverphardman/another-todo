import { Sha256 } from "../auth/sha256";

export class ProviderIds {
	static derive(...parts: readonly string[]): string {
		const digest = Sha256.digest(new TextEncoder().encode(JSON.stringify(parts)));
		const hex = Array.from(digest.slice(0, 16), (byte, index) =>
			ProviderIds.versioned(byte, index).toString(16).padStart(2, "0"),
		).join("");
		return [
			hex.slice(0, 8),
			hex.slice(8, 12),
			hex.slice(12, 16),
			hex.slice(16, 20),
			hex.slice(20),
		].join("-");
	}

	private static versioned(byte: number, index: number): number {
		if (index === 6) {
			return (byte & 0x0f) | 0x80;
		}
		return index === 8 ? (byte & 0x3f) | 0x80 : byte;
	}
}

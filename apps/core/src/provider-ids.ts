import { Sha256 } from "./sha256";

export class ProviderIds {
	static derive(...parts: readonly string[]): string {
		const hex = ProviderIds.hex(
			Sha256.digest(new TextEncoder().encode(JSON.stringify(parts)))
				.slice(0, 16)
				.map(ProviderIds.versioned),
		);
		return [
			hex.slice(0, 8),
			hex.slice(8, 12),
			hex.slice(12, 16),
			hex.slice(16, 20),
			hex.slice(20),
		].join("-");
	}

	static digest(text: string): string {
		return ProviderIds.hex(Sha256.digest(new TextEncoder().encode(text)));
	}

	private static hex(bytes: Uint8Array): string {
		return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
	}

	private static versioned(byte: number, index: number): number {
		if (index === 6) {
			return (byte & 0x0f) | 0x80;
		}
		return index === 8 ? (byte & 0x3f) | 0x80 : byte;
	}
}

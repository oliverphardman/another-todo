import { Base64Url, ProviderIds } from "@atd/core";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import type { RandomSource } from "../domain/random";

const ENVELOPE = /^atd1\.([A-Za-z0-9_-]{1,64})\.([A-Za-z0-9_-]+)$/;
const NONCE_BYTES = 24;
const KEY_ID_LENGTH = 16;
const KNOWN_TEXT = "another-todo";

export class TextCipher {
	readonly keyId: string;

	constructor(
		private readonly key: Uint8Array,
		private readonly random: RandomSource,
	) {
		this.keyId = ProviderIds.digest(`atd-key:${Base64Url.encode(key)}`).slice(0, KEY_ID_LENGTH);
	}

	check(): string {
		return this.seal(KNOWN_TEXT);
	}

	opens(check: string): boolean {
		return this.open(check) === KNOWN_TEXT;
	}

	seal(text: string): string {
		if (text === "") {
			return text;
		}
		const nonce = this.random.bytes(NONCE_BYTES);
		const body = this.cipher(nonce).encrypt(new TextEncoder().encode(text));
		const packed = new Uint8Array(nonce.length + body.length);
		packed.set(nonce);
		packed.set(body, nonce.length);
		return `atd1.${this.keyId}.${Base64Url.encode(packed)}`;
	}

	open(value: string): string {
		const [, keyId, payload] = ENVELOPE.exec(value) ?? [];
		if (keyId !== this.keyId) {
			return value;
		}
		try {
			const packed = Base64Url.decode(payload!);
			const plain = this.cipher(packed.slice(0, NONCE_BYTES)).decrypt(packed.slice(NONCE_BYTES));
			return new TextDecoder().decode(plain);
		} catch {
			return value;
		}
	}

	private cipher(nonce: Uint8Array) {
		return xchacha20poly1305(this.key, nonce, new TextEncoder().encode(this.keyId));
	}
}

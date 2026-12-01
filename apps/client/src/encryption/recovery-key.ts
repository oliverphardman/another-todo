import type { RandomSource } from "../domain/random";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const KEY_BYTES = 32;
const CHARACTERS = Math.ceil((KEY_BYTES * 8) / 5);
const GROUP = /.{1,4}/g;

export class RecoveryKey {
	static generate(random: RandomSource): Uint8Array {
		return random.bytes(KEY_BYTES);
	}

	static format(key: Uint8Array): string {
		let bits = 0;
		let held = 0;
		let out = "";
		for (const byte of key) {
			held = (held << 8) | byte;
			bits += 8;
			while (bits >= 5) {
				bits -= 5;
				out += ALPHABET[(held >> bits) & 31]!;
			}
			held &= (1 << bits) - 1;
		}
		out += ALPHABET[(held << (5 - bits)) & 31]!;
		return out.match(GROUP)!.join("-");
	}

	static parse(text: string): Uint8Array | null {
		const characters = text
			.toUpperCase()
			.replace(/[\s-]/g, "")
			.replaceAll("O", "0")
			.replace(/[IL]/g, "1");
		if (characters.length !== CHARACTERS) {
			return null;
		}
		const key = new Uint8Array(KEY_BYTES);
		let bits = 0;
		let held = 0;
		let written = 0;
		for (const character of characters) {
			const value = ALPHABET.indexOf(character);
			if (value === -1) {
				return null;
			}
			held = (held << 5) | value;
			bits += 5;
			if (bits >= 8) {
				bits -= 8;
				key[written] = (held >> bits) & 255;
				written += 1;
			}
			held &= (1 << bits) - 1;
		}
		return held === 0 ? key : null;
	}
}

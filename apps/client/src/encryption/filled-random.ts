import type { RandomSource } from "../domain/random";

export type Filler = (array: Uint8Array) => unknown;

export class FilledRandom implements RandomSource {
	constructor(private readonly fill: Filler) {}

	bytes(length: number): Uint8Array {
		const out = new Uint8Array(length);
		this.fill(out);
		return out;
	}
}

import type { RandomSource } from "../domain/random";
import { FilledRandom, type Filler } from "./filled-random";

export function createSecureRandom(): RandomSource | null {
	const source = (globalThis as { crypto?: { getRandomValues?: Filler } }).crypto;
	return source?.getRandomValues === undefined
		? null
		: new FilledRandom((array) => source.getRandomValues!(array));
}

import { getRandomValues } from "expo-crypto";
import type { RandomSource } from "../domain/random";
import { FilledRandom } from "./filled-random";

export function createSecureRandom(): RandomSource | null {
	return new FilledRandom((array) => getRandomValues(array));
}

import type { RandomSource } from "../domain/random";
import { DesktopRandom } from "./desktop-random";

export function createSecureRandom(): RandomSource | null {
	return DesktopRandom.from();
}

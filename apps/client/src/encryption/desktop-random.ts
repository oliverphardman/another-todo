import { NativeModules } from "react-native";
import type { RandomSource } from "../domain/random";

export interface RandomModule {
	bytes(count: number): readonly number[];
}

export class DesktopRandom implements RandomSource {
	constructor(private readonly module: RandomModule) {}

	static from(
		modules: { readonly AnotherToDoRandom?: RandomModule } = NativeModules,
	): RandomSource | null {
		const module = modules.AnotherToDoRandom;
		return module === undefined || module === null ? null : new DesktopRandom(module);
	}

	bytes(length: number): Uint8Array {
		const values = this.module.bytes(length);
		if (values.length !== length) {
			throw new Error("The system could not provide random bytes");
		}
		return Uint8Array.from(values);
	}
}

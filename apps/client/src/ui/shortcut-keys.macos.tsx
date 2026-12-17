import { useEffect, useRef } from "react";
import { NativeEventEmitter, NativeModules, type NativeModule } from "react-native";
import type { Shortcut } from "./shortcut";
import type { ShortcutKeysProps } from "./shortcut-keys";

interface KeysModule extends NativeModule {
	setSteppingTasks(stepping: boolean): void;
}

export function ShortcutKeys({ steppingTasks, onShortcut, children }: ShortcutKeysProps) {
	const native = NativeModules.AnotherToDoKeys as KeysModule | undefined;
	const latest = useRef(onShortcut);
	latest.current = onShortcut;
	useEffect(() => {
		if (native === undefined) {
			return undefined;
		}
		const subscription = new NativeEventEmitter(native).addListener(
			"ATDShortcut",
			(shortcut: Shortcut) => latest.current(shortcut),
		);
		return () => subscription.remove();
	}, [native]);
	useEffect(() => {
		native?.setSteppingTasks(steppingTasks);
	}, [native, steppingTasks]);
	return children;
}

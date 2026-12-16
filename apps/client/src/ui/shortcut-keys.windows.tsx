import { TextInput, View } from "react-native";
import { shortcutFor, type KeyStroke } from "./shortcut";
import type { ShortcutKeysProps } from "./shortcut-keys";

export function ShortcutKeys({ onShortcut, children }: ShortcutKeysProps) {
	const keys = {
		onKeyDown: ({ nativeEvent }: { readonly nativeEvent: KeyStroke }) => {
			const shortcut = shortcutFor(nativeEvent);
			if (
				shortcut !== null &&
				!(shortcut.target === "task" && TextInput.State.currentlyFocusedInput())
			) {
				onShortcut(shortcut);
			}
		},
	} as object;
	return (
		<View {...keys} style={{ flex: 1 }}>
			{children}
		</View>
	);
}

import { useEffect, useRef, type ReactNode } from "react";
import { shortcutFor, type Shortcut } from "./shortcut";

export interface ShortcutKeysProps {
	readonly steppingTasks: boolean;
	readonly onShortcut: (shortcut: Shortcut) => boolean;
	readonly children: ReactNode;
}

const USES_ARROWS = [
	"textarea",
	"select",
	"[contenteditable]:not([contenteditable=false])",
	...["date", "time", "datetime-local", "number"].map((type) => `input[type=${type}]`),
].join();

function releaseFocus(): void {
	const focused = document.activeElement;
	if (focused instanceof HTMLElement && !focused.matches("input, textarea")) {
		focused.blur();
	}
}

export function ShortcutKeys({ onShortcut, children }: ShortcutKeysProps) {
	const latest = useRef(onShortcut);
	latest.current = onShortcut;
	useEffect(() => {
		if (typeof window.addEventListener !== "function") {
			return undefined;
		}
		const press = (event: KeyboardEvent) => {
			const shortcut = event.isComposing ? null : shortcutFor(event);
			if (
				shortcut === null ||
				(shortcut.target === "task" && document.activeElement?.matches(USES_ARROWS) === true)
			) {
				return;
			}
			if (latest.current(shortcut)) {
				event.preventDefault();
				event.stopPropagation();
				releaseFocus();
			}
		};
		window.addEventListener("keydown", press, true);
		return () => window.removeEventListener("keydown", press, true);
	}, []);
	return children;
}

import type { Direction } from "../state/todo-store";

export interface Shortcut {
	readonly target: "view" | "task";
	readonly direction: Direction;
}

export interface KeyStroke {
	readonly key: string;
	readonly altKey?: boolean;
	readonly ctrlKey?: boolean;
	readonly metaKey?: boolean;
	readonly shiftKey?: boolean;
}

const DIRECTIONS: Readonly<Record<string, Direction>> = { ArrowUp: -1, ArrowDown: 1 };

export function shortcutFor(stroke: KeyStroke): Shortcut | null {
	const direction = DIRECTIONS[stroke.key];
	if (direction === undefined || stroke.ctrlKey || stroke.metaKey || stroke.shiftKey) {
		return null;
	}
	return { target: stroke.altKey ? "view" : "task", direction };
}

import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

interface ViewProps {
	readonly children?: ReactNode;
	readonly onKeyDown?: (event: { nativeEvent: { key: string; altKey?: boolean } }) => void;
}

const native = vi.hoisted(() => ({
	view: {} as object,
	focused: null as object | null,
	modules: {} as Record<string, unknown>,
	listeners: new Map<string, (event: unknown) => void>(),
	remove: vi.fn(),
}));

vi.mock("react-native", () => ({
	NativeModules: native.modules,
	NativeEventEmitter: class {
		addListener(name: string, listener: (event: unknown) => void) {
			native.listeners.set(name, listener);
			return { remove: native.remove };
		}
	},
	TextInput: { State: { currentlyFocusedInput: () => native.focused } },
	View: (props: ViewProps) => {
		native.view = props;
		return props.children;
	},
}));

import { ShortcutKeys as MacKeys } from "../src/ui/shortcut-keys.macos";
import { ShortcutKeys as WindowsKeys } from "../src/ui/shortcut-keys.windows";

afterEach(() => {
	cleanup();
	native.focused = null;
	delete native.modules["AnotherToDoKeys"];
});

describe("keyboard shortcuts on macOS", () => {
	it("says when tasks can be stepped and passes on what the module reports", () => {
		const module = { setSteppingTasks: vi.fn() };
		native.modules["AnotherToDoKeys"] = module;
		const shortcut = vi.fn();
		const keys = (stepping: boolean) => (
			<MacKeys steppingTasks={stepping} onShortcut={shortcut}>
				ready
			</MacKeys>
		);
		const view = render(keys(false));
		view.rerender(keys(true));
		expect(module.setSteppingTasks.mock.calls).toEqual([[false], [true]]);
		native.listeners.get("ATDShortcut")!({ target: "view", direction: 1 });
		expect(shortcut).toHaveBeenCalledExactlyOnceWith({ target: "view", direction: 1 });
		view.unmount();
		expect(native.remove).toHaveBeenCalledTimes(1);
	});

	it("does without the module", () => {
		const { container } = render(
			<MacKeys steppingTasks onShortcut={vi.fn()}>
				ready
			</MacKeys>,
		);
		expect(container.textContent).toBe("ready");
	});
});

describe("keyboard shortcuts on Windows", () => {
	it("takes arrows from the focused view, leaving plain ones to text fields", () => {
		const shortcut = vi.fn();
		render(
			<WindowsKeys steppingTasks onShortcut={shortcut}>
				ready
			</WindowsKeys>,
		);
		const press = (key: string, altKey = false) =>
			(native.view as ViewProps).onKeyDown!({ nativeEvent: { key, altKey } });
		press("a");
		press("ArrowDown");
		native.focused = {};
		press("ArrowUp");
		press("ArrowUp", true);
		expect(shortcut.mock.calls).toEqual([
			[{ target: "task", direction: 1 }],
			[{ target: "view", direction: -1 }],
		]);
	});
});

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPLETED_SECTION, YESTERDAY_SECTION } from "../src/state/todo-store";
import { shortcutFor } from "../src/ui/shortcut";
import { revealDistance } from "../src/ui/use-reveal";
import { renderApp, setViewport } from "./support/render-app";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
	vi.restoreAllMocks();
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const app = await renderApp(options);
	stop = app.stop;
	const { store } = app.container;
	const title = () =>
		store.selectedView.isCustomList ? store.selectedView.title : store.selectedView.id;
	const selected = () => store.selectedTask?.title ?? null;
	return { ...app, store, title, selected };
}

function addTask(title: string): void {
	const input = screen.getByLabelText("Add a Task");
	fireEvent.change(input, { target: { value: title } });
	fireEvent.keyDown(input, { key: "Enter" });
}

function press(key: "ArrowUp" | "ArrowDown", options: KeyboardEventInit = {}): boolean {
	let unhandled = true;
	act(() => {
		unhandled = fireEvent.keyDown(document.activeElement ?? document.body, { key, ...options });
	});
	return !unhandled;
}

const up = () => press("ArrowUp");
const down = () => press("ArrowDown");
const previousList = () => press("ArrowUp", { altKey: true });
const nextList = () => press("ArrowDown", { altKey: true });

describe("shortcuts", () => {
	it("reads arrows with and without Alt and ignores other strokes", () => {
		expect(shortcutFor({ key: "ArrowUp" })).toEqual({ target: "task", direction: -1 });
		expect(shortcutFor({ key: "ArrowDown", altKey: true })).toEqual({
			target: "view",
			direction: 1,
		});
		expect(shortcutFor({ key: "ArrowLeft" })).toBeNull();
		for (const modifier of ["ctrlKey", "metaKey", "shiftKey"]) {
			expect(shortcutFor({ key: "ArrowUp", [modifier]: true })).toBeNull();
		}
	});
});

describe("moving between lists", () => {
	it("follows the sidebar order and stops at both ends", async () => {
		const app = await start();
		act(() => {
			const grouped = app.store.addList("Grouped")!;
			app.store.addList("Loose");
			app.store.createGroupFor(grouped, "Group");
			app.store.stopRenamingGroup();
		});
		act(() => app.store.select("my-day"));
		expect(previousList()).toBe(true);
		const visited = [app.title()];
		for (let index = 0; index < 10; index++) {
			nextList();
			if (app.title() !== visited.at(-1)) {
				visited.push(app.title());
			}
		}
		expect(visited.slice(-3)).toEqual(["tasks", "Loose", "Grouped"]);
		expect(visited[0]).toBe("my-day");
		previousList();
		expect(app.title()).toBe("Loose");
	});

	it("skips the lists of a collapsed group but can still leave one", async () => {
		const app = await start();
		let first = "";
		act(() => {
			first = app.store.addList("First")!;
			app.store.createGroupFor(first, "Group");
			app.store.stopRenamingGroup();
			app.store.select("tasks");
		});
		fireEvent.click(screen.getByLabelText("Group Group"));
		nextList();
		expect(app.title()).toBe("tasks");
		act(() => app.store.select(first));
		previousList();
		expect(app.title()).toBe("tasks");
	});

	it("works while a multiline field is focused", async () => {
		const app = await start();
		addTask("One");
		fireEvent.click(screen.getByLabelText("Open One"));
		screen.getByLabelText("Note").focus();
		expect(nextList()).toBe(true);
		expect(app.title()).not.toBe("my-day");
	});

	it("waits while something else has the keys", async () => {
		const app = await start();
		let list = "";
		act(() => {
			list = app.store.addList("Home")!;
			app.store.startRenaming(list);
		});
		expect(previousList()).toBe(false);
		act(() => app.store.stopRenaming());
		addTask("One");
		fireEvent.click(screen.getByLabelText("Open One"));
		fireEvent.click(screen.getByLabelText("Delete task"));
		expect(previousList()).toBe(false);
		fireEvent.click(screen.getByLabelText("Dismiss dialog"));
		await act(async () => undefined);
		fireEvent.contextMenu(screen.getByLabelText("Open One"));
		expect(previousList()).toBe(false);
		fireEvent.click(screen.getByLabelText("Close menu"));
		act(() => {
			app.store.newGroup("Group");
		});
		expect(previousList()).toBe(false);
		expect(app.title()).toBe("Home");
	});
});

describe("moving between tasks", () => {
	async function withTasks() {
		const app = await start();
		addTask("One");
		addTask("Two");
		addTask("Done");
		const [first, second, third] = app.store.shownTasks();
		act(() => app.store.toggleCompleted(third!.id));
		return { ...app, titles: [first!.title, second!.title, third!.title] as const };
	}

	const open = (title: string) => fireEvent.click(screen.getByLabelText(`Open ${title}`));

	it("steps through the shown tasks into the completed section", async () => {
		const app = await withTasks();
		const [first, second, done] = app.titles;
		open(second);
		expect(up()).toBe(true);
		expect(app.selected()).toBe(first);
		up();
		expect(app.selected()).toBe(first);
		down();
		expect(app.selected()).toBe(second);
		down();
		expect(app.selected()).toBe(done);
		down();
		expect(app.selected()).toBe(done);
		up();
		expect(app.selected()).toBe(second);
	});

	it("leaves out a collapsed section", async () => {
		const app = await withTasks();
		const hidden = app.store.get().tasks.find((task) => task.completed)!;
		act(() => {
			app.store.toggleCollapsed(YESTERDAY_SECTION);
			app.store.toggleCollapsed(COMPLETED_SECTION);
		});
		open(app.titles[1]);
		down();
		expect(app.selected()).toBe(app.titles[1]);
		act(() => app.store.selectTask(hidden.id));
		up();
		expect(app.selected()).toBe(hidden.title);
	});

	it("does nothing without a selected task", async () => {
		const app = await withTasks();
		expect(down()).toBe(false);
		expect(app.selected()).toBeNull();
	});

	it("leaves the arrows to fields that use them", async () => {
		const app = await withTasks();
		open(app.titles[0]);
		screen.getByLabelText("Note").focus();
		expect(down()).toBe(false);
		expect(app.selected()).toBe(app.titles[0]);
		expect(document.activeElement).toBe(screen.getByLabelText("Note"));
	});

	it("moves from a single line field and keeps its focus", async () => {
		const app = await withTasks();
		open(app.titles[0]);
		screen.getByLabelText("Add a Task").focus();
		down();
		expect(app.selected()).toBe(app.titles[1]);
		expect(document.activeElement).toBe(screen.getByLabelText("Add a Task"));
	});

	it("releases a focused row so it keeps no focus ring", async () => {
		await withTasks();
		const row = screen.getByLabelText("Open One");
		row.focus();
		fireEvent.click(row);
		down();
		expect(document.activeElement).toBe(document.body);
	});

	it("ignores keys typed into an input method", async () => {
		const app = await withTasks();
		open(app.titles[0]);
		expect(press("ArrowDown", { isComposing: true })).toBe(false);
		expect(app.selected()).toBe(app.titles[0]);
	});

	it("renders rows beyond the first screenful as they are reached", async () => {
		const app = await start();
		act(() => setViewport(1280, 200));
		act(() => {
			for (let index = 1; index <= 12; index++) {
				app.store.addTask(`Task ${index}`);
			}
		});
		expect(screen.queryByLabelText("Open Task 12")).toBeNull();
		fireEvent.click(screen.getByLabelText("Open Task 1"));
		for (let index = 1; index < 12; index++) {
			down();
		}
		expect(screen.getByLabelText("Open Task 12")).toBeTruthy();
	});

	it("cannot listen where there is no window keyboard", async () => {
		const original = window.addEventListener;
		Object.defineProperty(window, "addEventListener", { value: undefined, configurable: true });
		const add = vi.fn();
		try {
			const { render } = await import("@testing-library/react");
			const { ShortcutKeys } = await import("../src/ui/shortcut-keys");
			render(
				<ShortcutKeys steppingTasks={false} onShortcut={add}>
					ready
				</ShortcutKeys>,
			);
		} finally {
			Object.defineProperty(window, "addEventListener", { value: original, configurable: true });
		}
		press("ArrowDown", { altKey: true });
		expect(add).not.toHaveBeenCalled();
	});
});

describe("revealing the selection", () => {
	const frame = { top: 100, height: 200 };

	it("scrolls only as far as needed and never past the top of a row", () => {
		expect(revealDistance(frame, { top: 150, height: 40 })).toBe(0);
		expect(revealDistance(frame, { top: 80, height: 40 })).toBe(-20);
		expect(revealDistance(frame, { top: 280, height: 40 })).toBe(20);
		expect(revealDistance(frame, { top: 110, height: 400 })).toBe(10);
	});

	it("scrolls the task list to a row outside it", async () => {
		const app = await start();
		addTask("One");
		addTask("Two");
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
			this: HTMLElement,
		) {
			const top = this.dataset["taskRow"] === undefined ? 0 : 500;
			return { top, left: 0, width: 100, height: 100 } as DOMRect;
		});
		Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
			configurable: true,
			get(this: HTMLElement) {
				return 100;
			},
		});
		const scrolled: number[] = [];
		const scroll = vi.fn((options: ScrollToOptions) => scrolled.push(options.top!));
		Object.defineProperty(HTMLElement.prototype, "scroll", { configurable: true, value: scroll });
		fireEvent.click(screen.getByLabelText("Open One"));
		down();
		await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
		expect(app.selected()).toBe("Two");
		expect(scrolled.length).toBeGreaterThan(0);
		Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
		Reflect.deleteProperty(HTMLElement.prototype, "scroll");
	});
});

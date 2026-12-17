import type { ReactNode } from "react";
import { useContainer } from "./container-context";
import { useContextMenuController } from "./context-menu";
import { dialogStack } from "./dialog-stack";
import { useObservable } from "./hooks";
import type { Shortcut } from "./shortcut";
import { ShortcutKeys } from "./shortcut-keys";

export function KeyboardNavigation({ children }: { children: ReactNode }) {
	const { store } = useContainer();
	const { selectedTaskId } = useObservable(store);
	const menu = useContextMenuController();
	const navigate = ({ target, direction }: Shortcut): boolean => {
		const state = store.get();
		if (
			!dialogStack.isEmpty() ||
			menu.get() !== null ||
			state.renamingViewId !== null ||
			state.renamingGroupId !== null
		) {
			return false;
		}
		if (target === "view") {
			store.selectAdjacentView(direction);
			return true;
		}
		if (state.selectedTaskId === null) {
			return false;
		}
		store.selectAdjacentTask(direction);
		return true;
	};
	return (
		<ShortcutKeys steppingTasks={selectedTaskId !== null} onShortcut={navigate}>
			{children}
		</ShortcutKeys>
	);
}

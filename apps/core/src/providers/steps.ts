import type { RemoteStep } from "../todo-provider";

export class Steps {
	static same(current: readonly RemoteStep[], wanted: readonly RemoteStep[]): boolean {
		return (
			current.length === wanted.length &&
			current.every(
				(step, index) =>
					step.title === wanted[index]!.title && step.completed === wanted[index]!.completed,
			)
		);
	}
}

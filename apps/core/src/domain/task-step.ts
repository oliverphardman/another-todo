import type { IdGenerator } from "../ports";
import type { RemoteStep } from "../todo-provider";

export interface TaskStep extends RemoteStep {
	readonly id: string;
}

export class TaskSteps {
	static identify(
		steps: readonly RemoteStep[],
		current: readonly TaskStep[],
		ids: IdGenerator,
	): TaskStep[] {
		return steps.map(({ title, completed }, index) => ({
			id: current[index]?.id ?? ids.next(),
			title,
			completed,
		}));
	}

	static reopened<Step extends RemoteStep>(steps: readonly Step[]): Step[] {
		return steps.map((step) => ({ ...step, completed: false }));
	}
}

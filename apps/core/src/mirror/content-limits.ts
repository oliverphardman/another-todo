import type { RemoteStep, RemoteTaskChanges } from "../todo-provider";

export const CONTENT_LIMITS = { note: 10_000, steps: 100, stepTitle: 256 } as const;

const UNTITLED = "Untitled";

export class ContentLimits {
	static name(name: string): string {
		return name.trim() || UNTITLED;
	}

	static fit(changes: RemoteTaskChanges): RemoteTaskChanges {
		const { title, note, steps } = changes;
		return {
			...changes,
			...(title !== undefined && { title: ContentLimits.name(title) }),
			...(note !== undefined && { note: note.slice(0, CONTENT_LIMITS.note) }),
			...(steps !== undefined && { steps: ContentLimits.steps(steps) }),
		};
	}

	private static steps(steps: readonly RemoteStep[]): RemoteStep[] {
		return steps.slice(0, CONTENT_LIMITS.steps).map((step) => ({
			...step,
			title: ContentLimits.name(step.title).slice(0, CONTENT_LIMITS.stepTitle),
		}));
	}
}

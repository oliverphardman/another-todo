import type { TodoProvider } from "../todo-provider";
import type { LinkStore } from "./link-store";
import { ListMirror } from "./list-mirror";
import type { MirrorHub } from "./mirror-hub";
import { BOTH_WAYS, MirrorRun, type SyncDirection } from "./mirror-run";
import { TaskMirror } from "./task-mirror";

export class ProviderMirror {
	private readonly lists: ListMirror;
	private readonly tasks: TaskMirror;

	constructor(
		hub: MirrorHub,
		private readonly provider: TodoProvider,
		private readonly ledger: LinkStore,
	) {
		this.lists = new ListMirror(hub, provider);
		this.tasks = new TaskMirror(hub, provider);
	}

	async run(direction: SyncDirection = BOTH_WAYS): Promise<string> {
		const providerId = await this.provider.identify();
		const run = new MirrorRun(providerId, direction, await this.ledger.load(providerId), (links) =>
			this.ledger.save(providerId, links),
		);
		await this.tasks.run(await this.lists.run(run), run);
		await this.ledger.save(providerId, { lists: run.lists, tasks: run.tasks });
		return providerId;
	}

	forget(): Promise<void> {
		return this.ledger.clear();
	}
}

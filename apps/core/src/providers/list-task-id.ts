import { ProviderRejectedError } from "../errors";

export class ListTaskId {
	constructor(
		readonly list: string,
		readonly task: string,
	) {}

	static parse(id: string): ListTaskId {
		const [list, task] = id.split("/");
		if (task === undefined) {
			throw new ProviderRejectedError(`${id} is not a task id`);
		}
		return new ListTaskId(decodeURIComponent(list!), decodeURIComponent(task));
	}

	toString(): string {
		return `${encodeURIComponent(this.list)}/${encodeURIComponent(this.task)}`;
	}
}

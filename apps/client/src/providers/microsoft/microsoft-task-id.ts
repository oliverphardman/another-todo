import { ProviderRejectedError } from "../errors";

export class MicrosoftTaskId {
	constructor(
		readonly list: string,
		readonly task: string,
	) {}

	static parse(id: string): MicrosoftTaskId {
		const [list, task] = id.split("/");
		if (task === undefined) {
			throw new ProviderRejectedError(`${id} is not a Microsoft task id`);
		}
		return new MicrosoftTaskId(decodeURIComponent(list!), decodeURIComponent(task));
	}

	toString(): string {
		return `${encodeURIComponent(this.list)}/${encodeURIComponent(this.task)}`;
	}
}

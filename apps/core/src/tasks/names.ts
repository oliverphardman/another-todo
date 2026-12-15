import { ValidationError } from "../errors";

export class Names {
	static task(value: string): string {
		return Names.required(value, "Task title must not be empty");
	}

	static list(value: string): string {
		return Names.required(value, "List name must not be empty");
	}

	private static required(value: string, message: string): string {
		const trimmed = value.trim();
		if (trimmed.length === 0) {
			throw new ValidationError(message);
		}
		return trimmed;
	}
}

import { AuthRequiredError } from "../errors";

export type MirrorFailure = "failed" | "signInRequired";

export class MirrorFailures {
	static of(error: unknown): MirrorFailure {
		return error instanceof AuthRequiredError ? "signInRequired" : "failed";
	}
}

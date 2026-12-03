import { Settings } from "../composition/env";
import { readSelfRegistration, readUsers } from "../composition/user-settings";
import type { Env } from "../composition/platform";
import { CognitoSignUpGate, type PreSignUpEvent } from "../infrastructure/aws/cognito-sign-up-gate";

export class SignUpEntry {
	static create(env: Env): CognitoSignUpGate {
		const settings = new Settings(env);
		return new CognitoSignUpGate(readSelfRegistration(settings), readUsers(settings));
	}
}

let gate: CognitoSignUpGate | undefined;

export const handle = async <T extends PreSignUpEvent>(event: T): Promise<T> => {
	gate ??= SignUpEntry.create(process.env);
	return gate.admit(event);
};

import { useState } from "react";
import { RegistrationClosedError, RegistrationRefusedError } from "../auth/sign-in-errors";
import { useI18n } from "../i18n/i18n-context";
import type { MessageKey } from "../i18n/en-us";

export function useSignInAttempt() {
	const { t } = useI18n();
	const [failure, setFailure] = useState<string | null>(null);
	const explain = (error: unknown, otherwise: MessageKey) => {
		if (error instanceof RegistrationClosedError) {
			return t("signIn.closed");
		}
		return error instanceof RegistrationRefusedError && error.message !== ""
			? error.message
			: t(otherwise);
	};
	return {
		failure,
		clear: () => setFailure(null),
		run: (attempt: () => Promise<void>, otherwise: MessageKey) => {
			setFailure(null);
			attempt().catch((error: unknown) => setFailure(explain(error, otherwise)));
		},
	};
}

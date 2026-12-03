import type { ProviderKind } from "@atd/core";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import type { LinkOutcome } from "../accounts/account-home";
import type { AccountLinking } from "../accounts/account-linking";
import type { LinkRequest } from "../accounts/account-linker";
import { Observable } from "../state/observable";
import { useContainer } from "./container-context";
import { useObservable } from "./hooks";
import { useI18n } from "../i18n/i18n-context";
import { PromptDialog } from "./prompt-dialog";

export interface AccountFailure {
	readonly kind: ProviderKind;
	readonly outcome: Exclude<LinkOutcome, "done">;
}

export interface AccountPrompt {
	readonly asking: LinkRequest | null;
	readonly failure: AccountFailure | null;
}

const IDLE: AccountPrompt = { asking: null, failure: null };

export class AccountController extends Observable<AccountPrompt> {
	constructor(private readonly linking: Pick<AccountLinking, "link">) {
		super(IDLE);
	}

	begin(request: LinkRequest): void {
		if (request.kind === "todoist") {
			this.set({ asking: request, failure: null });
			return;
		}
		void this.finish(request);
	}

	async finish(request: LinkRequest, secret?: string): Promise<void> {
		this.set(IDLE);
		const outcome = await this.linking.link(request, secret);
		if (outcome !== "done") {
			this.set({ ...this.get(), failure: { kind: request.kind, outcome } });
		}
	}

	cancel(): void {
		this.set(IDLE);
	}
}

const AccountContext = createContext<AccountController | null>(null);

export function useAccountController(): AccountController {
	return useContext(AccountContext)!;
}

export function AccountHost({ children }: { children: ReactNode }) {
	const { linking } = useContainer();
	const controller = useMemo(() => new AccountController(linking), [linking]);
	const { asking } = useObservable(controller);
	const { t } = useI18n();
	return (
		<AccountContext.Provider value={controller}>
			<View style={{ flex: 1 }}>
				{children}
				{asking === null ? null : (
					<PromptDialog
						title={t("accounts.add", { name: t("provider.todoist") })}
						help={t("accounts.tokenHelp")}
						label={t("accounts.tokenLabel")}
						confirmLabel={t("accounts.tokenConnect")}
						cancelLabel={t("accounts.cancel")}
						onSubmit={(token) => void controller.finish(asking, token)}
						onClose={() => controller.cancel()}
					/>
				)}
			</View>
		</AccountContext.Provider>
	);
}

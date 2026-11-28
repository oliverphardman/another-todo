import type { ProviderKind } from "@atd/core";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import type { AccountSync } from "../accounts/account-sync";
import type { CloudAccounts } from "../cloud/cloud-accounts";
import type { AppSettings } from "../state/app-settings";
import { Observable } from "../state/observable";
import { useContainer } from "./container-context";
import { useObservable } from "./hooks";
import { useI18n } from "../i18n/i18n-context";
import { PromptDialog } from "./prompt-dialog";

export type AccountPlace = "device" | "server";

export interface AccountPrompt {
	readonly asking: AccountPlace | null;
	readonly failed: ProviderKind | null;
}

export interface AccountDestinations {
	readonly accounts: Pick<AccountSync, "connect" | "authorize">;
	readonly cloud: Pick<CloudAccounts, "connect">;
	readonly settings: Pick<AppSettings, "get">;
}

const IDLE: AccountPrompt = { asking: null, failed: null };

export class AccountController extends Observable<AccountPrompt> {
	constructor(private readonly destinations: AccountDestinations) {
		super(IDLE);
	}

	begin(kind: ProviderKind, place: AccountPlace = "device"): void {
		if (kind === "todoist") {
			this.set({ asking: place, failed: null });
			return;
		}
		void this.finish(kind, place);
	}

	async finish(kind: ProviderKind, place: AccountPlace, secret?: string): Promise<void> {
		this.set(IDLE);
		const { accounts, cloud, settings } = this.destinations;
		if (place === "device") {
			if (!(await accounts.connect(kind, secret))) {
				this.set({ ...this.get(), failed: kind });
			}
			return;
		}
		const credentials = await accounts.authorize(kind, secret);
		if (credentials === null) {
			this.set({ ...this.get(), failed: kind });
			return;
		}
		await cloud.connect(credentials, settings.get().sync);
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
	const { accounts, cloud, settings } = useContainer();
	const controller = useMemo(
		() => new AccountController({ accounts, cloud, settings }),
		[accounts, cloud, settings],
	);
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
						secure
						onSubmit={(token) => void controller.finish("todoist", asking, token)}
						onClose={() => controller.cancel()}
					/>
				)}
			</View>
		</AccountContext.Provider>
	);
}

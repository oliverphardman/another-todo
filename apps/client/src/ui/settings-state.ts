import { PROVIDER_KINDS, type ProviderKind } from "@atd/core";
import type { Account } from "../accounts/account";
import type { AccountStatus } from "../accounts/account-sync";
import type { MessageKey } from "../i18n/en-us";
import { AppSettings } from "../state/app-settings";
import { useAccountController } from "./account-host";
import { useConfirm } from "./confirm";
import { useContainer } from "./container-context";
import { useObservable } from "./hooks";
import { sidebarActions } from "./sidebar-actions";
import { useLogOut } from "./use-log-out";
import { useI18n } from "../i18n/i18n-context";

export type SyncDirectionKey = "receive" | "send";

export interface LinkedAccount {
	readonly id: string;
	readonly name: string;
	readonly note: string | null;
	readonly receive: boolean;
	readonly send: boolean;
	readonly setDirection: (key: SyncDirectionKey, on: boolean) => void;
	readonly remove: () => void;
}

export interface AccountOffer {
	readonly kind: ProviderKind;
	readonly label: string;
	readonly note: string | null;
	readonly add: (() => void) | null;
}

export interface AccountSettingsState {
	readonly accounts: readonly LinkedAccount[];
	readonly offers: readonly AccountOffer[];
	readonly failure: string | null;
	readonly intervalMinutes: number;
	readonly setInterval: (minutes: number) => void;
}

const STATUS_NOTES: Readonly<Record<AccountStatus, MessageKey | null>> = {
	idle: null,
	syncing: null,
	failed: "accounts.syncFailed",
	signInRequired: "accounts.signInAgain",
};

export function useAccountSettings(): AccountSettingsState {
	const { settings, registry, accounts } = useContainer();
	const { t } = useI18n();
	const confirm = useConfirm();
	const controller = useAccountController();
	const linked = useObservable(registry);
	const statuses = useObservable(accounts);
	const { failed } = useObservable(controller);
	const { intervalMinutes } = useObservable(settings).sync;
	const nameOf = (account: Account) => {
		const name = t(`provider.${account.kind}`);
		const same = linked.filter((other) => other.kind === account.kind);
		return same.length < 2
			? name
			: t("accounts.numbered", { name, number: String(same.indexOf(account) + 1) });
	};
	const remove = async (account: Account, name: string) => {
		const accepted = await confirm({
			title: t("accounts.removeTitle", { name }),
			body: t("accounts.removeBody", { name }),
			confirmLabel: t("accounts.removeConfirm"),
		});
		if (accepted) {
			await accounts.disconnect(account.id);
		}
	};
	return {
		accounts: linked.map((account) => {
			const name = nameOf(account);
			const note = STATUS_NOTES[statuses[account.id] ?? "idle"];
			return {
				id: account.id,
				name,
				note: note === null ? null : t(note),
				receive: account.receive,
				send: account.send,
				setDirection: (key, on) => void registry.change(account.id, { [key]: on }),
				remove: () => void remove(account, name),
			};
		}),
		offers: PROVIDER_KINDS.map((kind) => {
			const name = t(`provider.${kind}`);
			const available = accounts.available(kind);
			return {
				kind,
				label: t("accounts.add", { name }),
				note: available ? null : t("accounts.unavailable", { name }),
				add: available ? () => controller.begin(kind) : null,
			};
		}),
		failure: failed === null ? null : t("accounts.failed", { name: t(`provider.${failed}`) }),
		intervalMinutes,
		setInterval: (minutes) =>
			settings.changeSync({ intervalMinutes: AppSettings.minutes(minutes) }),
	};
}

export interface AccountAction {
	readonly label: string;
	readonly run: () => void;
}

export function useAccountAction(): AccountAction | null {
	const { auth } = useContainer();
	const { t } = useI18n();
	const logOut = useLogOut();
	const actions = {
		logOut: logOut === null ? null : { label: t("account.logOut"), run: logOut },
		signOut: auth.automatic ? null : { label: t("signOut.button"), run: () => void auth.signOut() },
	};
	return actions[sidebarActions().accountAction];
}

import { PROVIDER_KINDS, type ProviderKind } from "@atd/core";
import { useEffect } from "react";
import type { AccountStatus } from "../accounts/account-sync";
import type { MessageKey } from "../i18n/en-us";
import { useAccountController, type AccountPlace } from "./account-host";
import { useConfirm } from "./confirm";
import { useContainer } from "./container-context";
import { useObservable } from "./hooks";
import { sidebarActions } from "./sidebar-actions";
import { useLogOut } from "./use-log-out";
import { useI18n } from "../i18n/i18n-context";

export type SyncDirectionKey = "receive" | "send";

interface Named {
	readonly kind: ProviderKind;
}

export interface LinkedAccount {
	readonly id: string;
	readonly name: string;
	readonly note: string | null;
	readonly receive: boolean;
	readonly send: boolean;
	readonly setDirection: (key: SyncDirectionKey, on: boolean) => void;
	readonly remove: () => void;
	readonly move: { readonly label: string; readonly run: () => void } | null;
}

export interface DeviceAccount extends LinkedAccount {
	readonly intervalMinutes: number;
	readonly syncing: boolean;
	readonly setInterval: (minutes: number) => void;
	readonly syncNow: () => void;
}

export interface AccountOffer {
	readonly kind: ProviderKind;
	readonly label: string;
	readonly note: string | null;
	readonly add: (() => void) | null;
}

export interface ServerAccountsState {
	readonly accounts: readonly LinkedAccount[];
	readonly offers: readonly AccountOffer[];
	readonly error: string | null;
	readonly busy: boolean;
	readonly syncNow: () => void;
}

export interface AccountSettingsState {
	readonly accounts: readonly DeviceAccount[];
	readonly offers: readonly AccountOffer[];
	readonly server: ServerAccountsState | null;
	readonly failure: string | null;
}

const STATUS_NOTES: Readonly<Record<AccountStatus, MessageKey | null>> = {
	idle: null,
	syncing: null,
	failed: "accounts.syncFailed",
	signInRequired: "accounts.signInAgain",
};

export function useAccountSettings(): AccountSettingsState {
	const { settings, registry, accounts, cloud, platform, encryption } = useContainer();
	const serverSyncs = useObservable(encryption).phase !== "on" && cloud.available;
	const i18n = useI18n();
	const { t } = i18n;
	const confirm = useConfirm();
	const controller = useAccountController();
	const linked = useObservable(registry);
	const statuses = useObservable(accounts);
	const hosted = useObservable(cloud);
	const { failed } = useObservable(controller);
	const defaultMinutes = useObservable(settings).sync.intervalMinutes;
	useEffect(() => {
		void cloud.refresh();
	}, [cloud]);
	const nameOf = (account: Named, among: readonly Named[]) => {
		const name = t(`provider.${account.kind}`);
		const same = among.filter((other) => other.kind === account.kind);
		return same.length < 2
			? name
			: t("accounts.numbered", { name, number: String(same.indexOf(account) + 1) });
	};
	const note = (status: AccountStatus) => {
		const key = STATUS_NOTES[status];
		return key === null ? null : t(key);
	};
	const confirmRemoval = async (name: string, remove: () => Promise<unknown>) => {
		const accepted = await confirm({
			title: t("accounts.removeTitle", { name }),
			body: t("accounts.removeBody", { name }),
			confirmLabel: t("accounts.removeConfirm"),
		});
		if (accepted) {
			await remove();
		}
	};
	const offers = (
		label: "accounts.add" | "cloud.add",
		place: AccountPlace,
		possible: (kind: ProviderKind) => boolean,
	): AccountOffer[] =>
		PROVIDER_KINDS.map((kind) => {
			const name = t(`provider.${kind}`);
			const available = possible(kind);
			return {
				kind,
				label: t(label, { name }),
				note: available ? null : t("accounts.unavailable", { name }),
				add: available ? () => controller.begin(kind, place) : null,
			};
		});
	const onServer = (kind: ProviderKind) =>
		accounts.available(kind) && !(kind === "microsoft" && platform === "web");
	return {
		accounts: linked.map((account) => {
			const name = nameOf(account, linked);
			return {
				id: account.id,
				name,
				note: note(statuses[account.id] ?? "idle"),
				receive: account.receive,
				send: account.send,
				setDirection: (key, on) => void registry.change(account.id, { [key]: on }),
				intervalMinutes: account.intervalMinutes ?? defaultMinutes,
				syncing: statuses[account.id] === "syncing",
				setInterval: (minutes) => void registry.change(account.id, { intervalMinutes: minutes }),
				syncNow: () => void accounts.syncNow(account.id),
				remove: () => void confirmRemoval(name, () => accounts.disconnect(account.id)),
				move:
					serverSyncs && onServer(account.kind)
						? {
								label: t("cloud.move", { name }),
								run: () => void accounts.move(account.id, cloud),
							}
						: null,
			};
		}),
		offers: offers("accounts.add", "device", (kind) => accounts.available(kind)),
		server: serverSyncs
			? {
					accounts: hosted.accounts.map((account) => {
						const name = t("cloud.name", { name: nameOf(account, hosted.accounts) });
						return {
							id: account.id,
							name,
							note: note(account.status),
							receive: account.receive,
							send: account.send,
							setDirection: (key, on) => void cloud.change(account.id, { [key]: on }),
							remove: () => void confirmRemoval(name, () => cloud.disconnect(account.id)),
							move: null,
						};
					}),
					offers: offers("cloud.add", "server", onServer).filter((offer) => offer.add !== null),
					error: hosted.error === null ? null : i18n.text(hosted.error),
					busy: hosted.busy,
					syncNow: () => void cloud.syncNow(),
				}
			: null,
		failure: failed === null ? null : t("accounts.failed", { name: t(`provider.${failed}`) }),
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

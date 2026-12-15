import { PROVIDER_KINDS, type ProviderKind } from "@atd/core";
import { useEffect } from "react";
import type { AccountStatus } from "../accounts/account-sync";
import type { MessageKey } from "../i18n/en-us";
import { useAccountController, type AccountFailure } from "./account-host";
import { useConfirm } from "./confirm";
import { useContainer } from "./container-context";
import { useObservable } from "./hooks";
import { MCP_PORT, MCP_URL } from "../mcp/mcp-endpoint";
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
	readonly reconnect: AccountAction | null;
}

export interface DeviceAccount extends LinkedAccount {
	readonly intervalMinutes: number;
	readonly syncing: boolean;
	readonly setInterval: (minutes: number) => void;
	readonly syncNow: () => void;
}

export interface AccountOffer {
	readonly id: string;
	readonly kind: ProviderKind;
	readonly label: string;
	readonly note: string | null;
	readonly add: (() => void) | null;
}

export interface ServerAccountsState {
	readonly accounts: readonly LinkedAccount[];
	readonly offers: readonly AccountOffer[];
	readonly note: string | null;
	readonly error: string | null;
	readonly busy: boolean;
	readonly syncNow: () => void;
}

export interface WaitingAccount {
	readonly id: string;
	readonly name: string;
	readonly note: string;
	readonly move: AccountAction | null;
	readonly remove: () => void;
}

export interface DeviceSettingsState {
	readonly home: "device";
	readonly accounts: readonly DeviceAccount[];
	readonly offers: readonly AccountOffer[];
	readonly failure: string | null;
}

export interface ServerSettingsState {
	readonly home: "server";
	readonly intro: string;
	readonly server: ServerAccountsState | null;
	readonly waiting: readonly WaitingAccount[];
	readonly failure: string | null;
}

export type AccountSettingsState = DeviceSettingsState | ServerSettingsState;

const FAILURES: Readonly<Record<AccountFailure["outcome"], MessageKey>> = {
	failed: "accounts.failed",
	otherAccount: "accounts.otherAccount",
};

const STATUS_NOTES: Readonly<Record<AccountStatus, MessageKey | null>> = {
	idle: null,
	syncing: null,
	failed: "accounts.syncFailed",
	signInRequired: "accounts.signInAgain",
};

export function useAccountSettings(): AccountSettingsState {
	const { config, settings, registry, accounts, serverAccounts, linking, cloud, platform } =
		useContainer();
	const i18n = useI18n();
	const { t } = i18n;
	const confirm = useConfirm();
	const controller = useAccountController();
	const linked = useObservable(registry);
	const statuses = useObservable(accounts);
	const hosted = useObservable(cloud);
	const { failure } = useObservable(controller);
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
	const note = (status: AccountStatus, name: string, canReconnect: boolean) => {
		if (status === "signInRequired" && !canReconnect) {
			return t("accounts.signInElsewhere");
		}
		const key = STATUS_NOTES[status];
		return key === null ? null : t(key, { name });
	};
	const reconnecting = (
		status: AccountStatus,
		name: string,
		kind: ProviderKind,
		accountId: string,
	): AccountAction | null =>
		status === "signInRequired" && linking.available(kind)
			? {
					label: t("accounts.reconnect", { name }),
					run: () => controller.begin({ kind, accountId }),
				}
			: null;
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
	const offers = (label: "accounts.add" | "cloud.add"): AccountOffer[] =>
		PROVIDER_KINDS.map((kind) => {
			const name = t(`provider.${kind}`);
			const available = linking.available(kind);
			return {
				id: kind,
				kind,
				label: t(label, { name }),
				note: available ? null : t("accounts.unavailable", { name }),
				add: available ? () => controller.begin({ kind }) : null,
			};
		});
	const failed =
		failure === null ? null : t(FAILURES[failure.outcome], { name: t(`provider.${failure.kind}`) });
	if (!config.hosted) {
		return {
			home: "device",
			accounts: linked.map((account) => {
				const name = nameOf(account, linked);
				const status = statuses[account.id] ?? "idle";
				const reconnect = reconnecting(status, name, account.kind, account.id);
				return {
					id: account.id,
					name,
					note: note(status, name, reconnect !== null),
					reconnect,
					receive: account.receive,
					send: account.send,
					setDirection: (key, on) => void registry.change(account.id, { [key]: on }),
					intervalMinutes: account.intervalMinutes ?? defaultMinutes,
					syncing: status === "syncing",
					setInterval: (minutes) => void registry.change(account.id, { intervalMinutes: minutes }),
					syncNow: () => void accounts.syncNow(account.id),
					remove: () => void confirmRemoval(name, () => accounts.disconnect(account.id)),
				};
			}),
			offers: offers("accounts.add"),
			failure: failed,
		};
	}
	const expectedOffers = (): AccountOffer[] =>
		hosted.expected
			.filter(({ kind }) => linking.available(kind))
			.map(({ kind, upn }, index) => ({
				id: `expected${index}`,
				kind,
				label: t("cloud.addExpected", { name: t(`provider.${kind}`), upn }),
				note: null,
				add: () => controller.begin({ kind, upn }),
			}));
	const waitingNote = (kind: ProviderKind): MessageKey => {
		if (!serverAccounts.syncs) {
			return "accounts.unsynced";
		}
		if (serverAccounts.accepts(kind)) {
			return "accounts.waiting";
		}
		return linking.available(kind) ? "accounts.waitingSignIn" : "accounts.waitingElsewhere";
	};
	return {
		home: "server",
		intro: t(serverAccounts.syncs ? "cloud.intro" : "cloud.unavailable"),
		server: serverAccounts.syncs
			? {
					accounts: hosted.accounts.map((account) => {
						const name = t("cloud.name", { name: nameOf(account, hosted.accounts) });
						const reconnect = reconnecting(account.status, name, account.kind, account.id);
						return {
							id: account.id,
							name,
							note: note(account.status, name, reconnect !== null),
							reconnect,
							receive: account.receive,
							send: account.send,
							setDirection: (key, on) => void cloud.change(account.id, { [key]: on }),
							remove: () => void confirmRemoval(name, () => cloud.disconnect(account.id)),
						};
					}),
					offers: [
						...expectedOffers(),
						...offers("cloud.add").filter((offer) => offer.add !== null),
					],
					note:
						platform === "web" && !linking.available("microsoft")
							? t("cloud.microsoftElsewhere")
							: null,
					error: hosted.error === null ? null : i18n.text(hosted.error),
					busy: hosted.busy,
					syncNow: () => void cloud.syncNow(),
				}
			: null,
		waiting: linked.map((account) => {
			const name = nameOf(account, linked);
			return {
				id: account.id,
				name,
				note: t(waitingNote(account.kind)),
				move: serverAccounts.accepts(account.kind)
					? {
							label: t("cloud.move", { name }),
							run: () => void serverAccounts.move(account.id),
						}
					: null,
				remove: () => void confirmRemoval(name, () => accounts.disconnect(account.id)),
			};
		}),
		failure: failed,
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

export interface McpSettingsState {
	readonly serverAddress: string | null;
	readonly enabled: boolean;
	readonly setEnabled: (enabled: boolean) => void;
	readonly connection: {
		readonly url: string;
		readonly token: string;
		readonly reset: () => void;
	} | null;
	readonly failure: string | null;
}

export function useMcpSettings(): McpSettingsState | null {
	const { config, localMcp } = useContainer();
	const { t } = useI18n();
	const { enabled, status, token } = useObservable(localMcp);
	if (!localMcp.available) {
		return null;
	}
	return {
		serverAddress: config.hosted ? `${config.apiUrl}/mcp` : null,
		enabled,
		setEnabled: (next) => void localMcp.setEnabled(next),
		connection:
			enabled && token !== null
				? { url: MCP_URL, token, reset: () => void localMcp.resetToken() }
				: null,
		failure: status === "failed" ? t("mcp.failed", { port: String(MCP_PORT) }) : null,
	};
}

import { Task } from "../domain/task";
import type { I18n } from "../i18n/i18n";
import {
	LAYOUT_STYLES,
	OPTIONAL_LISTS,
	type AppSettings,
	type LayoutStyle,
} from "../state/app-settings";
import type { NativeSettingsModel, NativeSettingsRow } from "./native-settings";
import { STYLE_LABELS } from "./layout-labels";
import { menuMetrics } from "./menu-metrics";
import { rowMetrics } from "./row-metrics";
import type {
	AccountAction,
	AccountSettingsState,
	DeviceSettingsState,
	LinkedAccount,
	McpSettingsState,
	ServerSettingsState,
} from "./settings-state";

export interface NativeSettingsContext {
	readonly settings: AppSettings;
	readonly i18n: I18n;
	readonly today: string;
	readonly serverUrl: string;
	readonly connectServer: (() => void) | null;
	readonly accounts: AccountSettingsState;
	readonly account: AccountAction | null;
	readonly exportLists: (() => void) | null;
	readonly mcp: McpSettingsState | null;
}

interface Field {
	readonly row: NativeSettingsRow;
	readonly apply?: (value: string, key: string) => void;
	readonly owns?: (key: string) => boolean;
}

interface FieldSection {
	readonly key: string;
	readonly title: string;
	readonly fields: readonly Field[];
}

export class NativeSettingsForm {
	private readonly sections: readonly FieldSection[];

	constructor(context: NativeSettingsContext) {
		this.sections = [
			NativeSettingsForm.general(context),
			NativeSettingsForm.appearance(context),
			NativeSettingsForm.accounts(context),
			NativeSettingsForm.server(context),
			...NativeSettingsForm.mcp(context),
			NativeSettingsForm.lists(context),
			NativeSettingsForm.myDay(context),
			...NativeSettingsForm.export(context),
			...NativeSettingsForm.account(context),
		];
	}

	get model(): NativeSettingsModel {
		return {
			sections: this.sections.map(({ key, title, fields }) => ({
				key,
				title,
				rows: fields.map((field) => field.row),
			})),
		};
	}

	apply(key: string, value: string): void {
		this.sections
			.flatMap((section) => section.fields)
			.find(
				(field) =>
					(field.owns === undefined ? field.row.key === key : field.owns(key)) &&
					field.row.enabled !== false,
			)
			?.apply?.(value, key);
	}

	private static toggle(
		key: string,
		label: string,
		checked: boolean,
		change: (checked: boolean) => void,
		extra: Pick<NativeSettingsRow, "detail" | "enabled"> = {},
	): Field {
		return {
			row: { kind: "toggle", key, label, value: String(checked), ...extra },
			apply: (value) => change(value === "true"),
		};
	}

	private static style(
		{ t }: I18n,
		key: string,
		label: "settings.taskStyle" | "settings.menuStyle",
		value: LayoutStyle,
		change: (style: LayoutStyle) => void,
	): Field {
		return {
			row: {
				kind: "choice",
				key,
				label: t(label),
				value,
				options: LAYOUT_STYLES.map((style) => ({ value: style, label: t(STYLE_LABELS[style]) })),
			},
			apply: (entered) => change(entered === "compact" ? "compact" : "cozy"),
		};
	}

	private static general({ settings, i18n }: NativeSettingsContext): FieldSection {
		const { t } = i18n;
		const { completionSound, confirmDelete } = settings.get();
		return {
			key: "general",
			title: t("settings.general"),
			fields: [
				NativeSettingsForm.toggle(
					"completionSound",
					t("settings.completionSound"),
					completionSound,
					(on) => settings.change({ completionSound: on }),
				),
				NativeSettingsForm.toggle(
					"confirmDelete",
					t("settings.confirmDelete"),
					confirmDelete,
					(on) => settings.change({ confirmDelete: on }),
				),
			],
		};
	}

	private static appearance({ settings, i18n, today }: NativeSettingsContext): FieldSection {
		const { t } = i18n;
		const { rowStyle, menuStyle, addTaskPosition } = settings.get();
		const preview = Task.create("settings-preview", t("settings.previewTask"), "");
		return {
			key: "appearance",
			title: t("settings.appearance"),
			fields: [
				NativeSettingsForm.style(i18n, "rowStyle", "settings.taskStyle", rowStyle, (next) =>
					settings.change({ rowStyle: next }),
				),
				{
					row: {
						kind: "preview",
						key: "preview",
						label: preview.title,
						detail: [t("view.tasks"), i18n.dueLabel(today, today)].join(" · "),
						height: rowMetrics(rowStyle).height,
					},
				},
				NativeSettingsForm.style(i18n, "menuStyle", "settings.menuStyle", menuStyle, (next) =>
					settings.change({ menuStyle: next }),
				),
				{
					row: {
						kind: "menuPreview",
						key: "menuPreview",
						label: t("view.myDay"),
						value: menuStyle,
						height: menuMetrics(menuStyle, "macos").rowHeight,
					},
				},
				{
					row: {
						kind: "choice",
						key: "addTaskPosition",
						label: t("settings.addPosition"),
						value: addTaskPosition,
						options: [
							{ value: "top", label: t("settings.top") },
							{ value: "bottom", label: t("settings.bottom") },
						],
					},
					apply: (value) =>
						settings.change({ addTaskPosition: value === "bottom" ? "bottom" : "top" }),
				},
			],
		};
	}

	private static accounts({ i18n, accounts }: NativeSettingsContext): FieldSection {
		return {
			key: "accounts",
			title: i18n.t("settings.accounts"),
			fields: [
				...(accounts.home === "device"
					? NativeSettingsForm.deviceAccounts(i18n, accounts)
					: NativeSettingsForm.serverAccounts(i18n, accounts)),
				...(accounts.failure === null
					? []
					: [NativeSettingsForm.note("accounts.failure", accounts.failure)]),
			],
		};
	}

	private static note(key: string, label: string): Field {
		return { row: { kind: "note", key, label } };
	}

	private static action(key: string, label: string, run: () => void): Field {
		return { row: { kind: "action", key, label }, apply: () => run() };
	}

	private static deviceAccounts({ t }: I18n, state: DeviceSettingsState): Field[] {
		const list: Field = {
			row: {
				kind: "accounts",
				key: "accounts",
				label: t("accounts.list"),
				detail: t("accounts.empty"),
				accounts: state.accounts.map((account) => ({
					id: account.id,
					title: account.name,
					detail: account.note,
					receiveLabel: t("accounts.receive", { name: account.name }),
					sendLabel: t("accounts.send", { name: account.name }),
					reconnectLabel: account.reconnect?.label ?? null,
					receive: account.receive,
					send: account.send,
					intervalMinutes: account.intervalMinutes,
					syncing: account.syncing,
				})),
				offers: state.offers.map((offer) => ({
					kind: offer.kind,
					label: offer.label,
					note: offer.add === null ? offer.note : null,
				})),
				strings: {
					add: t("accounts.addAccount"),
					remove: t("accounts.removeAccount"),
					every: t("settings.syncEvery"),
					minutes: t("settings.syncMinutes"),
					syncNow: t("accounts.syncNow"),
					syncing: t("accounts.syncing"),
				},
			},
			owns: (key) => key.startsWith("accounts."),
			apply: (value, key) => NativeSettingsForm.accountChange(state, key, value),
		};
		return [NativeSettingsForm.note("accounts.intro", t("accounts.intro")), list];
	}

	private static serverAccounts({ t }: I18n, state: ServerSettingsState): Field[] {
		const { intro, server, waiting } = state;
		const note = (key: string, label: string) => NativeSettingsForm.note(key, label);
		const action = (key: string, label: string, run: () => void) =>
			NativeSettingsForm.action(key, label, run);
		const removal = (key: string, name: string, remove: () => void) =>
			action(`${key}.remove`, t("accounts.remove", { name }), remove);
		const entries = (listed: readonly LinkedAccount[]) =>
			listed.flatMap((account) => {
				const key = `account.${account.id}`;
				return [
					note(`${key}.name`, account.name),
					...(account.note === null ? [] : [note(`${key}.note`, account.note)]),
					NativeSettingsForm.toggle(
						`${key}.receive`,
						t("accounts.receive", { name: account.name }),
						account.receive,
						(on) => account.setDirection("receive", on),
					),
					NativeSettingsForm.toggle(
						`${key}.send`,
						t("accounts.send", { name: account.name }),
						account.send,
						(on) => account.setDirection("send", on),
					),
					...(account.reconnect === null
						? []
						: [action(`${key}.reconnect`, account.reconnect.label, account.reconnect.run)]),
					removal(key, account.name, account.remove),
				];
			});
		const hosted =
			server === null
				? []
				: [
						...entries(server.accounts),
						...(server.accounts.length === 0
							? []
							: [action("cloud.sync", t("cloud.syncNow"), server.syncNow)]),
						...server.offers.map((offer) =>
							action(`cloud.add.${offer.id}`, offer.label, offer.add!),
						),
						...(server.note === null ? [] : [note("cloud.note", server.note)]),
						...(server.error === null ? [] : [note("cloud.error", server.error)]),
					];
		return [
			note("cloud.intro", intro),
			...hosted,
			...waiting.flatMap((account) => {
				const key = `waiting.${account.id}`;
				return [
					note(`${key}.name`, account.name),
					note(`${key}.note`, account.note),
					...(account.move === null
						? []
						: [action(`${key}.move`, account.move.label, account.move.run)]),
					removal(key, account.name, account.remove),
				];
			}),
		];
	}

	private static accountChange(accounts: DeviceSettingsState, key: string, value: string): void {
		const [, action, id = ""] = key.split(".");
		const account = accounts.accounts.find((candidate) => candidate.id === id);
		if (action === "add") {
			accounts.offers.find((offer) => offer.kind === id)?.add?.();
		} else if (account === undefined) {
			return;
		} else if (action === "remove") {
			account.remove();
		} else if (action === "sync") {
			account.syncNow();
		} else if (action === "reconnect") {
			account.reconnect?.run();
		} else if (action === "receive" || action === "send") {
			account.setDirection(action, value === "true");
		} else if (action === "interval") {
			const minutes = Number.parseInt(value, 10);
			if (!Number.isNaN(minutes)) {
				account.setInterval(minutes);
			}
		}
	}

	private static server({
		i18n,
		serverUrl,
		settings,
		connectServer,
	}: NativeSettingsContext): FieldSection {
		const { server } = settings.get();
		if (connectServer !== null) {
			return {
				key: "server",
				title: i18n.t("settings.server"),
				fields: [
					{ row: { kind: "note", key: "server.device", label: i18n.t("settings.deviceOnly") } },
					{
						row: { kind: "action", key: "server.connect", label: i18n.t("settings.connectServer") },
						apply: () => connectServer(),
					},
				],
			};
		}
		return {
			key: "server",
			title: i18n.t("settings.server"),
			fields: [
				{
					row: {
						kind: "text",
						key: "serverUrl",
						label: i18n.t("settings.serverUrl"),
						value: serverUrl,
						enabled: false,
					},
				},
				NativeSettingsForm.toggle(
					"server.receive",
					i18n.t("settings.serverReceive"),
					server.receive,
					(receive) => settings.changeServer({ receive }),
				),
				NativeSettingsForm.toggle(
					"server.send",
					i18n.t("settings.serverSend"),
					server.send,
					(send) => settings.changeServer({ send }),
				),
			],
		};
	}

	private static mcp({ i18n, mcp }: NativeSettingsContext): FieldSection[] {
		if (mcp === null) {
			return [];
		}
		const { t } = i18n;
		const { serverAddress, enabled, setEnabled, connection, failure } = mcp;
		const text = (key: string, label: string, value: string): Field => ({
			row: { kind: "text", key, label, value },
		});
		return [
			{
				key: "mcp",
				title: t("settings.mcp"),
				fields: [
					...(serverAddress === null
						? []
						: [
								NativeSettingsForm.note("mcp.useServer", t("mcp.useServer")),
								text("mcp.serverAddress", t("mcp.serverAddress"), serverAddress),
							]),
					NativeSettingsForm.note("mcp.intro", t("mcp.intro")),
					NativeSettingsForm.toggle("mcp.enable", t("mcp.enable"), enabled, setEnabled),
					...(connection === null
						? []
						: [
								text("mcp.address", t("mcp.address"), connection.url),
								text("mcp.token", t("mcp.token"), connection.token),
								{
									row: { kind: "command" as const, key: "mcp.newToken", label: t("mcp.newToken") },
									apply: () => connection.reset(),
								},
							]),
					...(failure === null ? [] : [NativeSettingsForm.note("mcp.failure", failure)]),
				],
			},
		];
	}

	private static lists({ settings, i18n }: NativeSettingsContext): FieldSection {
		const { t } = i18n;
		const { lists } = settings.get();
		return {
			key: "lists",
			title: t("settings.lists"),
			fields: [
				{ row: { kind: "note", key: "lists.note", label: t("settings.showLists") } },
				...OPTIONAL_LISTS.map((list) =>
					NativeSettingsForm.toggle(`list.${list}`, t(`view.${list}`), lists[list], (shown) =>
						settings.showList(list, shown),
					),
				),
			],
		};
	}

	private static myDay({ settings, i18n }: NativeSettingsContext): FieldSection {
		const { t } = i18n;
		const { myDay } = settings.get();
		return {
			key: "myDay",
			title: t("settings.myDay"),
			fields: [
				NativeSettingsForm.toggle(
					"myDay.yesterday",
					t("settings.yesterday"),
					myDay.yesterday,
					(yesterday) => settings.changeMyDay({ yesterday }),
					{ detail: t("settings.yesterdayHint") },
				),
				NativeSettingsForm.toggle(
					"myDay.dueToday",
					t("settings.dueToday"),
					myDay.dueToday,
					(dueToday) => settings.changeMyDay({ dueToday }),
				),
			],
		};
	}

	private static export({ i18n, exportLists }: NativeSettingsContext): FieldSection[] {
		if (exportLists === null) {
			return [];
		}
		return [
			{
				key: "export",
				title: i18n.t("settings.export"),
				fields: [
					{
						row: { kind: "action", key: "export", label: i18n.t("settings.exportLists") },
						apply: () => exportLists(),
					},
				],
			},
		];
	}

	private static account({ account }: NativeSettingsContext): FieldSection[] {
		if (account === null) {
			return [];
		}
		return [
			{
				key: "account",
				title: "",
				fields: [
					{
						row: { kind: "button", key: "account", label: account.label },
						apply: () => account.run(),
					},
				],
			},
		];
	}
}

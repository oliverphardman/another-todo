import { View } from "react-native";
import { useI18n } from "../i18n/i18n-context";
import { LAYOUT_STYLES, OPTIONAL_LISTS } from "../state/app-settings";
import { AppText } from "./app-text";
import { useContainer } from "./container-context";
import { useExportActions } from "./export-host";
import { useObservable } from "./hooks";
import { STYLE_LABELS } from "./layout-labels";
import { MenuPreview } from "./menu-preview";
import { PressableSurface } from "./pressable-surface";
import { RowPreview } from "./row-preview";
import { AccountList } from "./account-list";
import { Checkbox, Choice, SettingsSection } from "./settings-controls";
import {
	useAccountAction,
	useAccountSettings,
	useMcpSettings,
	type AccountOffer,
	type LinkedAccount,
	type ServerSettingsState,
	type WaitingAccount,
} from "./settings-state";
import { TextField } from "./text-field";
import { fontStyle } from "./typeface";
import { useTheme } from "./theme-context";

export function GeneralSection() {
	const { settings } = useContainer();
	const { t } = useI18n();
	const { completionSound, confirmDelete } = useObservable(settings);
	return (
		<SettingsSection title={t("settings.general")}>
			<Checkbox
				label={t("settings.completionSound")}
				checked={completionSound}
				onChange={(next) => settings.change({ completionSound: next })}
			/>
			<Checkbox
				label={t("settings.confirmDelete")}
				checked={confirmDelete}
				onChange={(next) => settings.change({ confirmDelete: next })}
			/>
		</SettingsSection>
	);
}

export function AppearanceSection() {
	const { settings } = useContainer();
	const { t } = useI18n();
	const { rowStyle, menuStyle, addTaskPosition } = useObservable(settings);
	const styles = LAYOUT_STYLES.map((value) => ({ value, label: t(STYLE_LABELS[value]) }));
	return (
		<SettingsSection title={t("settings.appearance")}>
			<Choice
				label={t("settings.taskStyle")}
				value={rowStyle}
				options={styles}
				onChange={(next) => settings.change({ rowStyle: next })}
			/>
			<View accessibilityLabel={t("settings.taskPreview")}>
				<RowPreview rowStyle={rowStyle} titles={[t("settings.previewTask")]} />
			</View>
			<Choice
				label={t("settings.menuStyle")}
				value={menuStyle}
				options={styles}
				onChange={(next) => settings.change({ menuStyle: next })}
			/>
			<View accessibilityLabel={t("settings.menuPreview")}>
				<MenuPreview menuStyle={menuStyle} />
			</View>
			<Choice
				label={t("settings.addPosition")}
				value={addTaskPosition}
				options={[
					{ value: "top", label: t("settings.top") },
					{ value: "bottom", label: t("settings.bottom") },
				]}
				onChange={(next) => settings.change({ addTaskPosition: next })}
			/>
		</SettingsSection>
	);
}

function SettingsButton({ label, onPress }: { label: string; onPress: () => void }) {
	const palette = useTheme();
	return (
		<PressableSurface
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			hoverColor={palette.surfaceHover}
			style={{
				alignSelf: "flex-start",
				marginTop: 6,
				paddingHorizontal: 16,
				paddingVertical: 8,
				borderRadius: 4,
				borderWidth: 1,
				borderColor: palette.border,
			}}
		>
			<AppText size={14} weight="600">
				{label}
			</AppText>
		</PressableSurface>
	);
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
	const palette = useTheme();
	return (
		<>
			<AppText size={14} style={{ marginBottom: 6 }}>
				{label}
			</AppText>
			<TextField
				accessibilityLabel={label}
				editable={false}
				value={value}
				style={
					{
						marginBottom: 6,
						paddingVertical: 8,
						paddingHorizontal: 10,
						borderRadius: 4,
						borderWidth: 1,
						borderColor: palette.border,
						backgroundColor: palette.surfaceHover,
						...fontStyle(),
						fontSize: 14,
						color: palette.textSecondary,
						outlineStyle: "none",
					} as object
				}
			/>
		</>
	);
}

function Note({ text }: { text: string }) {
	return (
		<AppText size={13} tone="secondary" style={{ marginTop: 4 }}>
			{text}
		</AppText>
	);
}

function AccountEntry({ account }: { account: LinkedAccount }) {
	const { t } = useI18n();
	return (
		<View accessibilityLabel={account.name} style={{ marginTop: 12 }}>
			<AppText size={14} weight="600">
				{account.name}
			</AppText>
			{account.note === null ? null : <Note text={account.note} />}
			<Checkbox
				label={t("accounts.receive", { name: account.name })}
				checked={account.receive}
				onChange={(on) => account.setDirection("receive", on)}
			/>
			<Checkbox
				label={t("accounts.send", { name: account.name })}
				checked={account.send}
				onChange={(on) => account.setDirection("send", on)}
			/>
			{account.reconnect === null ? null : (
				<SettingsButton label={account.reconnect.label} onPress={account.reconnect.run} />
			)}
			<SettingsButton
				label={t("accounts.remove", { name: account.name })}
				onPress={account.remove}
			/>
		</View>
	);
}

function Offers({ offers }: { offers: readonly AccountOffer[] }) {
	return (
		<>
			{offers.map((offer) => (
				<SettingsButton key={offer.id} label={offer.label} onPress={offer.add!} />
			))}
		</>
	);
}

function Failure({ text }: { text: string }) {
	return (
		<AppText accessibilityRole="alert" size={13} tone="danger" style={{ marginTop: 8 }}>
			{text}
		</AppText>
	);
}

function WaitingEntry({ account }: { account: WaitingAccount }) {
	const { t } = useI18n();
	return (
		<View accessibilityLabel={account.name} style={{ marginTop: 12 }}>
			<AppText size={14} weight="600">
				{account.name}
			</AppText>
			<Note text={account.note} />
			{account.move === null ? null : (
				<SettingsButton label={account.move.label} onPress={account.move.run} />
			)}
			<SettingsButton
				label={t("accounts.remove", { name: account.name })}
				onPress={account.remove}
			/>
		</View>
	);
}

function ServerAccounts({ state }: { state: ServerSettingsState }) {
	const { t } = useI18n();
	const { intro, server, waiting } = state;
	return (
		<>
			<Note text={intro} />
			{server === null ? null : (
				<>
					{server.accounts.map((account) => (
						<AccountEntry key={account.id} account={account} />
					))}
					{server.accounts.length === 0 ? null : (
						<SettingsButton label={t("cloud.syncNow")} onPress={server.syncNow} />
					)}
					<Offers offers={server.offers} />
					{server.note === null ? null : <Note text={server.note} />}
					{server.error === null ? null : <Failure text={server.error} />}
				</>
			)}
			{waiting.map((account) => (
				<WaitingEntry key={account.id} account={account} />
			))}
		</>
	);
}

export function AccountsSection() {
	const { t } = useI18n();
	const state = useAccountSettings();
	return (
		<SettingsSection title={t("settings.accounts")}>
			{state.home === "device" ? (
				<>
					<Note text={t("accounts.intro")} />
					<AccountList accounts={state.accounts} offers={state.offers} />
				</>
			) : (
				<ServerAccounts state={state} />
			)}
			{state.failure === null ? null : <Failure text={state.failure} />}
		</SettingsSection>
	);
}

export function ServerSection() {
	const { config, settings, server: controls } = useContainer();
	const { t } = useI18n();
	const { server } = useObservable(settings);
	if (!config.hosted) {
		return (
			<SettingsSection title={t("settings.server")}>
				<Note text={t("settings.deviceOnly")} />
				<SettingsButton
					label={t("settings.connectServer")}
					onPress={() => controls.connectServer()}
				/>
			</SettingsSection>
		);
	}
	return (
		<SettingsSection title={t("settings.server")}>
			<ReadOnlyField label={t("settings.serverUrl")} value={config.serverUrl} />
			<Checkbox
				label={t("settings.serverReceive")}
				checked={server.receive}
				onChange={(receive) => settings.changeServer({ receive })}
			/>
			<Checkbox
				label={t("settings.serverSend")}
				checked={server.send}
				onChange={(send) => settings.changeServer({ send })}
			/>
		</SettingsSection>
	);
}

export function McpSection() {
	const { t } = useI18n();
	const state = useMcpSettings();
	if (state === null) {
		return null;
	}
	const { serverAddress, enabled, setEnabled, connection, failure } = state;
	return (
		<SettingsSection title={t("settings.mcp")}>
			{serverAddress === null ? null : (
				<>
					<AppText size={14} weight="600" style={{ marginBottom: 6 }}>
						{t("mcp.useServer")}
					</AppText>
					<ReadOnlyField label={t("mcp.serverAddress")} value={serverAddress} />
				</>
			)}
			<Note text={t("mcp.intro")} />
			<Checkbox label={t("mcp.enable")} checked={enabled} onChange={setEnabled} />
			{connection === null ? null : (
				<>
					<ReadOnlyField label={t("mcp.address")} value={connection.url} />
					<ReadOnlyField label={t("mcp.token")} value={connection.token} />
					<SettingsButton label={t("mcp.newToken")} onPress={connection.reset} />
				</>
			)}
			{failure === null ? null : <Failure text={failure} />}
		</SettingsSection>
	);
}

export function ListsSection() {
	const { settings } = useContainer();
	const { t } = useI18n();
	const { lists } = useObservable(settings);
	return (
		<SettingsSection title={t("settings.lists")}>
			<AppText size={13} tone="secondary">
				{t("settings.showLists")}
			</AppText>
			{OPTIONAL_LISTS.map((list) => (
				<Checkbox
					key={list}
					label={t(`view.${list}`)}
					checked={lists[list]}
					onChange={(shown) => settings.showList(list, shown)}
				/>
			))}
		</SettingsSection>
	);
}

export function MyDaySection() {
	const { settings } = useContainer();
	const { t } = useI18n();
	const { myDay } = useObservable(settings);
	return (
		<SettingsSection title={t("settings.myDay")}>
			<Checkbox
				label={t("settings.yesterday")}
				hint={t("settings.yesterdayHint")}
				checked={myDay.yesterday}
				onChange={(yesterday) => settings.changeMyDay({ yesterday })}
			/>
			<Checkbox
				label={t("settings.dueToday")}
				checked={myDay.dueToday}
				onChange={(dueToday) => settings.changeMyDay({ dueToday })}
			/>
		</SettingsSection>
	);
}

export function ExportSection() {
	const { t } = useI18n();
	const palette = useTheme();
	const actions = useExportActions();
	if (actions === null) {
		return null;
	}
	return (
		<SettingsSection title={t("settings.export")}>
			<PressableSurface
				accessibilityRole="button"
				accessibilityLabel={t("settings.exportLists")}
				onPress={actions.exportLists}
				hoverColor={palette.surfaceHover}
				style={{
					alignSelf: "flex-start",
					paddingHorizontal: 16,
					paddingVertical: 8,
					borderRadius: 4,
					borderWidth: 1,
					borderColor: palette.border,
				}}
			>
				<AppText size={14} weight="600">
					{t("settings.exportLists")}
				</AppText>
			</PressableSurface>
		</SettingsSection>
	);
}

export function AccountSection() {
	const palette = useTheme();
	const action = useAccountAction();
	if (action === null) {
		return null;
	}
	return (
		<PressableSurface
			accessibilityRole="button"
			accessibilityLabel={action.label}
			onPress={action.run}
			style={{
				marginTop: 32,
				paddingVertical: 10,
				alignItems: "center",
				borderRadius: 4,
				borderWidth: 1,
				borderColor: palette.danger,
			}}
		>
			<AppText size={14} weight="600" tone="danger">
				{action.label}
			</AppText>
		</PressableSurface>
	);
}

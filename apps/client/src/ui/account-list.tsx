import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useI18n } from "../i18n/i18n-context";
import { AppText } from "./app-text";
import { PressableSurface } from "./pressable-surface";
import { Checkbox, NumberField } from "./settings-controls";
import type { AccountOffer, DeviceAccount } from "./settings-state";
import { useTheme } from "./theme-context";

interface ListButtonProps {
	readonly label: string;
	readonly glyph: string;
	readonly disabled: boolean;
	readonly onPress: () => void;
}

function ListButton({ label, glyph, disabled, onPress }: ListButtonProps) {
	const palette = useTheme();
	return (
		<PressableSurface
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			hoverColor={palette.surfaceHover}
			style={{
				width: 28,
				height: 24,
				alignItems: "center",
				justifyContent: "center",
				opacity: disabled ? 0.4 : 1,
			}}
		>
			<AppText size={16}>{glyph}</AppText>
		</PressableSurface>
	);
}

function AccountDetail({ account }: { account: DeviceAccount }) {
	const { t } = useI18n();
	const palette = useTheme();
	const label = account.syncing ? t("accounts.syncing") : t("accounts.syncNow");
	return (
		<View style={{ marginTop: 12 }}>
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
			<View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8 }}>
				<AppText size={14}>{t("settings.syncEvery")}</AppText>
				<NumberField
					label={t("settings.syncInterval")}
					value={account.intervalMinutes}
					onCommit={account.setInterval}
				/>
				<AppText size={14}>{t("settings.syncMinutes")}</AppText>
			</View>
			<PressableSurface
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ disabled: account.syncing, busy: account.syncing }}
				disabled={account.syncing}
				onPress={account.syncNow}
				style={{
					alignSelf: "flex-start",
					flexDirection: "row",
					alignItems: "center",
					paddingHorizontal: 16,
					paddingVertical: 7,
					borderRadius: 4,
					borderWidth: 1,
					borderColor: palette.border,
					opacity: account.syncing ? 0.7 : 1,
				}}
			>
				{account.syncing ? <ActivityIndicator size="small" style={{ marginRight: 8 }} /> : null}
				<AppText size={14}>{label}</AppText>
			</PressableSurface>
			{[account.reconnect, account.move].map((action) =>
				action === null ? null : (
					<PressableSurface
						key={action.label}
						accessibilityRole="button"
						accessibilityLabel={action.label}
						onPress={action.run}
						style={{ alignSelf: "flex-start", paddingVertical: 8 }}
					>
						<AppText size={14} weight="600">
							{action.label}
						</AppText>
					</PressableSurface>
				),
			)}
		</View>
	);
}

export interface AccountListProps {
	readonly accounts: readonly DeviceAccount[];
	readonly offers: readonly AccountOffer[];
}

export function AccountList({ accounts, offers }: AccountListProps) {
	const { t } = useI18n();
	const palette = useTheme();
	const [chosen, setChosen] = useState<string | null>(null);
	const [adding, setAdding] = useState(false);
	const selected = accounts.find((account) => account.id === chosen) ?? accounts[0] ?? null;
	return (
		<View style={{ marginTop: 12 }}>
			<View
				style={{
					borderWidth: 1,
					borderColor: palette.border,
					borderRadius: 4,
					overflow: "hidden",
				}}
			>
				<View
					accessibilityRole="list"
					accessibilityLabel={t("accounts.list")}
					style={{ minHeight: 88 }}
				>
					{accounts.length === 0 ? (
						<AppText size={13} tone="secondary" style={{ padding: 12 }}>
							{t("accounts.empty")}
						</AppText>
					) : (
						accounts.map((account) => {
							const active = account.id === selected?.id;
							return (
								<PressableSurface
									key={account.id}
									accessibilityRole="button"
									accessibilityLabel={account.name}
									accessibilityState={{ selected: active }}
									aria-selected={active}
									onPress={() => setChosen(account.id)}
									style={{
										paddingHorizontal: 12,
										paddingVertical: 8,
										backgroundColor: active ? palette.accentSoft : "transparent",
									}}
								>
									<AppText size={14} weight={active ? "600" : "400"}>
										{account.name}
									</AppText>
									{account.note === null ? null : (
										<AppText size={12} tone="secondary">
											{account.note}
										</AppText>
									)}
								</PressableSurface>
							);
						})
					)}
				</View>
				<View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: palette.border }}>
					<ListButton
						label={t("accounts.addAccount")}
						glyph="+"
						disabled={false}
						onPress={() => setAdding(!adding)}
					/>
					<ListButton
						label={t("accounts.removeAccount")}
						glyph="−"
						disabled={selected === null}
						onPress={() => selected?.remove()}
					/>
				</View>
			</View>
			{adding ? (
				<View accessibilityRole="menu" style={{ marginTop: 4 }}>
					{offers.map((offer) =>
						offer.add === null ? (
							<AppText key={offer.kind} size={13} tone="secondary" style={{ padding: 6 }}>
								{offer.note}
							</AppText>
						) : (
							<PressableSurface
								key={offer.kind}
								accessibilityRole="menuitem"
								accessibilityLabel={offer.label}
								onPress={() => {
									setAdding(false);
									offer.add!();
								}}
								style={{ paddingHorizontal: 12, paddingVertical: 8 }}
							>
								<AppText size={14}>{offer.label}</AppText>
							</PressableSurface>
						),
					)}
				</View>
			) : null}
			{selected === null ? null : <AccountDetail key={selected.id} account={selected} />}
		</View>
	);
}

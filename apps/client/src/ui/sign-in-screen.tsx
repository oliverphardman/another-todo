import { useState } from "react";
import type { IdentityProvider } from "../auth/authorization-server";
import { useI18n } from "../i18n/i18n-context";
import { AppText } from "./app-text";
import { BrandButton } from "./brand-button";
import { BrandIntro } from "./brand-intro";
import { CenteredScreen } from "./centered-screen";
import { useContainer } from "./container-context";
import { CredentialField } from "./credential-field";
import { useSignInAttempt } from "./sign-in-attempt";
import { SignInLink } from "./sign-in-link";

export interface SignInScreenProps {
	readonly providers: readonly IdentityProvider[];
}

export function SignInScreen({ providers }: SignInScreenProps) {
	const { auth, config, server } = useContainer();
	const { t } = useI18n();
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [creating, setCreating] = useState(false);
	const attempt = useSignInAttempt();
	const withPassword = config.authentication === "password";
	const submit = () =>
		attempt.run(
			() => auth.signInWithPassword({ username, password, ...(creating && { create: true }) }),
			creating ? "signIn.failed" : "signIn.invalid",
		);
	const enter = (provider?: IdentityProvider) =>
		attempt.run(() => auth.signIn(provider), "signIn.failed");
	const prompt = creating ? t("signIn.createPrompt") : t("signIn.prompt");
	const action = creating ? t("signIn.create") : t("signIn.button");
	const toggle = () => {
		attempt.clear();
		setCreating(!creating);
	};
	return (
		<CenteredScreen>
			<BrandIntro animate={false}>
				<AppText tone="onAccent" style={{ marginBottom: 4, textAlign: "center" }}>
					{withPassword ? prompt : t("app.tagline")}
				</AppText>
				{withPassword ? (
					<>
						<CredentialField
							label={t("signIn.username")}
							placeholder={t("signIn.username")}
							value={username}
							onChange={setUsername}
							autoFocus
						/>
						<CredentialField
							label={t("signIn.password")}
							placeholder={t("signIn.password")}
							value={password}
							onChange={setPassword}
							onSubmit={submit}
							secure
						/>
					</>
				) : null}
				{attempt.failure === null ? null : (
					<AppText accessibilityRole="alert" tone="onAccent" style={{ marginTop: 12 }}>
						{attempt.failure}
					</AppText>
				)}
				<BrandButton label={action} onPress={() => (withPassword ? submit() : enter())} />
				{providers.map((provider) => (
					<BrandButton
						key={provider}
						label={t("signIn.provider", { provider })}
						onPress={() => enter(provider)}
					/>
				))}
				{withPassword && config.registration ? (
					<SignInLink
						label={creating ? t("signIn.existing") : t("signIn.create")}
						onPress={toggle}
					/>
				) : null}
				{server.enforced ? null : (
					<SignInLink label={t("server.change")} onPress={() => void server.change()} />
				)}
			</BrandIntro>
		</CenteredScreen>
	);
}

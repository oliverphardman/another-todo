import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasswordAuthorizationServer } from "../src/auth/password-authorization-server";
import { RegistrationClosedError, RegistrationRefusedError } from "../src/auth/sign-in-errors";
import { AuthorizedHttp } from "../src/api/authorized-http";
import { HttpCloudAccountGateway } from "../src/cloud/http-cloud-account-gateway";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { FakeBrowserSession } from "./support/fake-browser-session";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";
import { renderApp, type RenderOptions } from "./support/render-app";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
});

const press = async (element: HTMLElement) => {
	await act(async () => {
		fireEvent.click(element);
	});
};

async function start(options: RenderOptions) {
	const app = await renderApp(options);
	stop = app.stop;
	return app;
}

async function signInScreen(registration: boolean) {
	return start({
		signedIn: false,
		providers: ["Google"],
		config: { authentication: "password", registration },
	});
}

function passwordServer(reply: Response, browser = new FakeBrowserSession()) {
	const calls: string[] = [];
	const server = new PasswordAuthorizationServer({
		apiUrl: "https://api.test",
		now: () => 0,
		browser,
		fetcher: async (url, init) => {
			calls.push(`${url} ${String(init?.body)}`);
			return reply;
		},
	});
	return { server, calls, browser };
}

const credentials = { username: "new", password: "long-enough", create: true };

describe("creating an account", () => {
	it("registers with the server instead of signing in", async () => {
		const { server, calls } = passwordServer(
			new Response(JSON.stringify({ accessToken: "t", expiresIn: 60 }), { status: 201 }),
		);
		expect((await server.authorize(undefined, credentials))?.accessToken).toBe("t");
		expect(calls).toEqual([
			'https://api.test/auth/register {"username":"new","password":"long-enough"}',
		]);
	});

	it.each([
		['{"error":"new already exists"}', "new already exists"],
		["not json", ""],
	])("passes on why the server refused (%s)", async (body, message) => {
		const { server } = passwordServer(new Response(body, { status: 400 }));
		await expect(server.authorize(undefined, credentials)).rejects.toEqual(
			new RegistrationRefusedError(message),
		);
	});

	it("recognizes a provider sign-in the server will not register", async () => {
		const browser = new FakeBrowserSession();
		browser.fragment = "error=registration_closed";
		const { server } = passwordServer(new Response("{}"), browser);
		await expect(server.authorize("Google")).rejects.toBeInstanceOf(RegistrationClosedError);
	});

	it("is offered only where the server allows it", async () => {
		await signInScreen(false);
		expect(screen.queryByLabelText("Create account")).toBeNull();
	});

	it("switches between signing in and creating an account", async () => {
		const app = await signInScreen(true);
		const submitted = vi.spyOn(app.authorizationServer, "authorize");
		await press(screen.getByLabelText("Create account"));
		screen.getByText("Choose a username and password");
		fireEvent.change(screen.getByLabelText("Username"), { target: { value: "new" } });
		fireEvent.change(screen.getByLabelText("Password"), { target: { value: "long-enough" } });
		submitted.mockRejectedValueOnce(new RegistrationRefusedError("new already exists"));
		await press(screen.getByLabelText("Create account"));
		expect(screen.getByRole("alert").textContent).toBe("new already exists");
		await press(screen.getByLabelText("I already have an account"));
		expect(screen.queryByRole("alert")).toBeNull();
		screen.getByText("Enter your username and password");
		await press(screen.getByLabelText("Create account"));
		submitted.mockRejectedValueOnce(new RegistrationRefusedError(""));
		await press(screen.getByLabelText("Create account"));
		expect(screen.getByRole("alert").textContent).toBe("Sign-in did not work. Try again.");
		await press(screen.getByLabelText("Create account"));
		expect(submitted).toHaveBeenLastCalledWith(undefined, credentials);
		expect(app.container.auth.get()).toBe("signedIn");
	});

	it.each([
		[
			new RegistrationClosedError(),
			"This server does not accept new accounts. Ask its administrator.",
		],
		[new Error("blocked"), "Sign-in did not work. Try again."],
	])("explains a provider sign-in that failed with %s", async (error, text) => {
		const app = await signInScreen(false);
		vi.spyOn(app.authorizationServer, "authorize").mockRejectedValueOnce(error);
		await press(screen.getByLabelText("Continue with Google"));
		expect(screen.getByRole("alert").textContent).toBe(text);
	});
});

describe("accounts listed for a user", () => {
	const LABEL = "Add Google Tasks for me@gmail.com to the server";
	const expected = [{ kind: "google" as const, upn: "me@gmail.com" }];

	async function listed(options: RenderOptions = {}) {
		const gateway = new FakeCloudGateway();
		gateway.expected = [...expected, { kind: "microsoft", upn: "me@outlook.com" }];
		const browser = new FakeBrowserSession();
		await start({
			...options,
			config: { cloudSync: true, accountSignIn: ["google"] },
			cloudGateway: gateway,
			browser,
		});
		return { gateway, browser };
	}

	it("can be added with one press, preselecting the address", async () => {
		const { gateway, browser } = await listed({ platform: "web" });
		await press(screen.getByLabelText("Settings", { selector: "[role=button]" }));
		const settings = within(screen.getByRole("dialog", { name: "Settings" }));
		await vi.waitFor(() => settings.getByLabelText(LABEL));
		expect(settings.queryByLabelText(/me@outlook.com/)).toBeNull();
		gateway.expected = [];
		await press(settings.getByLabelText(LABEL));
		await vi.waitFor(() => expect(settings.queryByLabelText(LABEL)).toBeNull());
		expect(new URL(browser.visited[0]!).searchParams.get("login_hint")).toBe("me@gmail.com");
	});

	it("are offered in the macOS settings window too", async () => {
		const original = { bridge: NativeSettings.bridge, platform: Platform.OS };
		const models: NativeSettingsModel[] = [];
		let choose: (change: { key: string; value: string }) => void = () => undefined;
		Platform.OS = "macos";
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise((resolve) => (choose = resolve)),
		};
		const { browser } = await listed({
			platform: "macos",
			saved: { "atd.settings": JSON.stringify({ rowStyle: "cozy" }) },
		});
		await vi.waitFor(() => expect(JSON.stringify(models.at(-1))).toContain(LABEL));
		await act(async () => choose({ key: "cloud.add.expected0", value: "" }));
		await vi.waitFor(() => expect(browser.visited).toHaveLength(1));
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});

	it("are none on a server that does not list any", async () => {
		const gateway = new HttpCloudAccountGateway(
			new AuthorizedHttp(
				"https://api.test",
				{ getAccessToken: async () => "t" },
				async () => new Response('{"accounts":[]}'),
			),
		);
		expect(await gateway.list()).toEqual({ accounts: [], expected: [] });
	});
});

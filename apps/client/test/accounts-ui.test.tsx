import { act, cleanup, fireEvent, renderHook, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAccountController } from "../src/ui/account-host";
import { microsoftAccessToken } from "./support/fake-accounts";
import { renderApp } from "./support/render-app";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const app = await renderApp(options);
	stop = app.stop;
	return app;
}

const press = async (element: HTMLElement) => {
	await act(async () => {
		fireEvent.click(element);
	});
};

async function openSettings() {
	await press(screen.getByLabelText("Settings", { selector: "[role=button]" }));
	return within(screen.getByRole("dialog", { name: "Settings" }));
}

const checked = (element: HTMLElement) => element.getAttribute("aria-checked");

const tokenField = () => screen.getByLabelText("API token") as HTMLInputElement;

describe("accounts in settings", () => {
	it("adds a Todoist account from its API token", async () => {
		const app = await start();
		const settings = await openSettings();
		expect(settings.queryByLabelText("Minutes between syncs")).toBeNull();
		await press(settings.getByLabelText("Add Todoist"));
		await press(screen.getByLabelText("Connect"));
		fireEvent.keyDown(window, { key: "Enter" });
		expect(app.container.registry.get()).toEqual([]);
		fireEvent.change(tokenField(), { target: { value: "secret" } });
		await press(screen.getByLabelText("Connect"));
		await vi.waitFor(() => expect(settings.getByLabelText("Remove Todoist")).toBeTruthy());
		expect(screen.queryByLabelText("API token")).toBeNull();
	});

	it("submits or dismisses the token prompt from the keyboard, button or backdrop", async () => {
		const app = await start();
		const settings = await openSettings();
		const open = () => press(settings.getByLabelText("Add Todoist"));
		await open();
		await press(screen.getByLabelText("Close without adding"));
		expect(screen.queryByLabelText("API token")).toBeNull();
		await open();
		await press(screen.getAllByLabelText("Dismiss dialog").at(-1)!);
		expect(screen.queryByLabelText("API token")).toBeNull();
		await open();
		fireEvent.keyDown(tokenField(), { key: "Escape" });
		expect(screen.queryByLabelText("API token")).toBeNull();
		await open();
		fireEvent.change(tokenField(), { target: { value: "secret" } });
		await act(async () => {
			fireEvent.keyDown(tokenField(), { key: "Enter" });
		});
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
	});

	it("says when an account could not be connected", async () => {
		const app = await start();
		app.services.status = 401;
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Todoist"));
		fireEvent.change(tokenField(), { target: { value: "wrong" } });
		await press(screen.getByLabelText("Connect"));
		await vi.waitFor(() =>
			expect(settings.getByRole("alert").textContent).toBe(
				"Todoist could not be connected. Try again.",
			),
		);
	});

	it("numbers accounts of one kind and steers each on its own", async () => {
		const app = await start();
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Google Tasks"));
		await press(settings.getByLabelText("Add Google Tasks"));
		await vi.waitFor(() => expect(settings.getByLabelText("Remove Google Tasks (2)")).toBeTruthy());
		const send = () => settings.getByLabelText("Send tasks and updates to Google Tasks (1)");
		await press(send());
		await press(settings.getByLabelText("Receive tasks and updates from Google Tasks (2)"));
		await vi.waitFor(() => expect(checked(send())).toBe("false"));
		expect(
			app.container.registry.get().map(({ receive, send: sends }) => [receive, sends]),
		).toEqual([
			[true, false],
			[false, true],
		]);
	});

	it("takes a whole number of minutes between syncs", async () => {
		const app = await start();
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Google Tasks"));
		await vi.waitFor(() => settings.getByLabelText("Minutes between syncs"));
		const field = settings.getByLabelText("Minutes between syncs") as HTMLInputElement;
		const enter = (value: string) => {
			fireEvent.change(field, { target: { value } });
			fireEvent.keyDown(field, { key: "Enter" });
		};
		enter("1x5");
		expect(app.container.settings.get().sync.intervalMinutes).toBe(15);
		enter("");
		expect(field.value).toBe("15");
		fireEvent.change(field, { target: { value: "0" } });
		fireEvent.blur(field);
		expect(field.value).toBe("1");
		enter("99999");
		expect(field.value).toBe("1440");
	});

	it("removes an account only after asking", async () => {
		const app = await start();
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Google Tasks"));
		await vi.waitFor(() => settings.getByLabelText("Remove Google Tasks"));
		await press(settings.getByLabelText("Remove Google Tasks"));
		await press(screen.getByLabelText("Cancel"));
		expect(app.container.registry.get()).toHaveLength(1);
		await press(settings.getByLabelText("Remove Google Tasks"));
		await press(screen.getByLabelText("Remove account"));
		await vi.waitFor(() => expect(app.container.registry.get()).toEqual([]));
	});

	it("shows why an account is not syncing", async () => {
		const app = await start();
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Google Tasks"));
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		app.services.status = 401;
		await act(() => app.container.accounts.syncNow());
		await vi.waitFor(() =>
			settings.getByText("Sign-in has expired. Remove this account and add it again."),
		);
	});

	it("explains which accounts cannot be added here", async () => {
		await start({ config: { googleClientId: "" } });
		const settings = await openSettings();
		expect(settings.queryByLabelText("Add Google Tasks")).toBeNull();
		expect(
			settings.getByText(
				"Google Tasks cannot be added here. Try a desktop or mobile app, or set up a client ID.",
			),
		).toBeTruthy();
	});

	it("turns syncing with the server on and off in each direction", async () => {
		const app = await start();
		const settings = await openSettings();
		await press(settings.getByLabelText("Receive tasks and updates from the server"));
		await press(settings.getByLabelText("Send tasks and updates to the server"));
		expect(app.container.settings.get().server).toEqual({ receive: false, send: false });
	});

	it("connects nothing outside an app", async () => {
		const { result } = renderHook(() => useAccountController());
		result.current.begin("google");
		await vi.waitFor(() => expect(result.current.get().failed).toBe("google"));
		result.current.cancel();
		expect(result.current.get()).toEqual({ askingToken: false, failed: null });
	});

	it("accepts the token with Enter outside the field", async () => {
		const app = await start();
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Todoist"));
		fireEvent.change(tokenField(), { target: { value: "secret" } });
		await act(async () => {
			fireEvent.keyDown(window, { key: "Enter" });
		});
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
	});
});

describe("the Microsoft To Do offer", () => {
	const microsoft = { accessToken: microsoftAccessToken() };

	it("connects when accepted", async () => {
		const app = await start(microsoft);
		await vi.waitFor(() => screen.getByLabelText("Sync"));
		await press(screen.getByLabelText("Sync"));
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
	});

	it("is not repeated once declined", async () => {
		const app = await start(microsoft);
		await vi.waitFor(() => screen.getByLabelText("Not now"));
		await press(screen.getByLabelText("Not now"));
		expect(app.container.registry.get()).toEqual([]);
		expect(await app.dataStore.get("atd.msPrefs")).toBe("declined");
	});
});

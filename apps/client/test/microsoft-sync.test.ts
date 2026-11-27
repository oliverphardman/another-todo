import { AppSettings } from "../src/state/app-settings";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthenticationService } from "../src/auth/authentication-service";
import { TokenRepository } from "../src/auth/token-repository";
import { MicrosoftIdentity } from "../src/providers/microsoft/microsoft-identity";
import { MicrosoftSession } from "../src/providers/microsoft/microsoft-session";
import { LinkLedger } from "../src/sync/link-ledger";
import { ProviderMirror } from "../src/sync/provider-mirror";
import { FakeExternalProvider } from "./support/fake-external-provider";
import { MicrosoftSyncService } from "../src/providers/microsoft/microsoft-sync-service";
import { TodoStore } from "../src/state/todo-store";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalDatabase } from "../src/storage/local-database";
import {
	FakeAuthorizationServer,
	FixedClock,
	ManualConnectivity,
	RecordingSoundPlayer,
	SequenceIds,
} from "./support/fakes";
import { FakeMicrosoftAuthorizer, microsoftAccessToken } from "./support/fake-microsoft";

function serviceSetup(options: { token?: string; available?: boolean } = {}) {
	const database = new LocalDatabase(new MemoryKeyValueStore());
	const clock = new FixedClock();
	const ids = new SequenceIds();
	const store = new TodoStore(
		database,
		ids,
		clock,
		{ request: () => undefined },
		new RecordingSoundPlayer(),
		new AppSettings(new MemoryKeyValueStore()),
	);
	const remote = new FakeExternalProvider();
	const dataStore = new MemoryKeyValueStore();
	const tokenStore = new MemoryKeyValueStore();
	const authorizer = new FakeMicrosoftAuthorizer();
	authorizer.available = options.available ?? true;
	const server = new FakeAuthorizationServer();
	server.authorizeResult = {
		accessToken: options.token ?? microsoftAccessToken(),
		refreshToken: "r",
		expiresAt: Date.now() + 3_600_000,
	};
	const auth = new AuthenticationService(server, new TokenRepository(tokenStore), clock);
	const session = new MicrosoftSession(tokenStore, authorizer, clock);
	const connectivity = new ManualConnectivity();
	const settings = new AppSettings(new MemoryKeyValueStore());
	const mirror = new ProviderMirror(store, remote, new LinkLedger(dataStore, "links"), ids, clock);
	const refresh = vi.fn(async () => undefined);
	const service = new MicrosoftSyncService(
		auth,
		authorizer,
		session,
		mirror,
		dataStore,
		connectivity,
		settings,
		refresh,
	);
	return {
		service,
		auth,
		authorizer,
		remote,
		dataStore,
		connectivity,
		store,
		session,
		tokenStore,
		settings,
		refresh,
	};
}

describe("MicrosoftSyncService preferences", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	async function connected() {
		const setup = serviceSetup();
		await setup.auth.signIn();
		await setup.service.accept();
		setup.remote.calls.length = 0;
		return setup;
	}

	const runs = (calls: string[]) => calls.filter((call) => call === "lists.all").length;

	it("syncs as often as chosen", async () => {
		const { service, settings, remote } = await connected();
		settings.changeMicrosoft({ intervalMinutes: 5 });
		await vi.advanceTimersByTimeAsync(4 * 60_000);
		expect(runs(remote.calls)).toBe(0);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(runs(remote.calls)).toBe(1);
		service.stop();
		settings.changeMicrosoft({ intervalMinutes: 1 });
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(runs(remote.calls)).toBe(1);
	});

	it("syncs as soon as a direction changes and not at all with both off", async () => {
		const { service, settings, remote } = await connected();
		settings.changeMicrosoft({ send: false });
		await vi.advanceTimersByTimeAsync(0);
		expect(runs(remote.calls)).toBe(1);
		settings.changeMicrosoft({ receive: false });
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(runs(remote.calls)).toBe(1);
		service.stop();
	});

	it("turns both directions back on when connecting with neither", async () => {
		const setup = serviceSetup();
		await setup.auth.signIn();
		setup.settings.changeMicrosoft({ receive: false, send: false });
		await setup.service.accept();
		expect(setup.settings.get().microsoft).toMatchObject({ receive: true, send: true });
		setup.service.stop();
	});

	it("catches up with the server before each run, so it knows what is already linked", async () => {
		const { service, refresh, remote } = await connected();
		refresh.mockImplementationOnce(async () => {
			expect(remote.calls).toEqual([]);
		});
		await service.syncNow();
		expect(refresh).toHaveBeenCalled();
		expect(remote.calls[0]).toBe("identify");
		service.stop();
	});

	it("stays usable for a connected account whatever it signed in with", async () => {
		const { service } = await connected();
		expect(await service.eligibility()).toBe("eligible");
		service.stop();
	});
});

describe("MicrosoftSyncService", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	it("is unavailable where the authorizer is, and does nothing until signed in", async () => {
		const { service } = serviceSetup({ available: false });
		expect(service.get()).toBe("unavailable");
		await service.start();
		expect(service.get()).toBe("unavailable");
		expect(serviceSetup().service.get()).toBe("idle");
		const signedOut = serviceSetup();
		await signedOut.service.start();
		expect(signedOut.service.get()).toBe("idle");
	});

	it("offers syncing to Microsoft accounts that have not decided, but not to others", async () => {
		const microsoft = serviceSetup();
		await microsoft.auth.signIn();
		await microsoft.service.start();
		expect(microsoft.service.get()).toBe("offered");
		const other = serviceSetup({ token: microsoftAccessToken("Google_9") });
		await other.auth.signIn();
		await other.service.start();
		expect(other.service.get()).toBe("idle");
	});

	it("recognizes Microsoft accounts of both Cognito and self-hosted servers", () => {
		for (const username of ["Microsoft_abc", "microsoft_abc"]) {
			expect(MicrosoftIdentity.isMicrosoftAccount(microsoftAccessToken(username))).toBe(true);
		}
		const selfHosted = (sub: unknown) => `h.${btoa(JSON.stringify({ sub }))}.s`;
		expect(MicrosoftIdentity.isMicrosoftAccount(selfHosted("microsoft:123"))).toBe(true);
		expect(MicrosoftIdentity.isMicrosoftAccount(selfHosted("admin"))).toBe(false);
		expect(MicrosoftIdentity.isMicrosoftAccount(selfHosted(7))).toBe(false);
		expect(MicrosoftIdentity.isMicrosoftAccount("opaque")).toBe(false);
	});

	it("returns to idle when the Microsoft sign-in fails", async () => {
		const { service, auth, authorizer, dataStore } = serviceSetup();
		await auth.signIn();
		await service.start();
		vi.spyOn(authorizer, "authorize").mockRejectedValueOnce(new Error("refused"));
		await service.accept();
		expect(service.get()).toBe("idle");
		expect(await dataStore.get("atd.msPrefs")).toBeNull();
	});

	it("connects after consent, syncs, stores the decision and syncs again on a schedule", async () => {
		const { service, auth, remote, dataStore, authorizer } = serviceSetup();
		await auth.signIn();
		await service.start();
		await service.accept();
		expect(authorizer.authorizeCalls).toBe(1);
		expect(service.get()).toBe("connected");
		expect(await dataStore.get("atd.msPrefs")).toBe("enabled");
		const callsAfterConnect = remote.calls.length;
		await vi.advanceTimersByTimeAsync(120_000);
		expect(remote.calls.length).toBeGreaterThan(callsAfterConnect);
		service.stop();
		service.stop();
		const stopped = remote.calls.length;
		await vi.advanceTimersByTimeAsync(240_000);
		expect(remote.calls.length).toBe(stopped);
	});

	it("stays idle when the Microsoft sign-in is cancelled, and remembers a refusal", async () => {
		const cancelled = serviceSetup();
		cancelled.authorizer.result = null;
		await cancelled.auth.signIn();
		await cancelled.service.start();
		await cancelled.service.accept();
		expect(cancelled.service.get()).toBe("idle");
		const declined = serviceSetup();
		await declined.auth.signIn();
		await declined.service.start();
		await declined.service.decline();
		expect(declined.service.get()).toBe("idle");
		expect(await declined.dataStore.get("atd.msPrefs")).toBe("declined");
		const again = new MicrosoftSyncService(
			declined.auth,
			declined.authorizer,
			declined.session,
			new ProviderMirror(
				declined.store,
				declined.remote,
				new LinkLedger(declined.dataStore, "links"),
				new SequenceIds(),
				new FixedClock(),
			),
			declined.dataStore,
			declined.connectivity,
			new AppSettings(new MemoryKeyValueStore()),
			async () => undefined,
		);
		await again.start();
		expect(again.get()).toBe("idle");
	});

	it("resumes automatically when previously enabled, and reports failures without stopping", async () => {
		const first = serviceSetup();
		await first.auth.signIn();
		await first.service.start();
		await first.service.accept();
		first.service.stop();
		const resumed = new MicrosoftSyncService(
			first.auth,
			first.authorizer,
			new MicrosoftSession(first.tokenStore, first.authorizer, new FixedClock()),
			new ProviderMirror(
				first.store,
				first.remote,
				new LinkLedger(first.dataStore, "links"),
				new SequenceIds(),
				new FixedClock(),
			),
			first.dataStore,
			first.connectivity,
			new AppSettings(new MemoryKeyValueStore()),
			async () => undefined,
		);
		await resumed.start();
		expect(resumed.get()).toBe("connected");
		first.remote.failure = new Error("graph down");
		await resumed.syncNow();
		expect(resumed.get()).toBe("failed");
		expect(resumed.connected).toBe(true);
		first.remote.failure = null;
		await resumed.syncNow();
		expect(resumed.get()).toBe("connected");
		resumed.stop();
	});

	it("re-asks when enabled but the stored tokens are gone", async () => {
		const { service, auth, dataStore } = serviceSetup();
		await dataStore.set("atd.msPrefs", "enabled");
		await auth.signIn();
		await service.start();
		expect(service.get()).toBe("idle");
	});

	it("does not sync while offline, already syncing or not connected", async () => {
		const { service, auth, remote, connectivity } = serviceSetup();
		await service.syncNow();
		await auth.signIn();
		await service.start();
		await service.accept();
		remote.calls.length = 0;
		connectivity.setOnline(false);
		await service.syncNow();
		expect(remote.calls).toEqual([]);
		connectivity.setOnline(true);
		const slow = service.syncNow();
		await service.syncNow();
		await slow;
		service.stop();
	});

	it("disconnects, forgetting the session and links, and follows sign-in and sign-out", async () => {
		const { service, auth, dataStore, session } = serviceSetup();
		const unwatch = service.watch();
		await auth.signIn();
		await vi.advanceTimersByTimeAsync(10);
		expect(service.get()).toBe("offered");
		await service.accept();
		await service.disconnect();
		expect(service.get()).toBe("idle");
		expect(await dataStore.get("atd.msPrefs")).toBe("declined");
		await expect(session.accessToken()).rejects.toThrow();
		await auth.signOut();
		expect(service.get()).toBe("idle");
		unwatch();
		const unavailable = serviceSetup({ available: false });
		const stopWatching = unavailable.service.watch();
		await unavailable.auth.signIn();
		await auth.signOut();
		await unavailable.auth.signOut();
		expect(unavailable.service.get()).toBe("unavailable");
		stopWatching();
	});
});

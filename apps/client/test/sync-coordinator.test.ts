import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	AuthRequiredError,
	ProviderRejectedError,
	ProviderUnavailableError,
} from "../src/providers/errors";
import type { AuthStatus } from "../src/auth/authentication-service";
import { Observable } from "../src/state/observable";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalDatabase } from "../src/storage/local-database";
import { SyncCoordinator } from "../src/sync/sync-coordinator";
import { SyncEngine } from "../src/sync/sync-engine";
import { FixedClock, ManualConnectivity } from "./support/fakes";
import { InMemoryTodoProvider } from "./support/in-memory-todo-provider";

class StubAuth extends Observable<AuthStatus> {
	constructor(status: AuthStatus = "signedIn") {
		super(status);
	}

	setStatus(status: AuthStatus): void {
		this.set(status);
	}
}

function setup(online = true, status: AuthStatus = "signedIn") {
	const provider = new InMemoryTodoProvider();
	const connectivity = new ManualConnectivity(online);
	const clock = new FixedClock();
	const auth = new StubAuth(status);
	const coordinator = new SyncCoordinator(
		new SyncEngine(new LocalDatabase(new MemoryKeyValueStore()), provider),
		connectivity,
		clock,
		auth,
	);
	return { provider, connectivity, coordinator, clock, auth };
}

describe("SyncCoordinator", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("does not sync before a session exists, so startup cannot report an expired session", async () => {
		const { coordinator, provider } = setup(true, "loading");
		coordinator.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(provider.calls).toEqual([]);
		expect(coordinator.get().phase).toBe("idle");
		coordinator.stop();
	});

	it("syncs as soon as the session is restored or the user signs in", async () => {
		const { coordinator, provider, auth } = setup(true, "loading");
		coordinator.start();
		auth.setStatus("signedIn");
		await vi.advanceTimersByTimeAsync(0);
		expect(provider.calls).toContain("tasks.all");
		expect(coordinator.get().phase).toBe("idle");
		coordinator.stop();
	});

	it("clears the sync state when the user signs out", async () => {
		const { coordinator, provider, auth } = setup();
		provider.failure = new AuthRequiredError();
		coordinator.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(coordinator.get().phase).toBe("unauthorized");
		auth.setStatus("signedOut");
		expect(coordinator.get()).toEqual({ phase: "idle", lastSyncedAt: null, rejected: 0 });
		auth.setStatus("loading");
		expect(coordinator.get().phase).toBe("idle");
		coordinator.stop();
	});

	it("syncs on start and records the time", async () => {
		const { coordinator, provider, clock } = setup();
		coordinator.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(provider.calls).toContain("tasks.all");
		expect(coordinator.get()).toEqual({
			phase: "idle",
			lastSyncedAt: clock.now().toISOString(),
			rejected: 0,
		});
		coordinator.stop();
	});

	it("reports offline without calling the server", async () => {
		const { coordinator, provider } = setup(false);
		await coordinator.syncNow();
		expect(coordinator.get().phase).toBe("offline");
		expect(provider.calls).toEqual([]);
		coordinator.request();
		expect(coordinator.get().phase).toBe("offline");
	});

	it("syncs again when the connection returns and marks offline when it drops", async () => {
		const { coordinator, provider, connectivity } = setup();
		coordinator.start();
		await vi.advanceTimersByTimeAsync(0);
		provider.calls = [];
		connectivity.setOnline(false);
		expect(coordinator.get().phase).toBe("offline");
		connectivity.setOnline(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(provider.calls).toContain("tasks.all");
		expect(coordinator.get().phase).toBe("idle");
		coordinator.stop();
	});

	it("debounces requests", async () => {
		const { coordinator, provider } = setup();
		coordinator.request();
		coordinator.request();
		coordinator.request();
		await vi.advanceTimersByTimeAsync(300);
		expect(provider.calls.filter((call) => call === "tasks.all")).toHaveLength(1);
	});

	it("polls while online and skips polling while offline", async () => {
		const { coordinator, provider, connectivity } = setup();
		coordinator.start();
		await vi.advanceTimersByTimeAsync(0);
		provider.calls = [];
		await vi.advanceTimersByTimeAsync(60_000);
		expect(provider.calls).toContain("tasks.all");
		provider.calls = [];
		connectivity.setOnline(false);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(provider.calls).toEqual([]);
		coordinator.stop();
	});

	it("keeps the previous sync time when a sync fails", async () => {
		const { coordinator, provider } = setup();
		await coordinator.syncNow();
		const synced = coordinator.get().lastSyncedAt;
		provider.failure = new ProviderUnavailableError();
		await coordinator.syncNow();
		expect(coordinator.get()).toEqual({ phase: "offline", lastSyncedAt: synced, rejected: 0 });
	});

	it("counts changes the server refused until they are dismissed", async () => {
		const { coordinator, provider } = setup();
		const database = (coordinator as unknown as { engine: { database: LocalDatabase } }).engine
			.database;
		await database.apply((snapshot) => ({
			...snapshot,
			outbox: [{ kind: "deleteTask", opId: "d", taskId: "gone" }],
		}));
		provider.failOnce.set("tasks.delete:gone", new ProviderRejectedError("missing"));
		await coordinator.syncNow();
		expect(coordinator.get().rejected).toBe(1);
		coordinator.dismissRejected();
		expect(coordinator.get().rejected).toBe(0);
	});

	it("stops listening and clears timers", async () => {
		const { coordinator, connectivity } = setup();
		coordinator.start();
		coordinator.request();
		expect(connectivity.listenerCount).toBe(1);
		coordinator.stop();
		expect(connectivity.listenerCount).toBe(0);
		coordinator.stop();
	});

	it("restarts cleanly", async () => {
		const { coordinator, connectivity } = setup();
		coordinator.start();
		coordinator.start();
		expect(connectivity.listenerCount).toBe(1);
		coordinator.stop();
	});
});

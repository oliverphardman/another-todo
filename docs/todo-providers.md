# Todo providers

A provider is a service that holds tasks and lists. The client talks to each one through the `TodoProvider` interface. There are two today: the Another To Do API and Microsoft To Do. The goal is to let someone add several and have the client keep them in step.

| Diagram                                              | Shows                                         |
| ---------------------------------------------------- | --------------------------------------------- |
| [multi-provider.puml](multi-provider.puml)           | The architecture, including what is not built |
| [multi-provider-sync.puml](multi-provider-sync.puml) | How a provider is mirrored without duplicates |
| [todo-providers.puml](todo-providers.puml)           | The interfaces and classes                    |
| [offline-sync.puml](offline-sync.puml)               | Offline editing and the outbox                |

This is the client's interface. The API has its own [infrastructure providers](providers.puml) for databases, storage and authentication, which are unrelated.

## The local hub

The local database is the center. Providers never talk to each other: each one syncs with the local copy, and changes travel between providers through it.

| Role     | Provider                             | Synced by        | How                                                                                        |
| -------- | ------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------ |
| Primary  | Another To Do (a complete provider)  | `SyncEngine`     | Sends queued changes in order, then replaces the local copy with a pull                    |
| Mirrored | Microsoft To Do (and later services) | `ProviderMirror` | Compares both sides with the content they last agreed on, and copies each change across    |

UI code and `TodoStore` never call a provider, so editing works offline.

## Provider ids

Every task, list and group carries a `providers` map: provider id to the id that item has in that provider.

```json
"providers": {
	"a7d0a1c4-5b2e-4f7a-9c31-2e8b6d40f1aa": "5d1c0a52-0c3e-4a86-9f5e-6b1f0d9f2a11",
	"0e6c8d1f-7a2b-8c4d-9e1f-3a5b7c9d1e2f": "AQMkADAw/AQMkADAx"
}
```

- A provider id is a UUID that is the same on every device.
- Another To Do has a fixed one (`ANOTHER_TODO_PROVIDER_ID`). Its entry equals the item's own id, so the client adds it when reading and the server does not store it.
- A Microsoft account's id is derived from the id of its default list, so two accounts have different ids, and people who share a list do not overwrite each other's entries.
- The server stores the other entries. An update adds to or replaces entries and never removes one. An item may hold 20, with ids of up to 1024 characters.
- Copies (duplicating a list, or the next occurrence of a repeating task) start with an empty map.

A server says it stores the map with `providerLinks` in `GET /config`. The client sends no links to older servers, which would refuse them.

## The interfaces

They are defined in `apps/client/src/providers/todo-provider.ts`.

| Repository     | Every provider                                               | Complete providers also                                              |
| -------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| `tasks`        | `all()`, `create(task)`, `update(id, changes)`, `delete(id)` |                                                                      |
| `lists`        | `all()`, `create(list)`, `rename(id, name)`, `delete(id)`    | `move(id, position)`, `setGroup(id, groupId)`, `link(id, providers)` |
| `groups`       |                                                              | `all()`, `create(group)`, `rename(id, name)`, `delete(id)`           |
| `viewSettings` |                                                              | `all()`, `put(settings)`                                             |

A provider also has `identify()`, which returns its provider id, and `taskFields`, the task fields it can store. The primary provider must be complete.

Methods take and return the client's own data types. Nothing specific to a service, such as its URLs, status codes or response shapes, belongs in these signatures.

## Rules for a provider

- **Return the item's id from `create`.** Ids in calls and results are the provider's own. A provider that keeps the caller's ids returns them. One whose service assigns ids returns those.
- **Use the provider's ids for references.** A task's `listId` is the provider's list id, or `null` for its default place. The default list is not returned by `lists.all()`.
- **Reject unknown ids** with `ProviderRejectedError`.
- **Apply only the changes given.** In `tasks.update`, a field that is absent stays as it is, and `null` clears it.
- **Delete a list's tasks with the list.**
- **List only supported fields in `taskFields`.** The mirror compares and copies those and leaves the rest of the local task alone.
- **Return everything from `all()`.** A partial result, such as one page of many, looks like deletions.

A complete provider must also:

- **Keep the caller's ids and accept a repeated create**, because queued changes refer to those ids and are resent when a response is lost.
- **Ungroup lists when their group is deleted.**
- **Keep positions as given.** They are plain numbers and may be fractions.
- **Merge `providers`** on create, update and link.

## Mirroring

`ProviderMirror` keeps a `LinkLedger` on each device: for each remote item, the local item and the content both sides last agreed on.

| Situation                                      | Result                                       |
| ---------------------------------------------- | -------------------------------------------- |
| New on the provider                            | Imported                                     |
| New locally, with no entry for this provider   | Created on the provider, and the id recorded |
| Changed on one side                            | Copied to the other                          |
| Changed on both                                | The provider wins                            |
| In the ledger, deleted on one side             | Deleted on the other                         |
| Linked only by the map, and missing remotely   | Left alone: nothing is deleted or sent again |

Receiving and sending can each be turned off.

### How duplicates are avoided

1. The mirror syncs with the primary provider first, so it has the links other devices recorded.
2. A local item whose map names the remote item is adopted instead of imported.
3. An imported item's local id is derived from the provider id and the remote id, so two devices importing it create the same item.
4. A local item that already has an entry for the provider is never created there again, including after disconnecting and reconnecting.

Two cases can still make a copy:

- Two devices send the same new local item before either has received the other's link. Services such as Microsoft assign ids, so the second create cannot be recognized.
- With a server that does not store links, another device does not know an item was sent from here.

## Errors

A provider reports failures with the errors in `apps/client/src/providers/errors.ts`.

| Error                      | Meaning                       | Primary: sending a change                       | Primary: pulling    |
| -------------------------- | ----------------------------- | ----------------------------------------------- | ------------------- |
| `ProviderUnavailableError` | Temporary failure             | Keep the operation and stop until the next sync | Report offline      |
| `ProviderRejectedError`    | The change will never succeed | Drop the operation, count it and tell the user  | Report offline      |
| `AuthRequiredError`        | Sign-in is needed             | Keep the operation and report unauthorized      | Report unauthorized |

A mirror run stops at the first error, saves no ledger changes and tries again at the next interval. Links it had already recorded on items remain, so the next run does not repeat those creates.

Both existing providers map failures the same way:

| Failure                    | Provider error             |
| -------------------------- | -------------------------- |
| The service is unreachable | `ProviderUnavailableError` |
| 401                        | `AuthRequiredError`        |
| 408, 429 and 5xx           | `ProviderUnavailableError` |
| Other 4xx                  | `ProviderRejectedError`    |

If a delete succeeds on the primary provider but its response is lost, the retry is rejected and the user is told that a change was refused.

## Adding a provider

1. Create `apps/client/src/providers/<name>/`.
2. Implement `TodoProvider`. Translate the service's failures inside this folder.
3. Add it to `apps/client/test/todo-provider-contract.test.ts`, backed by a fake of the service. Every provider must pass that suite.
4. Test what the suite does not cover. Client coverage must stay at 100%.
5. In `apps/client/src/container.ts`, give it a `ProviderMirror` with its own `LinkLedger`, and add the ledger's key to `storage/local-data.ts`.
6. It also needs sign-in, consent and a schedule, which `MicrosoftSyncService` provides only for Microsoft.

## Microsoft To Do

`MicrosoftTodoProvider` stores title, completion, importance, due day, note and steps. A task id holds both its list id and its own id, because Microsoft Graph addresses a task through its list. Links saved by earlier versions are carried over on the first run.

## What is not done yet

| Gap                            | Why it matters                                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Adding providers in the app    | There is no registry or interface for it. Consent, scheduling and settings are Microsoft-specific.   |
| The primary provider is fixed  | The app needs an Another To Do server to start and to sign in.                                       |
| Groups are not mirrored        | Groups carry the map, but no mirrored provider has groups.                                           |
| Moving a task between lists    | A mirrored task stays in its original list on the provider.                                          |
| Conflicts between providers    | With several mirrors, the one that runs last wins. No order or priority is defined.                  |
| Features outside the interface | Sharing, photos, attachments, sign-in and real-time updates still talk to the Another To Do server.  |
| Hiding unsupported features    | The app offers My Day, reminders and so on even for items a mirrored provider cannot store them for. |

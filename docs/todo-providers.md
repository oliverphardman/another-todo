# Todo providers

The client syncs tasks, lists, groups and view settings through one interface, `TodoProvider`. The Another To Do API is its only implementation today. The interface exists so that other backends, such as Todoist or Google Tasks, can be added later.

The class diagram is in [todo-providers.puml](todo-providers.puml). The sync sequence is in [offline-sync.puml](offline-sync.puml).

This is the client's interface. The API has its own [infrastructure providers](providers.puml) for databases, storage and authentication, which are unrelated.

## How a change travels

1. The UI calls `TodoStore`.
2. `TodoStore` applies the change to `LocalDatabase` and queues an operation in the outbox. The UI updates at once, online or not.
3. `SyncEngine` sends the queued operations to the provider in order.
4. `SyncEngine` then pulls all lists, groups, tasks and view settings, and replaces the local copy. Anything that still has a queued change keeps its local version.

Only `SyncEngine` calls the provider. UI code and `TodoStore` must not, or offline support breaks.

## The interface

It is defined in `apps/client/src/providers/todo-provider.ts`, with one repository per kind of data.

| Repository     | Method                  | Queued operation |
| -------------- | ----------------------- | ---------------- |
| `tasks`        | `all()`                 | none (pull)      |
|                | `create(task)`          | `createTask`     |
|                | `update(id, changes)`   | `updateTask`     |
|                | `delete(id)`            | `deleteTask`     |
| `lists`        | `all()`                 | none (pull)      |
|                | `create(list)`          | `createList`     |
|                | `rename(id, name)`      | `renameList`     |
|                | `move(id, position)`    | `moveList`       |
|                | `setGroup(id, groupId)` | `setListGroup`   |
|                | `delete(id)`            | `deleteList`     |
| `groups`       | `all()`                 | none (pull)      |
|                | `create(group)`         | `createGroup`    |
|                | `rename(id, name)`      | `renameGroup`    |
|                | `delete(id)`            | `deleteGroup`    |
| `viewSettings` | `all()`                 | none (pull)      |
|                | `put(settings)`         | `putSettings`    |

Methods take and return the client's own data types (`TaskData`, `TodoListData`, `GroupData`, `ViewSettingsData`). Nothing specific to a service, such as its URLs, status codes or response shapes, belongs in these signatures.

## Rules for a provider

- **Keep the caller's ids.** The client chooses an id when something is created, often while offline, and later operations refer to it. A service that assigns its own ids needs the provider to store the mapping and translate in both directions. Repeating tasks also rely on this: the next occurrence gets an id derived from the series and date, so that devices agree on it.
- **Accept a repeated create.** If a response is lost, the same create is sent again. It must succeed without making a copy.
- **Reject unknown ids.** Updating, renaming, moving or deleting something that does not exist throws `ProviderRejectedError`.
- **Apply only the changes given.** In `tasks.update`, a field that is absent stays as it is, and `null` clears it.
- **Delete a list's tasks with the list.**
- **Ungroup lists when their group is deleted.** The lists stay.
- **Keep positions as given.** They are plain numbers and may be fractions, because the client places an item halfway between its neighbors. A service that orders by whole numbers or by "move after" needs translating.
- **Return everything from `all()`.** The pull replaces local data, so a partial result (such as one page of many) removes the rest from the device.

## Errors

A provider reports failures with the errors in `apps/client/src/providers/errors.ts`. They tell `SyncEngine` what to do.

| Error                      | Meaning                       | While sending a change                          | While pulling       |
| -------------------------- | ----------------------------- | ----------------------------------------------- | ------------------- |
| `ProviderUnavailableError` | Temporary failure             | Keep the operation and stop until the next sync | Report offline      |
| `ProviderRejectedError`    | The change will never succeed | Drop the operation, count it and tell the user  | Report offline      |
| `AuthRequiredError`        | Sign-in is needed             | Keep the operation and report unauthorized      | Report unauthorized |

Choose carefully between the first two. A temporary failure reported as a rejection loses the user's change, and a permanent one reported as temporary blocks every change queued behind it.

Any other error is treated as a bug and is thrown on.

One consequence of the rules above: if a delete succeeds but its response is lost, the retry finds nothing, is rejected, and the user is told that a change was refused.

## The Another To Do provider

It lives in `apps/client/src/providers/another-todo/`. `AnotherToDoProvider` builds the four repositories, which share an `AnotherToDoClient`. The client sends authorized requests and translates failures:

| Failure                   | Provider error             |
| ------------------------- | -------------------------- |
| The server is unreachable | `ProviderUnavailableError` |
| 401                       | `AuthRequiredError`        |
| 408, 429 and 5xx          | `ProviderUnavailableError` |
| Other 4xx                 | `ProviderRejectedError`    |

Two details of the mapping:

- Creating a list or group sends only its id and name. The server sets the rest.
- Creating a task omits `repeat` when the task does not repeat, so older servers keep accepting tasks.

## Adding a provider

1. Create `apps/client/src/providers/<name>/`.
2. Implement the four repositories and a class that implements `TodoProvider`. Translate the service's failures into the provider errors inside this folder.
3. Add it to the `providers` array in `apps/client/test/todo-provider-contract.test.ts`, backed by a fake of the service. Every provider must pass that suite.
4. Test what the suite does not cover: the requests sent, the data mapping and the error translation. Client coverage must stay at 100%.
5. Construct it in `apps/client/src/container.ts` in place of `AnotherToDoProvider`.

The contract suite also runs against `InMemoryTodoProvider` (`apps/client/test/support`), which the sync tests use.

## What is not done yet

Settle these before adding a third-party provider.

| Gap                            | Why it matters                                                                                                                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No way to choose a provider    | `container.ts` always builds `AnotherToDoProvider`. Startup asks for an Another To Do server and reads its `/config`, including how to sign in.                                                                |
| No capability flags            | A provider cannot say that it lacks groups, My Day, importance, steps or view settings, so the app cannot hide those controls. An empty `viewSettings.all()` would also clear the local settings on each pull. |
| No id mapping                  | Each service that assigns its own ids has to build and store one.                                                                                                                                              |
| Switching backends             | Local data and queued changes are discarded when the server address changes. Changing provider needs the same treatment.                                                                                       |
| Features outside the interface | Sharing, photos, attachments, sign-in and real-time updates still talk to the Another To Do server.                                                                                                            |
| Microsoft To Do sync           | It copies data between Microsoft and the current backend through its own `RemoteTodo` interface. It is not a `TodoProvider`.                                                                                   |

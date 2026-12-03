# Sign in with Microsoft: app registration

Your server can let people sign in with a Microsoft account, and add Microsoft To Do accounts to it from any app. Both use one Microsoft Entra app registration that you own. Leaving `AZURE_CLIENT_ID` or `AZURE_CLIENT_SECRET` blank turns both off.

## 1. Register the app

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com) and go to **Identity > Applications > App registrations > New registration**.
2. Name it (for example "Another To Do").
3. Under **Supported account types** choose who may sign in:
   - **Personal Microsoft accounts only** — set `AZURE_TENANT_ID=consumers`.
   - **Accounts in any organizational directory and personal Microsoft accounts** — leave `AZURE_TENANT_ID` as `common`.
   - **Accounts in this organizational directory only** — set `AZURE_TENANT_ID` to your directory (tenant) id.
4. Under **Redirect URI** choose the **Web** platform and enter your server's callback address:

   ```
   https://todo.example.com/auth/microsoft/callback
   ```

   It is your `PUBLIC_API_URL` followed by `/auth/microsoft/callback`. For a trial on your own machine use `http://localhost:3000/auth/microsoft/callback`.

   To add Microsoft To Do accounts, also add the redirect URI `https://todo.example.com/auth/accounts/microsoft/callback` (under **Authentication** after registering), allow personal accounts, and add the delegated Microsoft Graph permission `Tasks.ReadWrite` under **API permissions**.

5. Select **Register**.

## 2. Create a client secret

1. In the registration open **Certificates & secrets > New client secret**.
2. Copy the secret **Value** immediately (it is shown once). Note when it expires; sign-in stops working then, so set a reminder to create a new one.

## 3. Configure the server

From the registration's **Overview** page copy the **Application (client) ID**, then set:

```
AZURE_CLIENT_ID=<application (client) id>
AZURE_CLIENT_SECRET=<secret value>
AZURE_TENANT_ID=common
PUBLIC_API_URL=https://todo.example.com
```

Restart the server container. A **Continue with Microsoft** button appears on the sign-in screen.

## How it works

The app opens `/auth/microsoft/start` on your server, which sends the browser to Microsoft. Microsoft returns to `/auth/microsoft/callback` on your server, which exchanges the code using the client secret, then creates or finds the person's account (named `microsoft:<id>`, with their email address so lists can be shared with them) and returns them to the app signed in. The secret never leaves your server.

A Microsoft sign-in only reaches an account that already exists, is listed in [`USERS`](self-hosting.md#configured-users), or may be created because `SELF_SERVICE_REGISTRATION` is `true`. With registration on, anyone who can complete a Microsoft sign-in for the account types you allowed can use your server.

## Returning to the app

After signing in the server redirects to the app. It only redirects to addresses it knows: `anothertodo://auth/callback` for the iOS, Android, macOS and Windows apps, and `<origin>/auth/callback` for the web app, for the server's own origin and every origin in `CORS_ORIGINS`. Include your web app's address there.

## Adding Microsoft To Do accounts

With Cloud Sync on, the apps connected to your server add Microsoft To Do accounts through this registration: the server asks Microsoft for access to tasks, and keeps the sign-in itself. If the extra redirect URI is missing, Microsoft refuses that sign-in. To use the registration for this only, set `SIGN_IN_PROVIDERS=none`.

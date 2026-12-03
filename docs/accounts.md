# Accounts

What each service needs before it can be added.

## On a device or on the ATD Server

The iOS, Android, macOS and Windows apps need no server: without one, each app syncs the accounts added to it. The web app requires an ATD Server and only adds accounts to it.

When an app is connected to an ATD Server, the server alone syncs your accounts, even while every app is closed, and your other devices need no sign-in of their own. Accounts already on a device are moved to the server once your tasks have reached it. One the server cannot take stays listed as not syncing until you move or remove it: that happens when the server has Cloud Sync off, and for a Microsoft account added in a browser (add it again instead).

An account is held once. If a sign-in expires, use **Sign in to … again** on the account; its settings are kept. The service must be reachable while you sign in.

Repeating tasks completed on a service or through MCP get their next occurrence from the server.

## Todoist

Paste your personal API token from Todoist (Settings, Integrations, Developer). Works in every app, and on the ATD Server.

## Microsoft To Do

- **Without a server (iOS, Android, macOS, Windows):** sign in when asked; the apps carry a registered client.
- **On the ATD Server:** with a [server registration](#server-registrations), every app adds it, the web app included. Without one it can only be added from a mobile or desktop app, because Microsoft does not let a server renew a sign-in made in a browser.

## Google Tasks

No client is built in.

- **On the ATD Server:** needs a [server registration](#server-registrations). Every app can then add it.
- **Without a server:** only builds of your own that set `EXPO_PUBLIC_GOOGLE_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_CLIENT_SECRET` offer it. Google restricts the `anothertodo://` redirect used by the phone and desktop apps, so this has not been made to work.

## Server registrations

A server with Cloud Sync on can sign in to Microsoft To Do and Google Tasks itself, with an app registration you own. The secret and the sign-in stay on the server. The same registration can also let people [sign in to the server](self-hosting.md#settings) (`SIGN_IN_PROVIDERS`), but the two are separate: Google is not used to sign in unless you choose it.

**Microsoft** — follow [azure-app-registration.md](azure-app-registration.md), allow personal accounts, add the delegated `Tasks.ReadWrite` permission and add the redirect URI `<PUBLIC_API_URL>/auth/accounts/microsoft/callback`. Only personal Microsoft accounts can be added.

**Google**

1. In the Google Cloud console enable the **Google Tasks API** and create an OAuth client of type **Web application**.
2. Add the authorized redirect URI `<PUBLIC_API_URL>/auth/accounts/google/callback`, and `<PUBLIC_API_URL>/auth/google/callback` if people will sign in with Google.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the server.

The web app must be listed in `CORS_ORIGINS`, as the server only returns to addresses it knows.

## What has been tested

The three services are exercised against fakes of their APIs. Todoist and Google Tasks have not been tried against the real services, and neither has the server's own sign-in.

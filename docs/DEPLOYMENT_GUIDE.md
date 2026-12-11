# Deployment guide

Everything here can be done in a web browser. Cloudflare and GitHub menu names may differ slightly from those written below. Stop if either asks you to pay: this setup should not need a payment card.

## 1. Cloudflare
1. Create a free account at https://dash.cloudflare.com and verify the email.
2. Open **Workers & Pages** and choose your `workers.dev` subdomain. The app address will be `https://playzo.<subdomain>.workers.dev`.
3. Create a **D1 database** named `playzo` and copy its **Database ID**.
4. Copy your **Account ID**.
5. Create an **API token** from the template "Edit Cloudflare Workers", add the permission **Account > D1 > Edit**, and limit it to your account.

## 2. GitHub sign-in
At https://github.com/settings/developers choose **New OAuth App**:
- Homepage URL: your app address
- Authorization callback URL: your app address followed by `/api/auth/callback/github`

Copy the Client ID and generate a client secret.

## 3. Repository settings
In the `playzo` repository: **Settings > Secrets and variables > Actions**.

Add these as **Secrets**:

| Name | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token from step 1 |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID |
| `BETTER_AUTH_SECRET` | 40 or more random characters, for example from a password manager |
| `GH_OAUTH_CLIENT_ID` | From step 2 |
| `GH_OAUTH_CLIENT_SECRET` | From step 2 |

Add these as **Variables**:

| Name | Value |
|---|---|
| `APP_URL` | App address, no trailing slash |
| `D1_DATABASE_ID` | From step 1 |

Never paste a secret into a chat, an issue or a file in the repository.

## 4. Deploy
**Actions > Deploy > Run workflow**. Then open the app address and sign in.

## 5. Make yourself administrator
After signing in once, open the D1 database console and run, with your email:

```sql
UPDATE user SET role = 'admin' WHERE email = 'you@example.com';
```

## Google sign-in (optional, later)
Create a web OAuth client in Google Cloud Console with the callback `<app address>/api/auth/callback/google`, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as secrets and deploy again.

## Rollback
Cloudflare dashboard > the `playzo` Worker > **Deployments** > roll back. This does not undo database migrations.

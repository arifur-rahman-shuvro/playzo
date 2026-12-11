# Environment variables

| Name | Secret | Purpose |
|---|---|---|
| `APP_URL` | No | Public origin; used for cookies, redirects and origin checks |
| `BETTER_AUTH_SECRET` | Yes | Signs sessions; at least 32 characters, otherwise sign-in is disabled |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Yes | GitHub sign-in; off if either is missing |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Yes | Google sign-in; off if either is missing |

Local development: copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`, then `pnpm install` and `pnpm dev`.
GitHub Actions uses the `GH_OAUTH_` prefix for the GitHub values.

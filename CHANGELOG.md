# Changelog

## Unreleased

### Added

- pnpm workspace with strict TypeScript, ESLint, Prettier, tests and CI.
- D1 schema and migrations: users, sessions, accounts, append-only audit log, feature flags table.
- Hono API: health, current user, OpenAPI description.
- Google and GitHub sign-in, account deletion, rate limiting, role permissions.
- Manual deploy workflow.
- "Blockyard" design system: light and dark themes, self-hosted Baloo Da 2, accessible components.
- Static Next.js app shell in English and Bangla: home, discover, categories, favourites, developers, account.
- Per-page Content-Security-Policy, language redirect and not-found page.
- Browser tests (`pnpm build && pnpm e2e`): accessibility, layout widths, links, search, theme, keyboard focus; run in CI.

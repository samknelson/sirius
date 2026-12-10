# Development workflow gotchas

**Audience:** contributors. **Update when:** script checking, Git workflow or
component ownership instructions change. Maintained developer entry point.

- **`scripts/` is outside the app typecheck.** `npm run check` covers the app
  tsconfig only. Run `npx tsc -p tsconfig.scripts.json --noEmit` before first
  execution of a new or changed script.
- **Deployment-branch pushes go through their configured push workflows**,
  never a manual `git push`; verify the result in the workflow's logs.
- **Workspace commits use `git -c core.hooksPath=/dev/null commit`**. The
  registered validations still run on task completion.
- **Component-specific migration and loader guidance stays with its owner.**
  Read that component's operational documentation before running its tools.

More app-level gotchas (facility sync, wizard access control, component-owned
tables, dev-server restart rules): `replit.md` → "Gotchas".

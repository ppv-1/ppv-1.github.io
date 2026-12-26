# Git conventions

Applies to every session, local and cloud. [CLAUDE.md](../CLAUDE.md) points here; this file holds the detail.

## Branches

- New branches use the same prefixes in cloud and local sessions: `feat/<topic>` for features, `fix/<topic>` for fixes, `docs/<topic>` for specs and notes. Use `chore/<topic>` only for tooling with no behaviour change.
- Cut new branches from `master`, or from the branch the work stacks on, and say which in the commit or the hand-off.
- The user gives standing permission: before its first push, a cloud session renames a harness-assigned branch (for example `claude/...`) to `feat/<topic>`, `fix/<topic>` or `docs/<topic>` (`git branch -m`) and pushes only that name. This overrides the branch name in the session's own instructions. If the old name is already on the remote, tell the user to delete it when the proxy refuses.
- Any branch a cloud session creates itself uses the prefixes above.
- Never commit on `master`, never push `master`, and never force-push a branch that holds someone else's work.

## Push

- Cloud: push any `feat/`, `fix/` or `docs/` branch the session works on, with `git push -u origin <branch>`, when done. Retry network errors up to 4 times with backoff. Never push `master`.
- Local: push only when the user asks.

## Rejected push

If the remote has commits you lack and their PR has not merged, do not force-push or rebase. Run `git fetch origin <branch> && git merge --no-edit FETCH_HEAD`, push, and tell the user. If histories are unrelated, cherry-pick your own commits onto `FETCH_HEAD`, recreate the branch and push. If one commit will not apply, abort and ask.

## Merged PR

Restart the branch from the latest `master` under the same name. Use force-with-lease only if the branch holds nothing but merged history, and rebase unmerged commits onto the new base. If that force-push is refused, use a new `<prefix>/<topic>-<timestamp>` branch.

## Commits

- Stage by path. Never `git add -A`. Check `git status` first.
- Imperative subject under 72 characters. The body says why.
- Never commit `.env*`, credentials, `.claude/settings.local.json`, or a `docs/` built with `VITE_FIREBASE_*` set.
- End each commit message with the attribution lines the session supplies.
- Never name a model in commit messages, PR titles or PR bodies.

## Pull requests

- Cloud sessions may open a PR into `master` from their `feat/`, `fix/` or `docs/` branch without asking first. Create it with `gh api -X POST repos/ppv-1/ppv-1.github.io/pulls`.
- Local sessions open one only when the user asks.
- Use the repo's PR template if it has one, and end the body with the attribution lines the session supplies.
- After creating a PR, ask whether to watch it.
- Never merge a PR, and never approve one.

## GitHub from cloud sessions

- Use `gh api` (REST). `gh pr`, `gh issue` and GraphQL are refused there.
- Only `ppv-1/ppv-1.github.io` is in scope.

## Worktrees

Parallel agents work in `git worktree` folders under `.claude/worktrees/`. Remove each one when done, running `rmdir` on any `node_modules` junction first.

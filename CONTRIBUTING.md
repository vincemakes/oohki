# Contributing to Oohki

## How work happens

1. **Plan before building.** Every change, even a small one, starts with a short plan: what changes, why, how it is
   verified. Larger changes get a design document or an ADR (`docs/adrs/`) first.
2. **Red, then green.** A fix starts with a test that fails on the current code; a feature starts with the test that
   states what it must do. Report both runs in the pull request.
3. **One concern per pull request.** Keep the diff reviewable; say in the description what it deliberately does not do.
4. **Read every check.** A pull request merges only when every CI check is green, read row by row.
5. **Name reversals.** If a change overturns an earlier decision or ADR, say which one and why.

## Commit messages: English only

```
<type>(<scope>): <subject in English, imperative, lower-case start>

- body bullets in English, wrapped ~72 columns
- state WHAT changed and WHY; reference ADRs and findings by number
```

Types: `feat`, `fix`, `refactor` (state why behaviour is unchanged), `test`, `docs`, `chore`.

## Versions

- One number, in `package.json`. A round with something new raises the middle one, a round of fixes the last one.
- The new number is the last commit on a round's branch, `chore: release 0.1.0`. When its pull request is merged, the merge
  commit on `main` gets the tag `v0.1.0`, and a release on GitHub that says what is new, what was mended, and what is
  known not to work. There is no changelog beside that. Other pull requests leave the number alone.
- `npm run release`, on that tag and on a Mac, makes `dist/Oohki-0.1.0.dmg`, the file for the release on GitHub. It takes two
  things, once: a certificate "Developer ID Application" (Xcode, Settings, Accounts, Manage Certificates), and a sign-in for
  Apple's check: `xcrun notarytool store-credentials oohki`, which asks for the Apple account, the team, and a password made
  for this at account.apple.com. Both stay in your keychain. On a commit without the tag it makes one to try, with the commit
  in its name.

## Code

- TypeScript, Node 22.18+. Node runs the sources as they are: no build step for the server side.
- `src/bot` is the Bot layer. It uses Node, kiso and itself, never the rest of Oohki; `npm run check` enforces it.
- `npm install` turns on a pre-push hook that runs what CI runs, except the tests that open a browser or a window. CI runs those; `npm test` runs them all.
- Use kiso through its published packages and public APIs only; never copy kiso code or reach into its internals.
- Everything in the repository is English: code, comments, tests, docs, commit messages. The one exception is
  `README.zh.md`. A test that needs Chinese, Japanese or Korean writes it as escapes (`\u4e2d`). `npm run check` enforces it.

## License

By contributing, you agree that your contributions are licensed under the Apache License 2.0 (section 5 of the license).

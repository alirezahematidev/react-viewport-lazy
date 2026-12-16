# Contributing

Bug reports, documentation fixes and code are all welcome. For a new feature or a change to the API, please
[open an issue](https://github.com/alirezahematidev/react-viewport-lazy/issues/new/choose) first, so we can agree on it before you spend time on it.

Report security problems [privately](./SECURITY.md), not in an issue. Everyone taking part is expected to follow the
[code of conduct](./CODE_OF_CONDUCT.md).

## Setup

You need Node 24, which is what CI uses, and pnpm. The exact pnpm version is in `package.json`.

```sh
pnpm install
pnpm check
```

If `pnpm check` passes, you are ready.

## Commands

| Command                  |                                                                           |
| ------------------------ | ------------------------------------------------------------------------- |
| `pnpm test:watch`        | Unit tests on React 19, rerun as you edit                                 |
| `pnpm test`              | Unit tests on React 18 and 19                                             |
| `pnpm test:browser`      | Builds everything and runs the examples in Chrome, which you need to have |
| `pnpm lint:fix`          | Fix what the linter can                                                   |
| `pnpm format`            | Format all files                                                          |
| `pnpm check`             | Format, lint, types, unit tests, build, bundle size and package checks    |
| `pnpm example:ecommerce` | Run the e-commerce example. `pnpm example:nextjs` runs the Next.js one    |
| `pnpm bench`             | Benchmarks, after `pnpm build`. Updates `benchmarks/RESULTS.md`           |

## Finding your way around

[docs/architecture.md](./docs/architecture.md) lists what each source file does, the main design decisions, and the
edge cases that are handled. Reading it first will save you time.

## Pull requests

- Add a test for every bug fix, one that fails without the fix. Unit tests must pass on both React versions.
- The mocked `IntersectionObserver` in `test/` places elements with `data-top` and `data-height`. Use `scrollTo` and
  `settle` to move around. Any observer left over after a test fails it.
- Run `pnpm test:browser` as well if you change observing, loading or hydration.
- Update `docs/` when behavior changes, and add to "Unreleased" in `CHANGELOG.md` when users will notice.
- Bundle size has a limit, checked by `pnpm check`. If you need to raise it, say why.
- Keep each pull request to one change.

## Releasing

For maintainers. Releases are made with [release-it](https://github.com/release-it/release-it), from an up-to-date `main`:

```sh
GITHUB_TOKEN=$(gh auth token) pnpm release
```

It runs `pnpm check`, asks for the new version, moves the "Unreleased" entries of `CHANGELOG.md` under it, then commits,
tags, pushes and creates the GitHub release. That starts the [release workflow](./.github/workflows/release.yml), which
publishes to npm. Add `--dry-run` to see what would happen. Without a token, the GitHub release opens in your
browser for you to submit.

It pushes to `main` directly, which the [branch rules](./.github/rulesets/main.json) allow only for repository admins.

The workflow needs an npm token that may publish the package, in the `NPM_TOKEN` repository secret.

## License

Contributions are licensed under the [MIT license](./LICENSE), like the rest of the project.

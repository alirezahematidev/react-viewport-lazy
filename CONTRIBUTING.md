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
- Update `docs/` when behavior changes, and `CHANGELOG.md` when users will notice.
- Bundle size has a limit, checked by `pnpm check`. If you need to raise it, say why.
- Keep each pull request to one change.

## Releasing

For maintainers:

1. Update the version in `package.json` and the entry in `CHANGELOG.md`, and merge.
2. Publish a GitHub release with a tag such as `v0.2.0`. The
   [release workflow](./.github/workflows/release.yml) runs all checks and publishes to npm.

The first version has to be published by hand. The comment at the top of the workflow explains the setup.

## License

Contributions are licensed under the [MIT license](./LICENSE), like the rest of the project.

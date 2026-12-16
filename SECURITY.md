# Security policy

## Supported versions

Fixes are released for the latest published version only. Please check that the problem exists there
before reporting it.

## Reporting a vulnerability

Please do not open a public issue. Report it privately through GitHub instead:
[**Report a vulnerability**](https://github.com/alirezahematidev/react-viewport-lazy/security/advisories/new).

Include what you can of the following:

- what an attacker could do
- the affected version, and the React version and browser
- steps or a small project that reproduces it

You will be kept informed in the advisory while the report is investigated. If it is confirmed, the fix and the
advisory are published together, and you are credited unless you would rather not be.

## Scope

The library has no runtime dependencies, makes no network requests of its own and stores nothing. It runs
the `loader` and query functions your app passes in, and what those load or return is up to your app.

Vulnerabilities in the published package are in scope, and so are problems in the release workflow that could
affect it. For a vulnerability in React or another library, please report it to that project.

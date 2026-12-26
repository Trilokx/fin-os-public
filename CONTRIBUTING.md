# Contributing to Fin OS

Thanks for your interest in Fin OS. This guide keeps contributions smooth for everyone.

## Ways to contribute

- Report bugs or request features through [GitHub Issues](https://github.com/Trilokx/fin-os-public/issues). Use the issue templates if they fit.
- Improve documentation, examples or visual polish.
- Submit pull requests for open issues labelled `good first issue` or `help wanted`, or for small, well-scoped fixes.

## Development setup

Requirements are Node.js 22.12+ and, for the Python checks, Python 3.13+.

```bash
git clone https://github.com/Trilokx/fin-os-public.git
cd fin-os-public/app
npm ci
```

For the Python environment and the full set of commands, see
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). The demo needs no Actual server,
bank login or API key; it runs entirely on fictional fixture data.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep changes focused; one topic per pull request.
3. Add or update tests for behaviour changes. For UI changes, check keyboard use, light and dark themes, and both desktop and phone widths.
4. Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` from `app/`, and `python tools/secretscan.py` from the repository root.
5. Describe what changed and why; link the issue.

Never test against real bank accounts, never commit personal configuration,
exports, databases, keys or change logs, and do not start a bank sync for a
test. Use the fixture data in `app/server/src/bron/fixture.ts` or
`config/voorbeeld/`.

## Commit messages

Use the imperative mood ("Add retry to fetcher"). Write public commit messages
in English. [Conventional Commits](https://www.conventionalcommits.org/) are
welcome but not required.

## Security and conduct

Report security vulnerabilities privately as described in
[SECURITY.md](SECURITY.md), not in a public issue. By participating you agree to
follow the [Code of Conduct](CODE_OF_CONDUCT.md).

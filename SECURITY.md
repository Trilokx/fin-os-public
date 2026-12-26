# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | Yes |
| < 0.1 | No |

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Report privately through GitHub's private vulnerability reporting:
<https://github.com/Trilokx/fin-os-public/security/advisories/new>. Include steps to
reproduce, the affected version or commit, and the impact. If private reporting
is unavailable, open a minimal public issue asking for a private contact channel
without disclosing details of the vulnerability.

You can expect an initial acknowledgement within 7 days and a status update
when the report has been triaged. Fixed issues are disclosed in release notes
once a patched version is available.

## Scope

In scope: code and documentation in this repository, including the chain scripts,
the server and the frontend. Out of scope: third-party services and dependencies
(report those upstream), and vulnerabilities caused by a private deployment's
configuration, network exposure or credentials.

Fin OS is designed to run on a private network. Do not expose Actual, the Fin OS
server or `nginx` directly to the public internet; see
[docs/OPERATIONS.md](docs/OPERATIONS.md).

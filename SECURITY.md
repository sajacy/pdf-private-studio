# Security Policy

## Local-First Threat Model
PDF Private Studio processes all PDFs, forms, comparisons, and exports 100% locally in the browser using bundled `pdfjs-dist` and `pdf-lib` with strict Manifest V3 Content Security Policy (`script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`).

## Supported Versions
| Version | Supported |
| ------- | --------- |
| 1.0.x   | Yes       |

## Reporting a Vulnerability
If you discover a security vulnerability (such as XSS, CSP bypass, or permission escalation):
1. **Do not** open a public GitHub issue with exploit details.
2. Report it privately via GitHub Security Advisories ([github.com/sajacy/pdf-private-studio/security/advisories/new](https://github.com/sajacy/pdf-private-studio/security/advisories/new)).
3. Include steps to reproduce and the affected version. We aim to acknowledge reports within 48 hours.

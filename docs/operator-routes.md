# Operator destinations

Only owner-backed tasks appear on the live administration overview. Operator
access is checked before interpreting a retired bookmark. Local prototypes in
`operator-console.tsx` are not imported as runtime components by any route and
must not be connected to production writes.

| Destination | Decision |
| --- | --- |
| `/operator/hosts` | Supported host certification owner contract; requires program permission, with resolve permission for actions. |
| `/operator/benchmarks` | Supported benchmark review owner contract; requires program permission. |
| `/operator/directory` | Retired local directory prototype; no cross-organization search is performed. |
| `/operator/networks` | Retired local editor; network provisioning belongs to deployment configuration. |
| `/operator/subject` | Retired local subject/ban prototype; no lookup or mutation is performed. |
| `/operator/audit` | Retired local cross-service viewer; service-specific activity views remain with their owning service. |
| `/operator/features` | Retired local registry; does not configure deployed services. |
| `/operator/features/[plugin]` | Unavailable with a safe return path. The former host plugin links to the supported host certification page only when authorized. Unknown identifiers are never displayed. |

Retirement does not imply that the underlying services lack administration
APIs. It means these prototype screens have no qualified task contract and are
not offered as usable administration. A future replacement must bind its own
capability, scoped reads, mutations and failure states before adding navigation.

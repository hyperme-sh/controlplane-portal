# Conductor recipe editor

The AI page imports and downloads `hypermesh.conductor.recipe.v1`. It preserves
per-tier model IDs, output/context limits, task limits and `required_capabilities`.
Required capabilities are requirements, not a claim that a deployment supports
them. Conductor validates them against its configured model/runtime/protocol
record and requires each feature to be verified. Invalid imports preserve edits.

The feature names follow Conductor's `internal/capabilities/capabilities.go` contract:
chat, streaming, tools, structured_output, image, embeddings and ocr. Runtime
validation remains authoritative. No browser setting can override it.

## Remaining #41 work

Conductor currently exposes `/v1/config` and `/v1/config/reload` for its configured
local proxy. These return effective tier limits and reload an existing file.
They do not provide a tenant-scoped recipe write API, verified deployment catalog,
assembled-input preview or a portal task-usage query. The editor therefore does
not claim runtime validation, tenant persistence or an executable preview.

Before completing #41, the owning service contract must bind authenticated tenant
and actor to a configured Conductor deployment, expose authorized recipe revisions
with conditional updates, return structured field refusals and verified model
capabilities/locality, and expose authoritative input/reservation/usage results.
No caller-supplied endpoint URL, shared proxy credential, browser-only tenant store
or invented token count should stand in for that contract. Add portal unit and
contract coverage for stale revisions, preserved edits and tenant refusal against
that owner contract. The central scheduled batch owns composed validation.

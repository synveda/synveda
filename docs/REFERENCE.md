# Reference

Details you may need after reading [Using Synveda](INSTALL.md).

## Context

### Knowledge as a manifest

By default a session receives knowledge in full until the token budget is spent.
With **Knowledge delivery** set to **manifest**, it receives one short line per
item instead: ID, type, sensitivity, title, summary and full size. The agent reads
an item in full with the `expand` tool and searches for more with `recall`. Access
is checked again on every read.

- For a whole scope, set **Knowledge delivery** under **Context** in
  **Advanced → Configuration**.
- For one project in Claude Code, add `"disclosure": "manifest"` to
  `.synveda/config.json`, or launch with `SYNVEDA_DISCLOSURE=manifest`. A project
  can choose a manifest, but cannot turn one off that the scope requires.

To go back to full text, set **Knowledge delivery** to **full**, and remove the
project setting and any `SYNVEDA_DISCLOSURE=manifest`.

A manifest helps when items are long, such as runbooks. For short notes one line
can cost about twice as many tokens as the note, so measure before you make it
the default.

### Replaying a saved context

Repeating a context request with the same idempotency key returns the saved result,
after checking access and sources again. If a source was archived, corrected,
removed or is no longer readable, the request gets a `409` saying the saved
delivery is unavailable. Synveda never swaps in a different revision under the old
key. Send the request again with a new key.

Contexts saved by older releases that did not record their sources cannot be
replayed either. Reading one exact revision from history has its own access rules.

Known gap: removing a source and replaying a context at the same moment are not
coordinated yet, so a replay can miss the removal.

### A `409` about tenant policy

Every request is checked against the tenant's current policy. A `409` saying that
the current tenant policy cannot be evaluated means the request was refused
because there was no valid policy to check.

- If it clears by itself, the server was too busy to load the policy within five
  seconds. Retry.
- If it persists, a stored policy pack does not compile or is too large. Retrying
  will not help. The gateway log names the pack.

An operator fixes it by applying a corrected pack, or by clearing one that no
Configuration uses:

```sh
synveda policy apply --tenant TENANT_ID --name PACK FILE
synveda policy clear --tenant TENANT_ID --name PACK
```

`apply` replaces the whole pack, not only its policy text. Pass its redaction,
composition and Skill scan settings again as options, or they are cleared
(`synveda policy apply --help` lists them). It has no options for a pack's own approval
matrix, Skill quality or context trace retention, so those always go back to their
defaults. Note what the pack uses first.

These commands, and the `tenant` commands [below](#keys-and-tenant-export), connect
straight to the database. `synveda login` is not enough: set `DATABASE_URL_FILE` to a
file that holds the deployment's database URL.

Both are recorded as break-glass audit events. While a pack is broken, the gateway
and worker report not ready for **every** tenant after 30 seconds, and recover on
the next successful check. A storage failure is a separate `503`.

### Context health

**Context health** in the Context Inspector lists findings about provenance,
freshness, conflicts, budget, outcome and review. Each links to the revision,
review or session concerned. Evidence you may not read is never counted. Things
Synveda cannot see, such as whether the model used the context, show as unknown.

## Knowledge metadata

These are optional and used through the API.

### Claims

A claim states one checkable fact from a revision, so Synveda can spot
contradictions during review. Put it in the revision's `metadata`. This one covers
the whole body `"Retry cap 3."`, which is twelve bytes long:

```json
{
  "synveda_claims": {
    "schema_version": 1,
    "claims": [{
      "subject": {"kind": "named", "key": "payment-worker"},
      "predicate": "retry_cap",
      "assertion_status": "asserted",
      "applicability": {"environment": "production"},
      "unit": "count",
      "constraint": {
        "operator": "eq",
        "value": {"kind": "decimal", "coefficient": 3, "scale": 0}
      },
      "evidence": {"start_byte": 0, "end_byte": 12}
    }]
  }
}
```

- `assertion_status` is `asserted` or `proposed`. Neither means approved or
  verified. Unknown fields and other statuses are refused.
- A revision can hold one to eight claims, each with up to eight applicability
  conditions. Keys and text values keep their case.
- A value is a decimal (integer coefficient, zero to nine decimal places), text, a
  boolean or a version such as `1.10.0`. Write `1.9` as `1.9.0`; prerelease and
  build suffixes are not supported.
- Decimals need a unit and other values must not have one. Units are `ns`, `us`,
  `ms`, `s`, `byte`, `bytes`, `KiB`, `MiB`, `count` and `attempt`.
- Ranges and ordering work for decimals and versions. Text and booleans support
  only equal and not equal.
- `evidence` must be a nonempty slice of the revision's body, in bytes, that is
  valid UTF-8.

Two claims contradict each other when their subject, predicate, conditions and
valid time overlap but their values cannot both be true. Claims about different
environments, or about periods that do not overlap, are separate facts. If
Synveda cannot compare two claims, it only suggests a review.

Without claims, similar wording only suggests a review, and only identical content
counts as a duplicate. The [claims decision](adr/adr-0142-bounded-revision-claims.md)
records the limits.

### Entity classes

An `entity` item can say what kind of thing it names, such as a person or a
service. Classes are off by default. To turn them on for a scope, add the
classes you want to that scope's configuration document. List each class once, in the
order of the full list below:

```json
"entity_classes": ["schema:Person", "schema:Organization", "schema:Service"]
```

The available classes are `schema:Person`, `schema:Organization`,
`org:OrganizationalUnit`, `schema:Product`, `schema:Service`,
`schema:SoftwareApplication`, `prov:SoftwareAgent`, `schema:Place`,
`schema:Event`, `synveda:Account`, `synveda:Contract` and `synveda:System`.

An API client then declares the class in the revision's `metadata`:

```json
{"synveda_entity": {"schema_version": 1, "class": "schema:Service"}}
```

Only `entity` items can have a class, and only one that the scope has enabled.
Reads and `recall` show it beside the type. If you later remove a class from the
configuration, items keep it, but you must remove the declaration before you can
edit them. The [entity decision](adr/adr-0164-typed-business-entities-from-standard-vocabularies.md)
records the design.

### Business links

A business link says how two items relate: who works for an organisation,
what a decision is about, or who decided it. Links are off by default. To turn
them on for a scope, enable the classes the link joins and add its predicate
to the same document. List each predicate once, in the order of the full list below:

```json
"entity_predicates": ["prov:wasAttributedTo", "dcterms:subject"]
```

The available predicates are `org:memberOf`, `org:headOf`, `org:reportsTo`,
`org:subOrganizationOf`, `schema:worksFor`, `schema:owns`,
`prov:wasAttributedTo`, `dcterms:subject`, `synveda:customerOf`,
`synveda:dependsOn` and `synveda:accountableFor`. Each joins only certain
items. For example, `dcterms:subject` runs from a decision, convention or
warning to an entity of any class, and `prov:wasAttributedTo` runs from a
decision to a person, organisation or software agent. [Amendment 1 of the
entity decision](adr/adr-0164-typed-business-entities-from-standard-vocabularies.md#amendment-1-2026-11-20-how-business-links-are-governed)
lists every rule.

Assert a link from its source item, naming the source revision you read:

```sh
curl -X POST "$SYNVEDA_URL/v1/knowledge/$DECISION/links" \
  -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" \
  -d '{"expected_revision_id": "'"$REVISION"'", "target_item_id": "'"$SERVICE"'",
       "predicate": "dcterms:subject"}'
```

Links are reviewed like other Knowledge changes. End one with
`POST /v1/knowledge/{id}/links/{link_id}/end` and a reason. List an item's
links with `GET /v1/knowledge/{id}/links`. Add `as_of` to see the links valid
at another time, and `as_known_at` to see them as they were recorded then. A
reader sees a link only when they may read both items. Turning a predicate off
stops new links but still lets existing ones be ended. An item can have at most
1,000 links in its lifetime, ended ones included; another link to it is
rejected.

## MCP

`synveda mcp` runs an MCP server over stdio that calls the public API. To add it to
Cursor, Claude Desktop and others, see
[Other MCP clients](AGENT_SETUP.md#other-mcp-clients). Claude Code's plugin includes
its own MCP entry.

Each tool call needs a Synveda Session ID, unless you start the server with
`--session` or `--task`. An MCP connection by itself does not record the agent's
session. In a session that someone else opened, `expand` returns only items that they
may still read; anything else looks unknown.

## Identity and directory sync

Synveda signs people in with OIDC authorization code and PKCE. The issuer must be
the same in discovery, in tokens and in your deployment settings. See
[OIDC for Docker](../deploy/compose/README.md#external-oidc) or the
[chart configuration](../deploy/helm/synveda/CONFIGURATION.md).

SCIM is separate from sign-in. Issue a token and give it to your directory
provider, with the endpoint `https://YOUR_HOST/scim/v2`:

```sh
synveda scim token issue --label directory
```

The token is printed once. Synced users and groups get no access by themselves. An administrator creates a
directory access assignment through the [API](api/openapi.json). For Microsoft
Entra ID, set the issuer's `external_id_claim` to `oid` so sign-in and SCIM agree
on who someone is.

## Audit

With `audit.read` for the whole tenant you can read, verify and export the audit
chain. It contains no knowledge text.

```sh
synveda audit tail --limit 20
synveda audit verify
synveda audit export --output audit-chain.json
synveda audit verify-export audit-chain.json
```

## Keys and tenant export

Back up the deployment encryption key together with the database; a restore needs
both. The database holds your knowledge as plain text, so protect its backups even
without the key.

```sh
synveda tenant key status --tenant TENANT_ID
synveda tenant key rotate --tenant TENANT_ID
synveda tenant export --tenant TENANT_ID --out tenant.svexp
```

`tenant export` writes knowledge history and audit evidence. It cannot be imported
again, so it is not a backup. Use the
[Docker backup](../deploy/compose/PREBUILT.md#backup-and-restore) for that, or
[tenant archive and restore](TENANT_LIFECYCLE.md) for one tenant.

# Using Synveda

This guide covers day-to-day use: signing in, inviting people, reviewing
learnings, and changing settings. It assumes a running server.

<!-- installation-version: 0.4.14; publication: unreleased -->
It describes **[v0.4.13](https://github.com/synveda/synveda/releases/tag/v0.4.13)**,
the current release. This is an evaluation release and
[not production-ready](PRODUCTION_READINESS.md).

## Install a server

| You have | Use |
| --- | --- |
| One Linux machine with Docker | [Try it locally](../README.md#try-it-locally), then the [Docker guide](../deploy/compose/PREBUILT.md) |
| A Kubernetes cluster | [Kubernetes guide](../deploy/helm/synveda/README.md) |
| Your own PostgreSQL or identity provider | [Docker with existing services](../deploy/compose/PREBUILT.md#use-existing-infrastructure), or the [chart configuration](../deploy/helm/synveda/CONFIGURATION.md) |
| A source checkout | [Developer guide](DEVELOPMENT.md#running-your-changes) |

## Terms

| Term | Meaning |
| --- | --- |
| Workspace | A place for a team or a person. Access to a workspace covers its projects. |
| Project | Holds related sessions and knowledge. Access can be given to one project alone. |
| Personal scope | Your own private space, separate from workspaces. |
| Scope | Where a setting or permission applies: the organisation, a workspace, a project or a personal scope. |
| Session | One agent run, recorded from the client's hooks. |
| Learning | Something proposed from a closed session. It is not knowledge until it is reviewed. |
| Knowledge | An approved fact, decision, convention, procedure or warning. Every change makes a new revision, linked to its source. |
| Context | What a session receives: the relevant knowledge that fits the token budget. |
| Configuration | The settings for a scope, such as capture, context budget and policy pack. Changes are versioned and reviewed. |

## First sign-in

Open the console and sign in. **Getting started** asks how your organisation
reviews settings changes, then creates a workspace and a project. You can attach
a repository and choose an agent client afterwards.

The review profile decides who must approve a settings change, for the whole
organisation. Changing it later is itself reviewed, under the profile you have:

- **Personal**: an administrator can approve their own change.
- **Team**: one other administrator approves. Add a second administrator first, or
  you will not be able to change settings.
- **Enterprise**: two other administrators approve, and a separate person applies.
  Leaving Enterprise later therefore needs four people.

Until someone chooses, Synveda uses Enterprise. An administrator for the whole
organisation can still choose, in **Getting started** or under
**Advanced → Configuration**. Loading the Docker sample chooses Team if nobody has.

The first member of the `synveda-admins` group to sign in becomes the first
administrator. Joining that group later grants nothing; use **People** instead.

## People and scopes

Use **People** to give someone access to a workspace or a project.

**Invite.** The person needs an account with your identity provider first. An
invitation gives an existing account one Synveda role; it does not create the
account.

1. In **People**, select the workspace, choose a role and create the invitation.
2. Copy the link straight away. It is shown once, and Synveda sends no email.
3. Share it privately. It works once and expires after seven days by default
   (thirty at most). You can withdraw it from the same page.

**Accept.** The person opens the link, signs in, checks the account shown and
selects **Accept invitation**. Opening the link does not accept it. To accept as
a different person, open the link in a private window, because your identity
provider may sign the same account back in.

**Waiting for access.** Someone who signs in before being invited sees which
account they used and what to do next. After you give them access, they select
**Refresh access**. If they have a project but not its workspace, it appears under
**Projects shared with you**.

## Connect an agent client

Follow [Connect an AI coding agent](AGENT_SETUP.md) on the machine where you run
Claude Code, Codex CLI or GitHub Copilot CLI. To call Synveda from your own code,
use the [SDKs](../sdks/README.md).

## Review learnings

When a session closes, Synveda looks for things worth keeping and lists them under
**New Learnings**. Each one links to the part of the session it came from. You can
accept, edit, merge, replace or dismiss it. By default Synveda finds learnings with
rules and calls no model. The Kubernetes chart can use Claude or an OpenAI-compatible
model instead (`extractor` in its
[values](../deploy/helm/synveda/values.yaml)).

Depending on your policy, accepting applies the change at once or sends it for
review. A reviewer opens it under **Advanced → Reviews**, selects **Approve**, and
then **Apply approved change**. It becomes knowledge only when it is applied. Someone
who can review only one workspace may not see the **Reviews** list; send them the
link to the change.

**Knowledge** shows the current revision of each item, its source and its history.
**Context** shows which revisions a session received and why, and
**Preview context** shows a selection without recording it.

## Settings

Settings live under **Advanced → Configuration**. They cover capture, the context
budget (1,500 tokens by default), Skills, tools and the policy pack for a scope. A change may apply at once
or wait for review, like any other change.

You can do the same from the CLI:

```sh
synveda configuration effective SCOPE_ID
synveda configuration templates
synveda configuration create --scope SCOPE_ID --name project-runtime --template team
synveda configuration show CONFIGURATION_ID
synveda configuration bind --scope SCOPE_ID --artifact CONFIGURATION_ID
```

`effective` shows what applies now, and `create` returns the `CONFIGURATION_ID`. The
[policy guide](../policies/README.md) explains the policy packs. To send agents
a list of knowledge instead of its full text, see
[Knowledge as a manifest](REFERENCE.md#knowledge-as-a-manifest).

## Skills, tools and import

- **Skills**: versioned Skill bundles, reviewed here and synced to Claude Code or
  Codex CLI.
- **Tools**: reviewed MCP server definitions that a project's clients can discover.
  Synveda never runs them.
- **Import / Export**: exchange project knowledge as OKF v0.2 files. Imported items
  wait in **New Learnings** like any other proposal.

```sh
synveda okf validate ./knowledge-bundle
synveda okf import ./knowledge-bundle --project PROJECT_ID --dry-run
synveda okf import ./knowledge-bundle --project PROJECT_ID
```

## Run the server

- [Back up, restore, upgrade or remove a Docker installation](../deploy/compose/PREBUILT.md#state-and-ordinary-lifecycle)
- [Operate the Kubernetes chart](../deploy/helm/synveda/OPERATIONS.md)
- [Upgrade guide](UPGRADING.md)
- [Audit log, keys, tenant export and directory sync](REFERENCE.md)

//! The `synveda` administration and public-API CLI (`synveda policy apply`,
//! `synveda proposal review`, ...). Talks to the gateway API as a client for
//! everything a running gateway serves; the bootstrap commands below
//! (ADR-0008) go to the database directly because they exist
//! precisely for the moment there is no usable gateway yet — applying
//! migrations, admitting the first tenant, minting a dev token.
//!
//! It is also the credential authority (ADR-0027 decision 4):
//! `synveda login` runs the loopback flow and `synveda auth token` hands a
//! currently-valid bearer to whoever asks — the Claude Code adapter's
//! hooks, a script, a human. One implementation of PKCE, expiry, and
//! refresh, here, rather than a second drifting one per adapter.

// `unsafe` is forbidden in the product code; the credentials tests set
// process environment variables, which is unsafe in edition 2024, and
// they hold a lock while they do it.
#![cfg_attr(not(test), forbid(unsafe_code))]

#[cfg(all(feature = "eval-fixture", not(test), not(debug_assertions)))]
compile_error!("the CLI release binary cannot include the eval-fixture feature");

mod adapter;
mod api;
mod audit;
mod channel;
mod client_paths;
mod configuration;
mod consumer;
mod context;
mod credentials;
mod custody;
mod database_preflight;
mod database_setup;
mod demo;
#[cfg(test)]
mod deployment_database;
mod diff;
mod directory;
mod git_bridge;
mod harness;
mod init;
mod installer_state;
mod keys;
mod local_state;
mod login;
mod login_sessions;
mod mcp;
mod okf;
mod pack;
mod plugin;
mod private_state;
mod procedure;
mod prompt;
mod proposal;
mod recall;
mod relaxation;
mod reset;
mod rewrap;
mod scim;
mod scope;
mod service;
mod session;
mod settings;
mod setup;
mod skill;
mod skill_git;
mod sources;
mod spool;
mod tenant_archive;
mod tenant_lifecycle;
#[cfg(test)]
mod testing;
mod whoami;
#[cfg(all(test, windows))]
#[path = "../tests/support/windows_private.rs"]
mod windows_private;

use std::process::ExitCode;
use std::time::Duration;

use clap::{Parser, Subcommand};
use serde_json::json;
use sqlx::postgres::PgPoolOptions;
use synveda_audit::{Actor, AuditAction, AuditEvent, Outcome};
use synveda_identity::Hs256Verifier;
#[cfg(feature = "eval-fixture")]
use synveda_types::GrantId;
#[cfg(feature = "eval-fixture")]
use synveda_types::access::{GrantSource, GrantSubject, RoleKey};
use synveda_types::{
    CompositionConfig, IdentityId, PackConfig, ProposalId, ProposalState, RedactionConfig,
    RedactionMode, ScanSeverity, ScopeId, SessionId, SkillIndex, SkillScanConfig, TenantId,
    TenantStatus,
};

#[derive(Parser)]
#[command(
    name = "synveda",
    about = "Synveda client and administration CLI",
    version
)]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Governed authored-channel Git export and independent evidence verification.
    #[command(subcommand)]
    GitBridge(git_bridge::Command),
    /// Internal Windows hook storage protocol; bounded local pipes only.
    #[command(hide = true)]
    PrivateState,
    /// Internal native filesystem boundary for the Windows client installer.
    #[command(hide = true)]
    InstallerState,
    /// Start the matching plain-Compose consumer candidate, retaining private state.
    Up(consumer::Options),
    /// Stop the receipt-owned consumer project; keep databases and keys.
    Down(consumer::Options),
    /// Show containers in the receipt-owned consumer project.
    Status(consumer::Options),
    /// Show a bounded log tail from the receipt-owned consumer project.
    Logs {
        #[command(flatten)]
        options: consumer::Options,
        #[arg(long, default_value_t = 100, value_parser = clap::value_parser!(u16).range(1..=1000))]
        tail: u16,
    },
    /// Check local Docker/Compose prerequisites, candidate files and ownership.
    Doctor(consumer::Options),
    /// List visible projects or bind this repository through authenticated public APIs.
    Setup(setup::Options),
    /// Manage receipt-owned registrations through the existing harness installers.
    #[command(subcommand)]
    Adapter(adapter::Command),
    /// Reserved bootstrap verb; deployment bootstrap is Compose-owned
    /// (ADR-0102).
    ///
    /// The command refuses every invocation before reading configuration or
    /// mutating state. Use the canonical Compose lifecycle instead.
    ///
    /// There is no path in here that writes a scope, an identity, a grant,
    /// Configuration or Knowledge behind the PDP's back — an installer runs once, as
    /// root-equivalent, before anybody is watching, which makes it the
    /// worst place in the product to keep a shortcut (seed §2.2).
    Init,
    /// The governed scope tree (ADR-0074 decision 5).
    ///
    /// Gateway calls under the bearer `synveda login` stored, like
    /// `proposal` and `recall`: creating a scope is a governed act whose
    /// `ScopeCreate` decision the PDP takes at the parent scope and whose
    /// event the gateway chains under your own identity.
    ///
    /// The tenant root is not creatable here — it is minted by the first
    /// thing that needs a parent (ADR-0071), so every `create` has one.
    /// There is no `delete`: retiring a scope is `--status archived`
    /// through the API, because a scope is what audit events, versions and
    /// grants name.
    #[command(subcommand)]
    Scope(ScopeCommand),
    /// Which identity is acting, and what it may do tenant-wide.
    ///
    /// The first question anybody asks a deployment they just logged into,
    /// and it used to be a `curl` (ADR-0058 decision 8).
    Whoami {
        /// Also probe the tenant plane: what this caller may do there.
        #[arg(long)]
        capabilities: bool,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// The directory plane's credentials (ADR-0059 decision 13):
    /// the static bearer Entra and Okta authenticate `/scim/v2` with.
    ///
    /// A governed act over HTTP, not operator plumbing: issuing one is
    /// decided by the PDP at the tenant and chained, so a verb that wrote
    /// the row directly would answer a governed question with no decision
    /// in the trail.
    #[command(subcommand)]
    Scim(ScimCommand),
    /// The scheduled directory pull sync: what the last pass did, and the
    /// authorisation that releases its circuit breaker (ADR-0060).
    #[command(subcommand)]
    Directory(DirectoryCommand),
    /// Governed, immutable, time-boxed policy relaxations.
    #[command(subcommand)]
    Relaxation(RelaxationCommand),
    /// Log in to a gateway through your browser (ADR-0027
    /// decision 5) and store the session under a profile. This
    /// is the whole of "zero-config": every other Synveda client on this
    /// machine reads its bearer from what this writes.
    Login {
        /// Gateway base URL. Defaults to $SYNVEDA_GATEWAY, else
        /// http://127.0.0.1:8120.
        #[arg(long)]
        gateway: Option<String>,
        /// Which configured issuer to log in against; optional when the
        /// gateway has exactly one.
        #[arg(long)]
        issuer: Option<String>,
        /// Credential profile to write. Defaults to $SYNVEDA_PROFILE,
        /// else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Print the login URL instead of opening a browser (headless
        /// machines, SSH sessions).
        #[arg(long)]
        no_browser: bool,
    },
    /// Stored credentials (ADR-0027 decisions 4 and 6).
    #[command(subcommand)]
    Auth(AuthCommand),
    /// Serve governed memory to any MCP client over stdio (ADR-0057
    /// as amended).
    ///
    /// Two tools — `recall` and `remember` — for clients that have no hook
    /// seam and whose only extension point is a tool the model chooses to
    /// call. A client launches this as a subprocess and speaks JSON-RPC on
    /// its stdin and stdout, so nothing here listens on a port and no
    /// credential leaves the machine.
    ///
    /// It is an adapter that happens to live in this binary: a gateway
    /// client over `/v1` holding the bearer `synveda login` stored, three
    /// primitives only, no database connection and no core-crate call.
    Mcp {
        /// Configure a client to launch this server. Bare `synveda mcp`
        /// *is* the server, which is what a client's config execs.
        #[command(subcommand)]
        command: Option<McpCommand>,
        /// Who owns the write at this host. `tool` advertises `remember`
        /// as well as `recall`, because nothing else writes; `host`
        /// advertises `recall` only, because the harness or framework
        /// launching this already observes its own turns.
        ///
        /// Get it wrong towards `tool` on a harness with hooks and the
        /// same turn is stored twice — once as the model composed it, once
        /// as the hook saw it — with different payloads, so nothing
        /// downstream can tell they were the same turn.
        #[arg(long, value_enum, default_value_t = mcp::Writes::Tool)]
        writes: mcp::Writes,
        /// The workspace this server's run belongs to (ADR-0078).
        ///
        /// Every write and every composition names the run it belongs to, and
        /// a run happens in a workspace. Omit it when you have one workspace
        /// and the server will use it; with more than one it asks, rather
        /// than writing a model's assertions into whichever sorted first.
        #[arg(long)]
        workspace: Option<String>,
        /// The project this server's run and governed Skill/Tool
        /// advertisements belong to. Its workspace is derived and checked;
        /// omit it for workspace-scoped memory with no project Tool binding.
        #[arg(long)]
        project: Option<String>,
        /// Bind this process to an existing Synveda Session. A shared host
        /// can instead supply `session_id` in each tool call.
        #[arg(long, conflicts_with = "task")]
        session: Option<SessionId>,
        /// Stable application task key for idempotent Session creation.
        /// Reuse it after reconnect; use a different key for a new task.
        #[arg(long, conflicts_with = "session")]
        task: Option<String>,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// The Claude Code plugin (ADR-0027): session-start injection
    /// and turn observation, installed into the harness that runs them.
    ///
    /// Separate from `mcp install` because Claude Code has its own CLI and
    /// its own plugin state, so this drives `claude plugin` rather than
    /// writing files another application owns.
    #[command(subcommand)]
    Plugin(PluginCommand),
    /// Database administration (dev bootstrap).
    #[command(subcommand)]
    Db(DbCommand),
    /// Destroy this deployment's database and build a fresh one at the
    /// current schema epoch (ADR-0069).
    ///
    /// Synveda is pre-1.0 and the context-platform redesign is a hard cut:
    /// there is no migration from the schema that came before it, so a
    /// database written before it is refused at startup rather than upgraded.
    /// This is what an operator runs next, and it is destruction rather than
    /// translation — every tenant, record and audit event in that database
    /// goes.
    ///
    /// It keeps everything that is not the database: `kms.key`, the compose
    /// profile, the console bundle, your stored logins, the Docker volumes,
    /// and the other databases on the same server. That is why this drops a
    /// database rather than a volume.
    Reset {
        /// What to reset. Required: `reset` names what it destroys rather
        /// than defaulting to everything there is.
        #[arg(long)]
        database: bool,
        /// Required. Without it nothing is destroyed and the command says
        /// what it would have done.
        #[arg(long)]
        force: bool,
    },
    /// The key-encryption key (ADR-0064). Everything else in the key
    /// plane is wrapped by this one, and it lives outside the database.
    #[command(subcommand)]
    Kms(KmsCommand),
    /// Tenant administration (dev bootstrap).
    #[command(subcommand)]
    Tenant(TenantCommand),
    /// Dev-mode bearer tokens (HS256, ADR-0008). Real IdPs are the
    /// issuer; this command never applies to a production deployment.
    #[command(subcommand)]
    Token(TokenCommand),
    /// Per-tenant policy packs (ADR-0012). Dev/admin plumbing:
    /// The product surface is separate, and VedaFlow eventually governs
    /// packs as reviewed assets.
    #[command(subcommand)]
    Policy(PolicyCommand),
    /// Service identities (ADR-0018). Dev plumbing and the
    /// break-glass at the store level — the product surface is
    /// `/v1/service-identities`. Credentials live in the IdP: register
    /// the OAuth2 client there, then bind its subject to an anchor here.
    #[command(subcommand)]
    Service(ServiceCommand),
    /// The hash-chained audit log (ADR-0019): verify a tenant's
    /// chain or tail its recent events. Read-only; the operator's and
    /// auditor's chain check ahead of the query surface.
    #[command(subcommand)]
    Audit(AuditCommand),
    /// The VedaFlow review flow (ADR-0035): read, review, and
    /// decide promotion proposals from a terminal.
    ///
    /// These are not dev plumbing, and they open no database connection.
    /// Every verb is a call to /v1/proposals under the bearer `synveda
    /// login` stored, so the PDP decides who may act exactly as it would
    /// for a console, and the gateway chains the event under your own
    /// identity. Run `synveda login` first.
    #[command(subcommand)]
    Proposal(ProposalCommand),
    /// VedaFlow channels (ADR-0036): what a scope publishes, the
    /// states it has published, rewinding to one of them, and holding
    /// what it serves at a commit.
    ///
    /// Gateway calls under the bearer `synveda login` stored, like
    /// `proposal` and for the same reason: a rewind reaches every agent
    /// under the scope on their next session, and an act that large is
    /// one the PDP must decide and the gateway must chain under your own
    /// identity — never a row a laptop wrote.
    #[command(subcommand)]
    Channel(ChannelCommand),
    /// The prompt registry (ADR-0049): author a draft, resolve the
    /// version a consumer would be served, and open the review that carries
    /// one across the trust boundary.
    ///
    /// Gateway calls under the bearer `synveda login` stored, like every
    /// other governed verb: authoring is a `PromptWrite` decision and
    /// resolution a `PromptRead` at the tier the served version carries.
    /// Reviewing and publishing stay `synveda proposal`'s — a prompt
    /// proposal is an ordinary proposal.
    #[command(subcommand)]
    Prompt(PromptCommand),
    /// The context-pack registry (ADR-0050): author a bundle of
    /// documents, list what a scope drafts and publishes, and open the
    /// review that carries it across the trust boundary.
    ///
    /// There is deliberately **no `show`**: a prompt is fetched by name,
    /// and a pack's content reaches a session through `synveda inject`, as
    /// pinned records ranked against everything else the reader may see.
    ///
    /// Gateway calls under the bearer `synveda login` stored, like every
    /// other governed verb: authoring is a `ContextPackWrite` decision, and
    /// the server does the chunking, the secret scan and the embedding, so
    /// a terminal can never disagree with it about a document's address.
    #[command(subcommand, name = "context-pack")]
    ContextPack(ContextPackCommand),
    /// The immutable Skills catalogue (ADR-0085): import an Agent
    /// Skills-compatible bundle through VedaFlow, inspect exact versions,
    /// resolve project/personal bindings, and **install** an authorised
    /// version into a client's own skills directory.
    ///
    /// `install` is the only thing in the product that writes a skill onto
    /// a disk, and it is here rather than in the gateway because the
    /// harness is a guest (seed §2.6): a client moving its folder should
    /// cost a CLI release, not a server one. What it writes is exactly the
    /// reviewed files — the receipt goes beside your credentials, never
    /// inside the bundle, because a file no reviewer approved in a
    /// directory a client walks is the modification "installs unmodified"
    /// forbids.
    #[command(subcommand)]
    Skill(SkillCommand),
    /// Versioned governed runtime profiles (ADR-0089).
    ///
    /// Every mutation calls the public gateway API and returns its VedaFlow
    /// change outcome. Templates are copied into immutable versions; bindings
    /// select an exact artifact at a governed scope.
    #[command(subcommand)]
    Configuration(ConfigurationCommand),
    /// Preview and inspect governed context through the authenticated API
    ///. A preview does not record a model delivery.
    #[command(subcommand)]
    Context(ContextCommand),
    /// Open Knowledge Format v0.2 exchange (ADR-0087).
    ///
    /// Validation and inspection are local and use the exact pinned adapter.
    /// Import/export acts use the public project API; the gateway receives
    /// inert bytes, never a local path or permission to run Git/content.
    #[command(subcommand)]
    Okf(OkfCommand),
    /// Governed inbound Git descriptors and durable refresh receipts.
    #[command(subcommand)]
    Sources(SourcesCommand),
    /// The durable observation spool (ADR-0078).
    ///
    /// An agent client records what happened into a local spool before it
    /// tries to deliver it, so an unreachable gateway, a killed hook, a
    /// compaction or a reboot costs nothing. These are the commands for
    /// looking at that spool and pushing it.
    #[command(subcommand)]
    Session(SessionCommand),
    /// Exact Procedure outcomes, independent qualification and review submission.
    Procedure(procedure::Options),
    /// Query current governed Knowledge for a question (ADR-0084).
    ///
    /// Opens an ephemeral run and performs the public session-scoped Knowledge
    /// query under the bearer `synveda login` stored. The PDP decides each
    /// exact Knowledge revision and provenance descriptor.
    Recall {
        /// The question to answer.
        #[arg(long)]
        query: String,
        /// The workspace to compose in. Needed only when you can see more
        /// than one.
        #[arg(long)]
        workspace: Option<String>,
        /// Maximum current Knowledge results to return (1–100).
        #[arg(long)]
        limit: Option<u32>,
        /// `summary` (the default) or `full`.
        #[arg(long, value_parser = ["summary", "full"])]
        depth: Option<String>,
        /// Print the gateway's answer verbatim.
        #[arg(long)]
        json: bool,
        /// Skip the "reading as ..." line — for a harness piping the block
        /// straight into a session.
        #[arg(long)]
        quiet: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Run the public-API PulseBoard product walkthrough (ADR-0100).
    ///
    /// `start` is resumable and creates only governed product data. It assumes
    /// this one runtime is already initialised and that `synveda login` has
    /// stored the acting user's credential. `--profile` selects a canonical
    /// governed Configuration document; it is not an edition or deployment
    /// switch.
    #[command(subcommand)]
    Demo(DemoCommand),
}

#[derive(Subcommand)]
enum DemoCommand {
    /// Create or resume the realistic PulseBoard walkthrough.
    Start {
        /// Governed product profile copied into an immutable Configuration.
        #[arg(long, value_enum)]
        profile: demo::DemoProfile,
        /// Alice's stored credential profile. Defaults to SYNVEDA_PROFILE,
        /// else `default`.
        #[arg(long)]
        credentials: Option<String>,
        /// A separately logged-in Bob profile for the genuine invitation and
        /// teammate leg. In team mode the command also discovers a stored
        /// profile named `bob`; otherwise it issues a one-time invitation and
        /// runs the clean reuse leg as Alice without impersonating another person.
        #[arg(long)]
        bob_credentials: Option<String>,
        /// Print the final manifest summary as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Show the public resources named by the local demo receipt.
    Status {
        /// Stored credential profile. Defaults to SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        credentials: Option<String>,
        /// Print machine-readable JSON.
        #[arg(long)]
        json: bool,
    },
    /// Archive the active PulseBoard workspace and private demo Knowledge.
    ///
    /// Immutable revisions, proposals, capture evidence and audit events stay
    /// as history. This never resets the database or touches non-demo data.
    Reset {
        /// Required: without it no mutation is attempted.
        #[arg(long)]
        force: bool,
        /// Stored credential profile. Defaults to SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        credentials: Option<String>,
    },
    /// Stage the local ingestion-retry learning and review walkthrough.
    ///
    /// This fixture uses only authenticated public APIs. `seed` stops before
    /// capture; proposal review and apply remain explicit acts by the named
    /// identities.
    #[command(subcommand, name = "retry-review")]
    RetryReview(RetryReviewCommand),
}

#[derive(Subcommand)]
enum RetryReviewCommand {
    /// Create or resume the local-only fixture, stopping before capture.
    Seed {
        /// Author login profile. Defaults to SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        author_credentials: Option<String>,
        /// Distinct reviewer login profile.
        #[arg(long, default_value = "reviewer")]
        reviewer_credentials: String,
        /// Distinct administrator approver login profile.
        #[arg(long, default_value = "approver")]
        approver_credentials: String,
        /// Distinct read-only viewer login profile.
        #[arg(long, default_value = "viewer")]
        viewer_credentials: String,
        /// Repeat the exact gateway URL stored with the author credential.
        #[arg(long)]
        confirm_target: String,
        /// Print the fixture receipt as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Inspect the synthetic Session timeline and its exact source event.
    Inspect {
        #[arg(long)]
        author_credentials: Option<String>,
        /// Print machine-readable evidence.
        #[arg(long)]
        json: bool,
    },
    /// Freeze the Session, extract its candidate and propose the learning.
    Capture {
        #[arg(long)]
        author_credentials: Option<String>,
        /// Repeat the exact gateway URL stored with the author credential.
        #[arg(long)]
        confirm_target: String,
        /// Print the updated fixture receipt as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Create the Skill binding after its install and the learning are applied.
    BindSkill {
        #[arg(long)]
        author_credentials: Option<String>,
        /// Repeat the exact gateway URL stored with the author credential.
        #[arg(long)]
        confirm_target: String,
        /// Print the updated fixture receipt as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Prove the revision, provenance, binding, context selection and audit chain.
    Verify {
        #[arg(long)]
        author_credentials: Option<String>,
        /// Login profile that receives the authorised context.
        #[arg(long, default_value = "reviewer")]
        reviewer_credentials: String,
        /// Repeat the exact gateway URL stored with the author credential.
        #[arg(long)]
        confirm_target: String,
        /// Print machine-readable evidence.
        #[arg(long)]
        json: bool,
    },
    /// Read the fixture's recorded addresses and live public resources.
    Status {
        #[arg(long)]
        author_credentials: Option<String>,
        /// Print machine-readable evidence.
        #[arg(long)]
        json: bool,
    },
    /// Prove a restored target from server state alone, with one fresh reviewed write.
    VerifyRestored {
        #[arg(long)]
        author_credentials: Option<String>,
        /// Distinct login profile that reviews the fresh change and receives context.
        #[arg(long, default_value = "reviewer")]
        reviewer_credentials: String,
        /// Repeat the exact gateway URL stored with the author credential.
        #[arg(long)]
        confirm_target: String,
        /// Print machine-readable evidence.
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand)]
enum ContextCommand {
    /// Compute current authorised context without recording delivery or usage.
    Preview {
        session: synveda_types::SessionId,
        #[arg(long)]
        query: Option<String>,
        #[arg(long)]
        budget_tokens: Option<u32>,
        /// Exact local text encoding, currently `o200k_base` only.
        #[arg(long)]
        tokenizer_encoding: Option<String>,
        /// Complete caller-reported host accounting JSON file; unknown values remain omitted.
        #[arg(long)]
        host_allowance_file: Option<std::path::PathBuf>,
        /// Include governed compact/restart evidence for a supported Claude or Codex Session.
        #[arg(long)]
        restart: bool,
        /// Exact source snapshot, as SESSION_ID@EVENT_ID@PAYLOAD_HASH.
        #[arg(long, conflicts_with = "restart")]
        handoff: Option<String>,
        /// Exact current Knowledge revision to keep in full, as ITEM_ID@REVISION_ID.
        #[arg(long = "require-knowledge")]
        required_knowledge_revisions: Vec<String>,
        #[arg(long)]
        max_sensitivity: Option<synveda_types::Sensitivity>,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Read a recorded delivery with fresh source authorisation.
    Inspect {
        run: synveda_types::ContextRunId,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Fetch one exact visible Knowledge revision through the governed history API.
    Detail {
        item: synveda_types::KnowledgeItemId,
        revision: synveda_types::KnowledgeRevisionId,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum SessionCommand {
    /// Derive working state from bounded exact source pointers in a JSON file.
    TaskState {
        session: synveda_types::SessionId,
        #[arg(long)]
        file: std::path::PathBuf,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Deliver every unacknowledged event now.
    ///
    /// The hooks do this on their own schedule — `SessionStart` retries the
    /// backlog, `Stop` delivers the turn, `SessionEnd` flushes within a
    /// bounded deadline. This is the same delivery, on demand, for when a
    /// gateway has been unreachable and you would rather not wait for the
    /// next session to start.
    Flush {
        /// The spool directory. Defaults to $XDG_STATE_HOME/synveda/spool.
        #[arg(long)]
        dir: Option<std::path::PathBuf>,
        /// Name each session as it goes.
        #[arg(long)]
        verbose: bool,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// The spool itself: what is held and what has been delivered.
    #[command(subcommand)]
    Spool(SpoolCommand),
    /// Govern exact service-held source evidence through the public API.
    #[command(subcommand)]
    Source(SessionSourceCommand),
    /// Reopen one terminally failed Capture batch for one more bounded
    /// attempt cycle.
    ///
    /// The gateway decides `session.write`, refuses a batch whose frozen
    /// source or Configuration changed, and never resets its attempt count.
    /// Inspect the batch first with `GET /v1/capture-batches/{id}`.
    RetryCapture {
        batch: synveda_types::CaptureBatchId,
        /// Reuse this exact key on a retry of the same request.
        #[arg(long)]
        idempotency_key: String,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum SessionSourceCommand {
    /// Inspect logical removal and durable physical cleanup separately.
    Status {
        session: synveda_types::SessionId,
        event: synveda_types::SessionEventId,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Propose withdrawal or forgetting of the exact inspected payload.
    Control {
        session: synveda_types::SessionId,
        event: synveda_types::SessionEventId,
        #[arg(long,value_parser=["withdraw","forget"])]
        mode: String,
        #[arg(long)]
        expected_payload_hash: String,
        #[arg(long)]
        reason: String,
        /// Reuse this exact key and body on a retry.
        #[arg(long)]
        idempotency_key: String,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum SpoolCommand {
    /// What is held, per session, and since when.
    Status {
        /// The spool directory. Defaults to $XDG_STATE_HOME/synveda/spool.
        #[arg(long)]
        dir: Option<std::path::PathBuf>,
        /// Print the inventory as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Delete events this deployment has already answered for.
    ///
    /// Only acknowledged events are ever deleted, and `--acknowledged` is
    /// required rather than assumed: the one irreversible thing that can be
    /// done to an undelivered observation is delete it, so the command that
    /// reclaims disk says out loud what it is allowed to take. There is no
    /// flag that deletes undelivered events.
    Purge {
        /// Required. Delete only the events the gateway has acknowledged.
        #[arg(long)]
        acknowledged: bool,
        /// The spool directory. Defaults to $XDG_STATE_HOME/synveda/spool.
        #[arg(long)]
        dir: Option<std::path::PathBuf>,
    },
}

#[derive(Subcommand)]
enum PromptCommand {
    /// The registry at one scope: what is drafted, what is published, and
    /// whether they are the same bytes.
    List {
        /// The scope UUID.
        scope: ScopeId,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Resolve a prompt the way a consumer would: by name, walking your own
    /// placement chain nearest-first, unless you name a scope.
    ///
    /// `--commit` is the consumer's pin — the version you were built
    /// against — and it is refused, naming both commits, if a rewind has
    /// since taken it off the channel (ADR-0049 decision 10).
    Show {
        /// The prompt's name, e.g. `support/triage-reply`.
        name: String,
        /// Resolve at this scope instead of walking your chain. Required
        /// with --draft and with --commit.
        #[arg(long)]
        scope: Option<ScopeId>,
        /// Read the authoring copy at --scope rather than the reviewed
        /// version. Unreviewed by construction.
        #[arg(long)]
        draft: bool,
        /// Pin to a commit that scope's channel has held.
        #[arg(long)]
        commit: Option<String>,
        /// Render with these values, `name=value`. A missing required
        /// variable and an undeclared value are both refusals.
        #[arg(long = "var", value_name = "NAME=VALUE")]
        values: Vec<String>,
        /// Print the gateway's answer verbatim.
        #[arg(long)]
        json: bool,
        /// Print only the prompt (or the render) — for piping.
        #[arg(long)]
        quiet: bool,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Write a draft: create it, or replace the content of the one that is
    /// there. This moves nothing a consumer reads.
    Author {
        /// The prompt's name, e.g. `support/triage-reply`.
        name: String,
        /// The scope that will stand behind it.
        #[arg(long)]
        scope: ScopeId,
        /// The template, read from a file. `-` reads standard input.
        #[arg(long)]
        file: String,
        /// One line, read in a listing and at review.
        #[arg(long, default_value = "")]
        description: String,
        /// Declare a variable: `name` (required) or `name=default`
        /// (optional). The schema must agree with the template exactly.
        #[arg(long = "var", value_name = "NAME[=DEFAULT]")]
        variables: Vec<String>,
        /// public | internal | confidential. Defaults to internal;
        /// `restricted` is refused — nothing in the product mints that tier
        /// for an authored asset.
        #[arg(long)]
        sensitivity: Option<String>,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Open the review that can carry a draft onto a scope's published
    /// channel. Everything after this is `synveda proposal`.
    Propose {
        /// The prompt's name.
        name: String,
        /// The scope whose channel would move. Requirements resolve here.
        #[arg(long)]
        scope: ScopeId,
        /// What this proposes, in one line. Defaults to the name.
        #[arg(long)]
        title: Option<String>,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum SkillCommand {
    /// List stable Skill aggregates and their current immutable versions.
    List {
        /// Restrict the listing to this governing scope.
        #[arg(long)]
        scope: Option<ScopeId>,
        /// Print JSON.
        #[arg(long)]
        json: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Inspect one exact immutable version by tenant-unique bundle name.
    Show {
        /// Agent Skills bundle name.
        name: String,
        /// Inspect this immutable version instead of the current one.
        #[arg(long)]
        version: Option<synveda_types::SkillVersionId>,
        /// Print JSON.
        #[arg(long)]
        json: bool,
        /// Suppress the connection banner.
        #[arg(long)]
        quiet: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Install or update a complete Agent Skills-compatible directory.
    ///
    /// The mutation is a typed VedaFlow change. Content changes create an
    /// immutable version; the command never edits a version in place.
    Import {
        /// Directory holding SKILL.md and its text resources/scripts.
        dir: std::path::PathBuf,
        /// Scope governing the stable Skill aggregate.
        #[arg(long)]
        scope: ScopeId,
        /// Override the directory-derived bundle name.
        #[arg(long)]
        name: Option<String>,
        /// public | internal | confidential.
        #[arg(long)]
        sensitivity: Option<String>,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Import every Agent Skills directory under a folder from one Git commit.
    ///
    /// Bytes come from the commit, never the working tree, and each new
    /// version records the commit as `git` provenance. Every skill is checked
    /// before any change opens; unchanged skills open none.
    ImportGit {
        /// Folder inside a Git work tree; each directory under it holding
        /// SKILL.md is one skill, named after its directory.
        folder: std::path::PathBuf,
        /// Scope governing the stable Skill aggregates.
        #[arg(long)]
        scope: ScopeId,
        /// Commit to import from.
        #[arg(long, default_value = "HEAD")]
        rev: String,
        /// public | internal | confidential.
        #[arg(long)]
        sensitivity: Option<String>,
        /// Report what would change without opening changes.
        #[arg(long)]
        dry_run: bool,
        /// Print JSON.
        #[arg(long)]
        json: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Materialise the exact version enabled at a project/principal scope.
    Install {
        /// Tenant-unique Agent Skills bundle name.
        name: String,
        /// Project or principal scope whose binding authorises exposure.
        #[arg(long)]
        scope: ScopeId,
        /// Supported client layout.
        #[arg(long, default_value = "claude-code")]
        client: String,
        /// Write under this directory instead of the client's default root.
        #[arg(long)]
        root: Option<std::path::PathBuf>,
        /// Print the receipt as JSON.
        #[arg(long)]
        json: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
    /// List exact immutable versions enabled by bindings at a scope.
    Available {
        /// Project or principal scope whose bindings resolve.
        #[arg(long)]
        scope: ScopeId,
        /// Print JSON.
        #[arg(long)]
        json: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Reconcile a supported client root to one scope's enabled bindings.
    Sync {
        /// Project or principal scope whose bindings resolve.
        #[arg(long)]
        scope: ScopeId,
        /// Supported client layout.
        #[arg(long, default_value = "claude-code")]
        client: String,
        /// Write under this directory instead of the client's default root.
        #[arg(long)]
        root: Option<std::path::PathBuf>,
        /// Report changes without writing.
        #[arg(long)]
        dry_run: bool,
        /// Print JSON.
        #[arg(long)]
        json: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum SourcesCommand {
    /// List sources from effective governed Configuration.
    List {
        project: synveda_types::ProjectId,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Inspect the latest complete observation and runtime receipt.
    Status {
        project: synveda_types::ProjectId,
        source: String,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Queue a read in the worker; this does not publish Knowledge.
    Refresh {
        project: synveda_types::ProjectId,
        source: String,
        #[arg(long)]
        idempotency_key: String,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum OkfCommand {
    /// Control exact imported evidence through governed public APIs.
    #[command(subcommand)]
    Source(OkfSourceCommand),
    /// Validate a local OKF v0.2 directory or archive without contacting a gateway.
    Validate {
        /// Directory, .zip, .tar, .tar.gz or .tgz bundle.
        path: std::path::PathBuf,
        /// Treat a directory as a checked-out Git tree at this explicit revision.
        #[arg(long)]
        source_revision: Option<String>,
        /// Print the complete inspection as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Inspect artifacts, exact types, extension metadata and proposed mappings locally.
    Inspect {
        /// Directory, .zip, .tar, .tar.gz or .tgz bundle.
        path: std::path::PathBuf,
        /// Treat a directory as a checked-out Git tree at this explicit revision.
        #[arg(long)]
        source_revision: Option<String>,
        /// Print the complete inspection as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Plan an import and optionally materialise reviewable candidates.
    Import {
        /// Directory, .zip, .tar, .tar.gz or .tgz bundle.
        path: std::path::PathBuf,
        /// Project receiving the immutable plan and candidate batch.
        #[arg(long)]
        project: synveda_types::ProjectId,
        /// Persist the immutable plan only; create no capture candidates.
        #[arg(long)]
        dry_run: bool,
        /// Treat a directory as a checked-out Git tree at this explicit revision.
        #[arg(long)]
        source_revision: Option<String>,
        /// Print the public API response as JSON.
        #[arg(long)]
        json: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Export current visible project Knowledge as a new deterministic directory.
    Export {
        /// Project whose current visible Knowledge enters the bundle.
        #[arg(long)]
        project: synveda_types::ProjectId,
        /// New output directory. Existing paths are never overwritten.
        #[arg(long)]
        output: std::path::PathBuf,
        /// Export only these Knowledge items. Repeatable; empty means all visible current items.
        #[arg(long = "item")]
        item_ids: Vec<synveda_types::KnowledgeItemId>,
        /// Print the completed export summary as JSON.
        #[arg(long)]
        json: bool,
        /// Credential profile.
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum OkfSourceCommand {
    /// Inspect logical removal and checked physical cleanup.
    Status {
        job: synveda_types::ImportJobId,
        artifact: synveda_types::ImportArtifactId,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Propose withdrawal or forgetting of exact admitted bytes.
    Control {
        job: synveda_types::ImportJobId,
        artifact: synveda_types::ImportArtifactId,
        #[arg(long,value_parser=["withdraw","forget"])]
        mode: String,
        #[arg(long)]
        expected_content_hash: String,
        #[arg(long)]
        reason: String,
        #[arg(long)]
        idempotency_key: String,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum ConfigurationCommand {
    /// List the canonical personal, team and enterprise source documents.
    Templates {
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// List stable Configuration aggregates.
    List {
        /// Restrict to the scope that governs the aggregate.
        #[arg(long)]
        scope: Option<ScopeId>,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Inspect one aggregate and all visible immutable versions.
    Show {
        id: synveda_types::ConfigurationArtifactId,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Resolve the exact Configuration effective at a scope.
    Effective {
        scope: ScopeId,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Compare two immutable versions of one aggregate.
    Compare {
        id: synveda_types::ConfigurationArtifactId,
        #[arg(long)]
        from: synveda_types::ConfigurationVersionId,
        #[arg(long)]
        to: synveda_types::ConfigurationVersionId,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Create an aggregate from one template or a complete JSON document.
    Create {
        #[arg(long)]
        scope: ScopeId,
        #[arg(long)]
        name: String,
        #[arg(long, required_unless_present = "file", conflicts_with = "file")]
        template: Option<synveda_types::configuration::ConfigurationTemplate>,
        #[arg(
            long,
            required_unless_present = "template",
            conflicts_with = "template"
        )]
        file: Option<std::path::PathBuf>,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Publish a complete document as a new immutable version.
    Publish {
        id: synveda_types::ConfigurationArtifactId,
        #[arg(long)]
        expected_version: synveda_types::ConfigurationVersionId,
        #[arg(long)]
        file: std::path::PathBuf,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// List revisioned bindings written at one exact scope.
    Bindings {
        scope: ScopeId,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Bind an artifact at a scope, following current unless a version is pinned.
    Bind {
        #[arg(long)]
        scope: ScopeId,
        #[arg(long)]
        artifact: synveda_types::ConfigurationArtifactId,
        #[arg(long)]
        version: Option<synveda_types::ConfigurationVersionId>,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Enable, disable, pin or unpin a binding under its exact revision.
    UpdateBinding {
        id: synveda_types::ConfigurationBindingId,
        #[arg(long)]
        expected_revision: u64,
        #[arg(long)]
        artifact: synveda_types::ConfigurationArtifactId,
        #[arg(long)]
        version: Option<synveda_types::ConfigurationVersionId>,
        #[arg(long, required_unless_present = "disable", conflicts_with = "disable")]
        enable: bool,
        #[arg(long, required_unless_present = "enable", conflicts_with = "enable")]
        disable: bool,
        #[arg(long)]
        reason: String,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Pin a binding to an older immutable version.
    Rollback {
        id: synveda_types::ConfigurationBindingId,
        #[arg(long)]
        expected_revision: u64,
        #[arg(long)]
        version: synveda_types::ConfigurationVersionId,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum ContextPackCommand {
    /// The registry at one scope: every pack, its documents, and whether
    /// what a session composes is what was last written.
    List {
        /// The scope UUID.
        scope: ScopeId,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Write a bundle: create it, or replace the documents named here.
    /// This moves nothing a session composes.
    ///
    /// The server chunks, scans for secrets and embeds every document
    /// whose bytes moved — so a re-run over an unchanged bundle costs one
    /// address lookup per file and no vectors at all.
    Author {
        /// The pack's name — one segment, e.g. `payments`.
        name: String,
        /// The scope that will stand behind it.
        #[arg(long)]
        scope: ScopeId,
        /// A document to put in it. Repeatable.
        #[arg(long = "file", value_name = "PATH", required = true)]
        files: Vec<std::path::PathBuf>,
        /// Name documents by their path relative to this directory, so a
        /// bundle keeps the shape it has on disk.
        #[arg(long)]
        root: Option<std::path::PathBuf>,
        /// One line, read in a listing and at review.
        #[arg(long, default_value = "")]
        description: String,
        /// public | internal | confidential. Defaults to internal;
        /// `restricted` is refused — nothing in the product mints that tier
        /// for an authored asset.
        #[arg(long)]
        sensitivity: Option<String>,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Open the review that can carry a bundle onto a scope's published
    /// channel. Everything after this is `synveda proposal`.
    Propose {
        /// The pack's name.
        name: String,
        /// The scope whose channel would move. Requirements resolve here —
        /// and under `regulated-strict` above a team that is a curator and
        /// a steward, two distinct people (ADR-0050 decision 15).
        #[arg(long)]
        scope: ScopeId,
        /// What this proposes, in one line. Defaults to the name.
        #[arg(long)]
        title: Option<String>,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum ChannelCommand {
    /// What stands at a scope: each channel, where it points, and the
    /// pin holding its readers if there is one.
    Status {
        /// The scope UUID.
        scope: ScopeId,
        /// Print the gateway's answer verbatim.
        #[arg(long)]
        json: bool,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// The states a channel has held, newest first — the menu a rewind is
    /// chosen from. Everything listed but the head is a legal `--to`, and
    /// nothing outside the listing is (ADR-0036 decisions 1 and 11).
    History {
        /// The scope UUID.
        scope: ScopeId,
        /// Which authored-artifact channel, as its ref name (for example
        /// `prompt/published`).
        #[arg(long)]
        channel: String,
        /// How many states, 1..=200.
        #[arg(long)]
        limit: Option<u32>,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Rewind a channel to a state it has already held. Every session
    /// that starts afterwards composes that state; nothing else has to
    /// happen, and nothing can be installed that was not approved when it
    /// was published.
    Rollback {
        /// The scope UUID.
        scope: ScopeId,
        /// The commit being abandoned — the head as `history` showed it.
        /// Required: a rewind is a decision about which state to leave,
        /// and that decision is stale if someone else moved the ref.
        #[arg(long)]
        from: String,
        /// The state to install: one of the commits `history` lists.
        #[arg(long)]
        to: String,
        /// Why. An auditor reads this, and so does whoever asks next week
        /// why an artifact stopped being published.
        #[arg(long)]
        message: String,
        #[arg(long)]
        channel: String,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Hold what a channel serves at a commit. Publications keep landing
    /// and the channel keeps advancing; what stops moving is what readers
    /// compose (ADR-0036 decision 6).
    Pin {
        /// The scope UUID.
        scope: ScopeId,
        /// The commit to hold readers at — one of the commits `history`
        /// lists, the head included.
        #[arg(long)]
        commit: String,
        /// Why this scope is holding its readers. The pin's only record:
        /// the ref carries who and when and nothing else.
        #[arg(long)]
        reason: String,
        #[arg(long)]
        channel: String,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Release the hold. Readers catch up to the channel's head on their
    /// next session.
    Unpin {
        /// The scope UUID.
        scope: ScopeId,
        /// Why the hold is being released.
        #[arg(long)]
        reason: String,
        #[arg(long)]
        channel: String,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum ProposalCommand {
    /// List proposals, newest first.
    ///
    /// Without `--scope` this is a tenant-wide listing, which the packs
    /// grant to tenant-wide review and admin roles only; a curator bound
    /// at one team passes `--scope` instead.
    List {
        /// Restrict to proposals targeting this scope.
        #[arg(long)]
        scope: Option<ScopeId>,
        /// Restrict to one stored state (open/rejected/withdrawn/
        /// published). `approved` is computed, not stored: filter on
        /// `open` and read each row's state.
        #[arg(long)]
        state: Option<ProposalState>,
        /// How many, 1..=500.
        #[arg(long)]
        limit: Option<i64>,
        /// Print the gateway's answer verbatim.
        #[arg(long)]
        json: bool,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Show one proposal in full: what it needs, who has acted, and what
    /// publishing it would do to the target's channel — with a diff.
    Show {
        /// The proposal UUID.
        id: ProposalId,
        /// Print the gateway's answer verbatim.
        #[arg(long)]
        json: bool,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Walk the open proposals one at a time, rendering each in full and
    /// asking for a verdict. Oldest first. End of input casts nothing.
    Review {
        /// Review just this one.
        id: Option<ProposalId>,
        /// Restrict the queue to one scope.
        #[arg(long)]
        scope: Option<ScopeId>,
        /// How many to queue, 1..=500.
        #[arg(long)]
        limit: Option<i64>,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Approve one proposal.
    Approve {
        /// The proposal UUID.
        id: ProposalId,
        /// What you want to say about it.
        #[arg(long)]
        comment: Option<String>,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Reject one proposal, with a reason. Terminal — a revision is a new
    /// proposal.
    Reject {
        /// The proposal UUID.
        id: ProposalId,
        /// Why. Mandatory: a rejection an auditor cannot read the reason
        /// for is not a review.
        #[arg(long)]
        reason: String,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Close your own proposal without a verdict. The proposer's act; a
    /// reviewer rejects with a reason instead.
    Withdraw {
        /// The proposal UUID.
        id: ProposalId,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Run an approved proposal's effect: move the target's published
    /// channel. A separate act from the deciding approval by design
    /// (ADR-0032 decision 9) — it takes `ChannelPublish` and `KnowledgeRead`
    /// at the target, which the deciding reviewer may not hold.
    Publish {
        /// The proposal UUID.
        id: ProposalId,
        #[arg(long)]
        profile: Option<String>,
    },
    /// Run an approved proposal's typed effect. The gateway
    /// repeats PDP and revision checks before applying it.
    Apply {
        /// The proposal UUID.
        id: ProposalId,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum McpCommand {
    /// Write a client's own config so it launches this server (ADR-0057
    /// decision 10).
    ///
    /// The acceptance criterion is "works in", and "paste this JSON into
    /// that file" is exactly where two clients diverge into a support
    /// burden nobody can test — so the product writes the file and says
    /// what it wrote.
    ///
    /// It changes one key. Your other MCP servers, and everything else in
    /// the file, are written back as they were found; an existing
    /// `synveda` entry that differs is refused rather than replaced.
    Install {
        /// Which client to configure. Pass an unknown name to be told the
        /// ones this installation knows.
        ///
        /// The list is data, not code: it ships in the binary and
        /// `~/.config/synveda/mcp-clients.jsonc` adds to it or overrides
        /// it, so a client we have never heard of needs a file rather than
        /// a release (seed §2 principle 6).
        ///
        /// Claude Code is absent on purpose — its plugin already carries
        /// the entry, and carries it with the write tool switched off.
        #[arg(long)]
        client: String,
        /// Write this file instead of the client's own — a project-level
        /// `.cursor/mcp.json` or `.zed/settings.json`, or a layout this
        /// release has not heard of.
        #[arg(long)]
        config: Option<std::path::PathBuf>,
        /// Report what would change and write nothing.
        #[arg(long)]
        dry_run: bool,
        /// Replace an existing `synveda` entry that differs from this one.
        #[arg(long)]
        force: bool,
        /// Print the entry as JSON and write nothing — for a client this
        /// release does not know, or a config kept somewhere unusual.
        #[arg(long)]
        print: bool,
        /// Credential profile the generated entry names. Defaults to
        /// $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Remove our entry from a client's config (ADR-0067
    /// decision 3) — the exact mirror of `install`.
    ///
    /// It takes out the one key we own and writes every other byte back as
    /// it found it: your other MCP servers survive, and a hand-maintained
    /// JSONC file keeps its comments and its layout. That is the promise
    /// `install` makes in the other direction, and half a promise is not
    /// one.
    Uninstall {
        /// Which client to edit. Pass an unknown name to be told the ones
        /// this installation knows.
        #[arg(long)]
        client: String,
        /// Edit this file instead of the client's own.
        #[arg(long)]
        config: Option<std::path::PathBuf>,
        /// Report what would change and write nothing.
        #[arg(long)]
        dry_run: bool,
    },
}

#[derive(Subcommand)]
enum PluginCommand {
    /// Install the plugin into a client, through that client's own
    /// installer.
    ///
    /// Claude Code reads plugins from *marketplaces* it has been told
    /// about, not from a directory dropped under `~/.claude/plugins/`. This
    /// adds the marketplace an installed release carries and installs the
    /// one plugin in it, by running `claude plugin` — so its state stays
    /// its own to manage.
    Install {
        /// Which client to install into. Pass an unknown name to be told
        /// the ones this release knows.
        #[arg(long, default_value = "claude-code")]
        client: String,
        /// A marketplace directory to install from, instead of the one an
        /// installed release carries. `scripts/package-plugin.sh` produces
        /// one from a checkout.
        #[arg(long)]
        from: Option<std::path::PathBuf>,
        /// Report the commands that would run and run neither.
        #[arg(long)]
        dry_run: bool,
        /// Reinstall over an existing `synveda@synveda`.
        #[arg(long)]
        force: bool,
        /// Claude Code's installation scope.
        #[arg(long, default_value = "user", value_parser = ["user", "project", "local"])]
        scope: String,
    },
    /// Remove one Claude Code plugin registration (ADR-0065 amendment 11).
    ///
    /// Removes the exact scope using Claude's native CLI. Persistent plugin
    /// data and the shared marketplace are retained. Restart the harness to
    /// unload an already-running plugin.
    Uninstall {
        /// Which client to remove it from.
        #[arg(long, default_value = "claude-code")]
        client: String,
        /// Report what would run and change nothing.
        #[arg(long)]
        dry_run: bool,
        /// Claude Code's installation scope; project/local use the current repository.
        #[arg(long, default_value = "user", value_parser = ["user", "project", "local"])]
        scope: String,
    },
}

#[derive(Subcommand)]
enum AuthCommand {
    /// Print a currently-valid bearer for the profile, refreshing it
    /// through the gateway first if it has expired. Exits non-zero when
    /// there is nothing to print and says what to run.
    Token {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else
        /// `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Print the token with its expiry, tenant, and gateway as one
        /// JSON object — the shape the Claude Code adapter reads.
        #[arg(long)]
        json: bool,
    },
    /// Forget a profile's credentials.
    Logout {
        /// Credential profile to forget.
        #[arg(long)]
        profile: Option<String>,
        /// Forget every profile.
        #[arg(long, conflicts_with = "profile")]
        all: bool,
        /// First record this profile's bearer (`token`) or its whole issuer
        /// sign-in (`family`) as revoked at the gateway. Without it, logout
        /// is local only.
        #[arg(long, conflicts_with = "all", value_parser = ["token", "family"])]
        revoke: Option<String>,
    },
    /// List your own console sessions (ADR-0130). CLI logins are not listed.
    Sessions {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// The previous page's cursor.
        #[arg(long)]
        after: Option<String>,
        /// Print the public response as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Revoke one of your console sessions by its listed id.
    RevokeSession {
        /// The session id from `synveda auth sessions`.
        id: String,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
    },
    /// Revoke all of your console sessions, in bounded batches.
    RevokeAllSessions {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Print the final progress as JSON.
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand)]
enum AuditCommand {
    /// Ask the governed audit API to verify the caller's tenant chain.
    Verify {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Print the public response as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Print the caller's most recent policy-visible events.
    Tail {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// How many events.
        #[arg(long, default_value_t = 20)]
        limit: i64,
        /// Print the complete cursor-page response as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Search policy-visible audit events through structured content-free filters.
    Events {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Exact acting subject.
        #[arg(long)]
        actor_subject: Option<String>,
        /// Exact audit action.
        #[arg(long)]
        action: Option<String>,
        /// Exact outcome (`allow`, `deny`, `success`, or `failure`).
        #[arg(long)]
        outcome: Option<String>,
        /// Exact content-free resource string.
        #[arg(long)]
        resource: Option<String>,
        /// Inclusive RFC 3339 occurrence-time bound.
        #[arg(long)]
        from: Option<String>,
        /// Exclusive RFC 3339 occurrence-time bound.
        #[arg(long)]
        until: Option<String>,
        /// Governed artifact family.
        #[arg(long)]
        artifact_family: Option<String>,
        /// Stable governed artifact id.
        #[arg(long, requires = "artifact_family")]
        artifact_id: Option<String>,
        /// Exact immutable artifact version.
        #[arg(long, requires = "artifact_family")]
        artifact_version: Option<String>,
        /// Exact session id.
        #[arg(long)]
        session_id: Option<String>,
        /// Exact context-run id.
        #[arg(long)]
        context_run_id: Option<String>,
        /// Forward keyset cursor.
        #[arg(long, default_value_t = 0)]
        after: i64,
        /// Maximum page size.
        #[arg(long, default_value_t = 50)]
        limit: i64,
        /// Print the complete cursor-page response as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Reconstruct content-free Knowledge evidence at valid and transaction times.
    Knowledge {
        /// Subject whose served Knowledge is being reconstructed.
        subject: String,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Valid-time instant, RFC 3339. Defaults to `as-known-at`.
        #[arg(long)]
        valid_at: Option<String>,
        /// Transaction-time instant, RFC 3339. Defaults to now.
        #[arg(long)]
        as_known_at: Option<String>,
        /// Reverse keyset cursor (exclusive audit sequence).
        #[arg(long)]
        before: Option<i64>,
        /// Maximum page size.
        #[arg(long, default_value_t = 50)]
        limit: i64,
        /// Print the complete temporal response as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Export one frozen tenant-bound chain prefix for offline verification.
    Export {
        /// Destination JSON file; an existing file is never overwritten.
        #[arg(long)]
        output: std::path::PathBuf,
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Cursor page size used while assembling the frozen prefix.
        #[arg(long, default_value_t = 1000)]
        page_size: i64,
    },
    /// Verify a previously exported chain without contacting Synveda.
    VerifyExport {
        /// Export JSON file.
        path: std::path::PathBuf,
        /// Print the verification summary as JSON.
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand)]
enum DbCommand {
    /// Print the administrator setup script for a customer-operated server.
    ///
    /// The script is rendered from SYNVEDA_DATABASE_ROLES(_FILE), detects the
    /// PostgreSQL 14-18 major itself and connects to no database here.
    SetupSql {
        /// Application database the script creates or converges.
        #[arg(long, default_value = "synveda")]
        database: String,
    },
    /// Prove migrator, gateway and worker files select one writable database.
    Preflight,
    /// Apply migrations, or check candidate compatibility without writes.
    Migrate {
        /// Verify the existing schema/authority contract without migrating.
        #[arg(long)]
        check: bool,
    },
    /// Verify one restored tenant's audit chain and KMS custody without writes.
    RecoveryVerify {
        /// Tenant whose restored chain and wrapped key must be readable.
        #[arg(long)]
        tenant: TenantId,
        /// Require the supplied key to be cryptographically refused.
        #[arg(long)]
        expect_key_refusal: bool,
    },
}

#[derive(Subcommand)]
enum ScopeCommand {
    /// One level of the tenant's scope tree, or a scope's whole subtree.
    List {
        /// Anchor scope UUID. Defaults to the tenant root.
        #[arg(long)]
        under: Option<ScopeId>,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// One scope, with its path.
    Show {
        /// Scope UUID.
        id: ScopeId,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Create a scope under a parent you may write to.
    ///
    /// `kind` is one of the governed shapes: `org_unit`, `workspace`,
    /// `project` (the old org/division/department/team/user vocabulary is
    /// gone and fails here by name).
    Create {
        /// Parent scope UUID. Required — the tenant root is minted by the
        /// substrate, not created here.
        #[arg(long)]
        parent: ScopeId,
        /// Shape: org_unit, workspace, project.
        #[arg(long)]
        kind: String,
        /// Human-stable handle, unique among siblings, immutable.
        #[arg(long)]
        slug: String,
        /// Display name.
        #[arg(long)]
        name: String,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Move a scope — and its whole subtree — under a new parent.
    Move {
        /// The scope to move.
        id: ScopeId,
        /// The destination parent.
        #[arg(long)]
        parent: ScopeId,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Draw the tenant's whole scope tree.
    Tree {
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand)]
enum DirectoryCommand {
    /// What the last pull pass did — and, when the circuit breaker
    /// refused, how many people it declined to seal.
    Status {
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Store this tenant's directory configuration, sealed under its own
    /// key (ADR-0064 decision 9).
    ///
    /// A tenant with one of these is pulled with it; a tenant without one
    /// falls back to the deployment's `SYNVEDA_OIDC_ISSUERS` entry. This is
    /// what lets one deployment pull two tenants from two directories, the
    /// limitation the earlier single-issuer setup had.
    ///
    /// The whole configuration is sealed, not only the secret, so a
    /// credential and the host it is presented to cannot disagree.
    SetCredential {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// A file holding the connector JSON, or `-` for stdin. A path
        /// rather than an argument, because an argument is in the shell
        /// history and in `ps`.
        #[arg(long)]
        config: std::path::PathBuf,
    },
    /// Revoke this tenant's stored directory configuration. Its stable
    /// reference remains fail-closed and does not fall back to deployment
    /// configuration.
    ClearCredential {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
    },
    /// Authorise the next complete pass to seal past the breaker.
    ///
    /// Bounded by `--ceiling`, and spent by the first pass that uses it: a
    /// pass proposing more than the ceiling refuses again rather than
    /// rounding down, and the authorisation does not survive into the next
    /// directory failure.
    AuthoriseSeals {
        /// The most this authorisation permits a pass to seal.
        #[arg(long)]
        ceiling: i32,
        /// Why. Recorded on the chain with your name against it.
        #[arg(long)]
        reason: String,
        /// How long it stands, in hours. Capped at 24; defaults to 2.
        #[arg(long)]
        hours: Option<f64>,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand)]
enum ScimCommand {
    /// Issue, list and revoke provisioning credentials.
    #[command(subcommand)]
    Token(ScimTokenCommand),
}

#[derive(Subcommand)]
enum ScimTokenCommand {
    /// Issue a credential and print it **once**.
    Issue {
        /// What an operator recognises it by when deciding to rotate.
        #[arg(long)]
        label: String,
        /// How long it lives, in days. Capped at 365; defaults to 90.
        #[arg(long)]
        days: Option<i64>,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Every credential this tenant has ever been issued, revoked and
    /// expired ones included — rotation is a decision about a history.
    List {
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Revoke one. A stamp rather than a delete: what it did stays
    /// answerable from the chain, named by this id.
    Revoke {
        /// The credential id, as `list` shows it.
        id: String,
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum RelaxationCommand {
    /// Policy-visible current or historical relaxations.
    List {
        #[arg(long)]
        scope: Option<ScopeId>,
        #[arg(long)]
        status: Option<String>,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Show the current aggregate and immutable version history.
    Show {
        id: synveda_types::RelaxationId,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Open a governed create change.
    Create {
        #[arg(long)]
        scope: ScopeId,
        #[arg(long)]
        subject: IdentityId,
        #[arg(long, default_value = "knowledge.read")]
        action: String,
        #[arg(long, default_value = "internal")]
        max_sensitivity: String,
        #[arg(long)]
        start: String,
        #[arg(long)]
        end: String,
        #[arg(long)]
        reason: String,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Publish a replacement immutable version.
    Revise {
        id: synveda_types::RelaxationId,
        #[arg(long)]
        expected: synveda_types::RelaxationVersionId,
        #[arg(long)]
        subject: IdentityId,
        #[arg(long, default_value = "knowledge.read")]
        action: String,
        #[arg(long, default_value = "internal")]
        max_sensitivity: String,
        #[arg(long)]
        start: String,
        #[arg(long)]
        end: String,
        #[arg(long)]
        reason: String,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// End a current immutable version early through VedaFlow.
    Revoke {
        id: synveda_types::RelaxationId,
        #[arg(long)]
        expected: synveda_types::RelaxationVersionId,
        #[arg(long)]
        reason: String,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand)]
enum TenantCommand {
    /// Admit a tenant; prints the created tenant as JSON.
    ///
    /// Provisions the tenant's encryption key in the same breath when a KEK
    /// is configured (ADR-0064). A deployment with no `SYNVEDA_KMS_KEY`
    /// still admits the tenant and says what is missing — the key plane is
    /// fail-closed, not fail-to-admit — and `tenant key provision` fills it
    /// in later.
    Create {
        /// Human-stable handle: lowercase, hyphenated, unique.
        #[arg(long)]
        slug: String,
        /// Display name.
        #[arg(long)]
        name: String,
        /// Admit in suspended state (its tokens will not resolve).
        #[arg(long)]
        suspended: bool,
        /// Evaluation fixture only: establish this out-of-band HS256 subject
        /// as the first administrator in the same audited admission.
        #[cfg(feature = "eval-fixture")]
        #[arg(long, hide = true)]
        dev_administrator_subject: Option<String>,
    },
    /// Converge one deployment-owned tenant admission by exact UUID.
    ///
    /// This is the idempotent form used by deployment bootstrap jobs. It
    /// creates through the same audited break-glass transaction as `create`,
    /// and a rerun succeeds only when UUID, slug, name and active status are
    /// byte-for-byte the expected admission.
    Converge {
        /// Stable deployment-owned UUIDv7.
        #[arg(long)]
        id: TenantId,
        /// Human-stable handle: lowercase, hyphenated, unique.
        #[arg(long)]
        slug: String,
        /// Display name.
        #[arg(long)]
        name: String,
    },
    /// Suspend an active tenant (ADR-0157).
    ///
    /// Waits for the tenant's admitted transactions, then refuses every new
    /// request, login and stored credential on every replica and every later
    /// transaction of work admitted earlier. Repeating it changes nothing.
    Suspend {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// Closed reason recorded on the tenant's audit chain.
        #[arg(long, value_enum)]
        reason: tenant_lifecycle::ReasonCode,
    },
    /// Resume a suspended tenant after its stored policy packs compile and
    /// the configured KMS opens every stored tenant key generation.
    Resume {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// Closed reason recorded on the tenant's audit chain.
        #[arg(long, value_enum)]
        reason: tenant_lifecycle::ReasonCode,
    },
    /// Irreversibly delete a suspended tenant's rows (ADR-0157).
    ///
    /// Follows the interim fixture retention rules: the tenant row remains as
    /// a tombstone with its audit chain and erasure operations. Not
    /// production-qualified. Runs in bounded steps; an interrupted run commits
    /// whole steps and a rerun continues. Prints a content-free receipt.
    Erase {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// Closed reason recorded on the tenant's audit chain.
        #[arg(long, value_enum)]
        reason: tenant_lifecycle::ReasonCode,
        /// Acknowledge that erasure cannot be undone.
        #[arg(long)]
        force: bool,
        /// Acknowledge the interim fixture retention rules of ADR-0157.
        #[arg(long)]
        fixture_rules: bool,
        /// Rows one statement deletes.
        #[arg(long, default_value_t = tenant_lifecycle::DEFAULT_ERASURE_CHUNK)]
        chunk_rows: u32,
        /// Stop this run after this many seconds; a rerun continues.
        #[arg(long, default_value_t = tenant_lifecycle::DEFAULT_ERASURE_TIMEOUT_SECONDS)]
        timeout_seconds: u64,
    },
    /// Count one tenant's rows in every tenant-bearing table and name every
    /// copy held outside the database. Read-only; any database role that can
    /// read the tenant under forced RLS may run it.
    Inventory {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// Stop counting a table at this many rows.
        #[arg(long, default_value_t = tenant_lifecycle::DEFAULT_INVENTORY_CAP)]
        cap: u64,
        /// Print the inventory as JSON.
        #[arg(long)]
        json: bool,
    },
    /// The portable sealed tenant archive (ADR-0157).
    #[command(subcommand)]
    Archive(TenantArchiveCommand),
    /// A tenant's encryption keys (ADR-0064).
    #[command(subcommand)]
    Key(TenantKeyCommand),
    /// Stable, scope-bound sealed tenant-secret references.
    #[command(subcommand)]
    Secret(TenantSecretCommand),
    /// Write a sealed archive of a tenant's Knowledge history and audit chain.
    ///
    /// The AC's artefact: unreadable without that tenant's key. Sealed under
    /// a fresh per-archive key wrapped by the tenant's, so handing somebody
    /// an export does not hand them the key to the tenant's live secrets.
    ///
    /// This is not the portable archive — there is no re-import, no
    /// assets and no destruction certificate here.
    Export {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// Where to write the archive.
        #[arg(long)]
        out: std::path::PathBuf,
    },
    /// Open a sealed archive, printing its contents.
    ExportOpen {
        /// The archive to open.
        #[arg(long)]
        archive: std::path::PathBuf,
    },
    /// Print an archive's cleartext header without opening it: whose it is,
    /// how big, which key generation. What a backup vault's index needs.
    ExportDescribe {
        /// The archive to describe.
        #[arg(long)]
        archive: std::path::PathBuf,
    },
}

#[derive(Subcommand)]
enum TenantArchiveCommand {
    /// Write one consistent snapshot of a tenant to a new sealed archive.
    ///
    /// Runs as a configured database administrator that bypasses row
    /// security, so retained rows hidden from product roles are included,
    /// and needs the KEK that wraps the tenant's current key. The archive is published by an atomic,
    /// never-overwriting rename only after its final frame is durable.
    Export {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// Where to publish the archive. Refused if it already exists.
        #[arg(long)]
        out: std::path::PathBuf,
        /// Refuse to write more than this many bytes.
        #[arg(long, default_value_t = tenant_archive::DEFAULT_MAX_BYTES)]
        max_bytes: u64,
        /// Refuse to run longer than this.
        #[arg(long, default_value_t = tenant_archive::DEFAULT_TIMEOUT_SECONDS)]
        timeout_seconds: u64,
    },
    /// Authenticate every frame and check the manifest. Needs the KEK, not a
    /// database.
    Verify {
        /// The archive to verify.
        #[arg(long)]
        archive: std::path::PathBuf,
        /// Refuse an archive larger than this.
        #[arg(long, default_value_t = tenant_archive::DEFAULT_MAX_BYTES)]
        max_bytes: u64,
        /// Refuse to run longer than this.
        #[arg(long, default_value_t = tenant_archive::DEFAULT_TIMEOUT_SECONDS)]
        timeout_seconds: u64,
    },
    /// Restore an archive's tenant, suspended, into this deployment.
    ///
    /// Runs as a configured database administrator. The deployment must be
    /// at the archive's schema epoch, baseline and head and must not hold the
    /// tenant or its slug. Gateway and worker
    /// processes must be stopped. Nothing is written unless every frame
    /// authenticates, and the restore is one transaction.
    Import {
        /// The archive to restore.
        #[arg(long)]
        archive: std::path::PathBuf,
        /// Refuse an archive larger than this.
        #[arg(long, default_value_t = tenant_archive::DEFAULT_MAX_BYTES)]
        max_bytes: u64,
        /// Refuse to run longer than this.
        #[arg(long, default_value_t = tenant_archive::DEFAULT_TIMEOUT_SECONDS)]
        timeout_seconds: u64,
        /// How long to wait for gateway and worker sessions to close.
        #[arg(long, default_value_t = 30)]
        writer_drain_seconds: u64,
    },
}

#[derive(Subcommand)]
enum TenantKeyCommand {
    /// Mint a tenant's first data key, or report the one already there.
    Provision {
        #[arg(long)]
        tenant: TenantId,
    },
    /// Retire the current data key, mint the next generation and durably
    /// re-encrypt active tenant-secret envelopes.
    Rotate {
        #[arg(long)]
        tenant: TenantId,
    },
    /// Which generation is current, and what sealed secrets the tenant holds.
    Status {
        #[arg(long)]
        tenant: TenantId,
    },
}

#[derive(Subcommand)]
enum TenantSecretCommand {
    /// Store or rotate one stable local secret from a file or stdin.
    Put {
        #[arg(long)]
        tenant: TenantId,
        /// Exact governing scope. Immutable after the reference is minted.
        #[arg(long)]
        scope: ScopeId,
        /// Consumer family: directory, tool_server, model_provider, import_export or source_read.
        #[arg(long)]
        kind: synveda_types::secret::TenantSecretKind,
        /// Credential-free dotted-lowercase operator label.
        #[arg(long)]
        label: String,
        /// Credential-free provider identifier such as entra or anthropic.
        #[arg(long)]
        provider: Option<String>,
        /// File containing the secret value, or `-` for stdin. Values are
        /// never accepted in argv.
        #[arg(long)]
        from: std::path::PathBuf,
    },
    /// Revoke one stable reference and destroy its current envelope.
    Revoke {
        #[arg(long)]
        tenant: TenantId,
        /// Stable secret UUID printed by `put` and `tenant key status`.
        id: synveda_types::TenantSecretId,
    },
}

#[derive(Subcommand)]
enum KmsCommand {
    /// Mint a key-encryption key and print it as hex, and nothing else.
    ///
    /// Meant to be captured: `SYNVEDA_KMS_KEY=$(synveda kms keygen)`. Back it
    /// up — every key in the database is wrapped by it.
    Keygen,
    /// Rewrap every stored data-key generation under a replacement KEK.
    ///
    /// Reads the replacement from SYNVEDA_KMS_KEY/SYNVEDA_KMS_KEY_REF and the
    /// retiring KEK from SYNVEDA_KMS_PREVIOUS_KEY/SYNVEDA_KMS_PREVIOUS_KEY_REF
    /// (or their _FILE forms). Run with product writers stopped; reruns resume.
    Rewrap,
    /// Seal, open or verify an operator recovery-custody bundle.
    #[command(subcommand)]
    Custody(CustodyCommand),
}

/// Recovery custody uses SYNVEDA_RECOVERY_CUSTODY_KEY or its _FILE form, a
/// custodian key held apart from the deployment KEK and backup repository.
#[derive(Subcommand)]
enum CustodyCommand {
    /// Seal every file in a directory beside one identifiers-only header.
    Seal {
        /// The JSON object bound as the bundle's clear header.
        #[arg(long)]
        header: std::path::PathBuf,
        /// Directory whose regular files become the sealed entries.
        #[arg(long)]
        input_dir: std::path::PathBuf,
        /// New bundle path; an existing file is never replaced.
        #[arg(long)]
        output: std::path::PathBuf,
    },
    /// Open a bundle into an existing empty directory.
    Open {
        #[arg(long)]
        input: std::path::PathBuf,
        #[arg(long)]
        output_dir: std::path::PathBuf,
    },
    /// Authenticate a bundle and print only its content-free summary.
    Verify {
        #[arg(long)]
        input: std::path::PathBuf,
    },
}

#[derive(Subcommand)]
enum PolicyCommand {
    /// Compile-check a Cedar pack and apply it for a tenant (bumps the
    /// version; the gateway hot-reloads it within its refresh interval).
    /// Prints the stored pack row as JSON.
    Apply {
        /// Tenant UUID the pack applies to.
        #[arg(long)]
        tenant: TenantId,
        /// Pack name (slug grammar), e.g. `acme-strict`. Product names
        /// (`regulated-strict`, `standard`, `open-collaboration`) are
        /// reserved (ADR-0014).
        #[arg(long)]
        name: String,
        /// Redaction mode for secret findings on session-event ingest
        /// (deny/redact/quarantine — ADR-0021). Both redaction
        /// flags must be given together or neither; unconfigured packs
        /// get the strict default (secrets quarantine, PII redact).
        #[arg(long, requires = "redaction_pii")]
        redaction_secrets: Option<RedactionMode>,
        /// Redaction mode for PII findings on session-event ingest.
        #[arg(long, requires = "redaction_secrets")]
        redaction_pii: Option<RedactionMode>,
        /// Estimated-token authored-context budget at scopes this pack
        /// governs (ADR-0025). Unconfigured packs use 1,500.
        #[arg(long)]
        composition_budget: Option<u32>,
        /// How wide a compact authored-context summary is, in characters.
        #[arg(long, requires = "composition_budget")]
        composition_index_chars: Option<u32>,
        /// Whether a block names the skills this identity may install
        /// (off/names — ADR-0054). Unlike the index tier this is
        /// new content rather than a rendering of material the block was
        /// already carrying, so `off` is the switch for a scope whose
        /// readers are already told this by their own client. Omitted
        /// keeps the product config, which names them.
        #[arg(long, requires = "composition_budget")]
        composition_skill_index: Option<SkillIndex>,
        /// The severity at which a skill bundle's security scan refuses
        /// rather than reports (notice/high/critical — ADR-0052).
        /// Omitted keeps the invariant floor, which is what an
        /// unconfigured pack gets: `critical` always refuses and the rest
        /// is a reviewer's to weigh. `high` is `regulated-strict`'s
        /// reading. There is deliberately no value that permits
        /// `critical` — that band is not a pack's to move.
        #[arg(long)]
        scan_block_at: Option<ScanSeverity>,
        /// Path to the Cedar policy source file.
        file: std::path::PathBuf,
    },
    /// Remove one of a tenant's stored packs. Refused while assignments
    /// or the tenant default still reference it; scopes it governed fall
    /// back to their inherited pack (ADR-0014).
    Clear {
        /// Tenant UUID.
        #[arg(long)]
        tenant: TenantId,
        /// Stored pack name to remove.
        #[arg(long)]
        name: String,
    },
}

#[derive(Subcommand)]
enum ServiceCommand {
    /// Register a service identity at an anchor node: creates its
    /// personal leaf under the anchor and the identity row (kind
    /// `service`); prints the identity as JSON. Tokens for its subject
    /// are then confined to the anchor's subtree.
    Register {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// Stable subject identifier expected from the agent's
        /// client-credentials access tokens.
        #[arg(long)]
        subject: String,
        /// The anchor node UUID.
        #[arg(long)]
        scope: ScopeId,
        /// Display name; defaults to the subject.
        #[arg(long)]
        name: Option<String>,
    },
    /// Revoke a service identity: deletes the row and its personal leaf.
    Remove {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
        /// The registered identity UUID (see `service list`).
        #[arg(long)]
        id: IdentityId,
    },
    /// List the tenant's service identities as JSON.
    List {
        /// Credential profile. Defaults to $SYNVEDA_PROFILE, else `default`.
        #[arg(long)]
        profile: Option<String>,
    },
}

#[derive(Subcommand)]
enum TokenCommand {
    /// Issue a token signed with SYNVEDA_DEV_JWT_SECRET; prints the raw
    /// token to stdout.
    Issue {
        /// Tenant UUID for the `tid` claim.
        #[arg(long)]
        tenant: TenantId,
        /// Subject for the `sub` claim.
        #[arg(long, default_value = "dev")]
        subject: String,
        /// Lifetime in seconds for the `exp` claim.
        #[arg(long, default_value_t = 3600)]
        ttl_secs: u64,
    },
}

fn main() -> ExitCode {
    match run(Cli::parse()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("synveda: {message}");
            ExitCode::FAILURE
        }
    }
}

/// The credential profile a command acts on: `--profile`, then
/// `SYNVEDA_PROFILE`, then `default`.
/// Reads a template from a file, or from standard input for `-`.
///
/// A flag rather than an inline argument: a prompt is a document, and a
/// shell that had to quote one would mangle exactly the `{{ }}` the schema
/// is about.
fn read_template(path: &str) -> Result<String, String> {
    if path == "-" {
        use std::io::Read;
        let mut text = String::new();
        std::io::stdin()
            .read_to_string(&mut text)
            .map_err(|err| format!("read the template from stdin: {err}"))?;
        return Ok(text);
    }
    std::fs::read_to_string(path).map_err(|err| format!("read {path}: {err}"))
}

/// Reads a connector configuration from a file, or from standard input for
/// `-`.
///
/// A path rather than an inline argument because the document holds a
/// credential, and an argument is in the shell history and visible in `ps`
/// while the command runs.
fn read_config_arg(path: &std::path::Path) -> Result<String, String> {
    if path.as_os_str() == "-" {
        use std::io::Read;
        let mut text = String::new();
        std::io::stdin()
            .read_to_string(&mut text)
            .map_err(|err| format!("read the configuration from stdin: {err}"))?;
        return Ok(text);
    }
    std::fs::read_to_string(path).map_err(|err| format!("read {}: {err}", path.display()))
}

fn profile_name(flag: Option<String>) -> Result<String, String> {
    if let Some(name) = flag {
        if name.is_empty() {
            return Err("--profile must not be empty".to_owned());
        }
        return Ok(name);
    }
    match std::env::var("SYNVEDA_PROFILE") {
        Ok(name) if !name.is_empty() => Ok(name),
        Ok(_) => Err("SYNVEDA_PROFILE must not be empty".to_owned()),
        Err(std::env::VarError::NotPresent) => Ok(credentials::DEFAULT_PROFILE.to_owned()),
        Err(std::env::VarError::NotUnicode(_)) => {
            Err("SYNVEDA_PROFILE must be valid UTF-8".to_owned())
        }
    }
}

/// Locked mutations whose deployment or vendor side has no native
/// Windows implementation. Setup, MCP, Claude plugin and adapter edits are native.
#[cfg(windows)]
fn unported_on_windows(command: &Command) -> Option<&'static str> {
    match command {
        Command::Up(_) | Command::Down(_) => Some(client_paths::DEPLOYMENT),
        _ => None,
    }
}

#[tokio::main(flavor = "current_thread")]
async fn run(cli: Cli) -> Result<(), String> {
    // The same lock covers legacy installers, so they cannot race a managed
    // receipt's read/compare/write cycle. Dry runs create no local state.
    let locks = match &cli.command {
        Command::Up(options) | Command::Down(options) => !options.dry_run,
        Command::Setup(options) => options.project.is_some() && !options.dry_run,
        Command::Adapter(command) => command.locks(),
        Command::Plugin(
            PluginCommand::Install { dry_run, .. } | PluginCommand::Uninstall { dry_run, .. },
        ) => !dry_run,
        Command::Mcp {
            command: Some(McpCommand::Install { dry_run, print, .. }),
            ..
        } => !dry_run && !print,
        Command::Mcp {
            command: Some(McpCommand::Uninstall { dry_run, .. }),
            ..
        } => !dry_run,
        _ => false,
    };
    let _local_lock = if locks {
        // Receipts and ordinary MCP/project configuration edits are native on
        // Windows (ADR-0117 amendment 3); refuse the rest before the lock.
        #[cfg(windows)]
        if let Some(surface) = unported_on_windows(&cli.command) {
            client_paths::require_unix(surface)?;
        }
        Some(local_state::lock().await?)
    } else {
        None
    };
    match cli.command {
        Command::GitBridge(command) => git_bridge::run(command).await,
        Command::PrivateState => private_state::run(),
        Command::InstallerState => installer_state::run(),
        Command::Up(options) => consumer::run(&options, consumer::Action::Up),
        Command::Down(options) => consumer::run(&options, consumer::Action::Down),
        Command::Status(options) => consumer::run(&options, consumer::Action::Status),
        Command::Logs { options, tail } => consumer::run(&options, consumer::Action::Logs(tail)),
        Command::Doctor(options) => consumer::run(&options, consumer::Action::Doctor),
        Command::Setup(options) => setup::run(options).await,
        Command::Adapter(command) => adapter::run(command),
        Command::Init => init::init().await,
        Command::Scope(ScopeCommand::List {
            under,
            profile,
            json,
        }) => scope::list(&profile_name(profile)?, under.as_ref().copied(), json).await,
        Command::Scope(ScopeCommand::Show { id, profile, json }) => {
            scope::show(&profile_name(profile)?, id, json).await
        }
        Command::Scope(ScopeCommand::Create {
            parent,
            kind,
            slug,
            name,
            profile,
            json,
        }) => scope::create(&profile_name(profile)?, parent, &kind, &slug, &name, json).await,
        Command::Scope(ScopeCommand::Move {
            id,
            parent,
            profile,
            json,
        }) => scope::move_scope(&profile_name(profile)?, id, parent, json).await,
        Command::Scope(ScopeCommand::Tree { profile, json }) => {
            scope::tree(&profile_name(profile)?, json).await
        }

        Command::Whoami {
            capabilities,
            profile,
            json,
        } => whoami::show(&profile_name(profile)?, capabilities, json).await,
        Command::Directory(DirectoryCommand::Status { profile, json }) => {
            directory::status(&profile_name(profile)?, json).await
        }
        Command::Directory(DirectoryCommand::AuthoriseSeals {
            ceiling,
            reason,
            hours,
            profile,
            json,
        }) => {
            directory::authorise_seals(&profile_name(profile)?, ceiling, &reason, hours, json).await
        }
        Command::Scim(ScimCommand::Token(ScimTokenCommand::Issue {
            label,
            days,
            profile,
            json,
        })) => scim::issue(&profile_name(profile)?, &label, days, json).await,
        Command::Scim(ScimCommand::Token(ScimTokenCommand::List { profile, json })) => {
            scim::list(&profile_name(profile)?, json).await
        }
        Command::Scim(ScimCommand::Token(ScimTokenCommand::Revoke { id, profile })) => {
            scim::revoke(&profile_name(profile)?, &id).await
        }
        Command::Relaxation(RelaxationCommand::List {
            scope,
            status,
            profile,
            json,
        }) => relaxation::list(&profile_name(profile)?, scope, status.as_deref(), json).await,
        Command::Relaxation(RelaxationCommand::Show { id, profile, json }) => {
            relaxation::show(&profile_name(profile)?, id, json).await
        }
        Command::Relaxation(RelaxationCommand::Create {
            scope,
            subject,
            action,
            max_sensitivity,
            start,
            end,
            reason,
            profile,
            json,
        }) => {
            relaxation::create(
                &profile_name(profile)?,
                scope,
                subject,
                &action,
                &max_sensitivity,
                &start,
                &end,
                &reason,
                json,
            )
            .await
        }
        Command::Relaxation(RelaxationCommand::Revise {
            id,
            expected,
            subject,
            action,
            max_sensitivity,
            start,
            end,
            reason,
            profile,
            json,
        }) => {
            relaxation::revise(
                &profile_name(profile)?,
                id,
                expected,
                subject,
                &action,
                &max_sensitivity,
                &start,
                &end,
                &reason,
                json,
            )
            .await
        }
        Command::Relaxation(RelaxationCommand::Revoke {
            id,
            expected,
            reason,
            profile,
            json,
        }) => relaxation::revoke(&profile_name(profile)?, id, expected, &reason, json).await,
        Command::Login {
            gateway,
            issuer,
            profile,
            no_browser,
        } => {
            login::login(
                login::gateway_url(gateway)?,
                issuer,
                profile_name(profile)?,
                !no_browser,
            )
            .await
        }
        Command::Auth(AuthCommand::Token { profile, json }) => {
            login::auth_token(profile_name(profile)?, json).await
        }
        Command::Mcp {
            command: None,
            writes,
            workspace,
            project,
            session,
            task,
            profile,
        } => {
            mcp::serve(
                profile_name(profile)?,
                writes,
                workspace,
                project,
                session,
                task,
            )
            .await
        }
        Command::Mcp {
            workspace,
            project,
            session,
            task,
            command:
                Some(McpCommand::Install {
                    client,
                    config,
                    dry_run,
                    force,
                    print,
                    profile,
                }),
            ..
        } => mcp::install::install_for(
            &mcp::install::Plan {
                client,
                config,
                profile: profile_name(profile)?,
                dry_run,
                force,
                print,
            },
            workspace.as_deref(),
            project.as_deref(),
            session,
            task.as_deref(),
        ),
        Command::Mcp {
            workspace: _,
            project: _,
            command:
                Some(McpCommand::Uninstall {
                    client,
                    config,
                    dry_run,
                }),
            ..
        } => mcp::install::uninstall(&mcp::install::RemovePlan {
            client,
            config,
            dry_run,
        }),
        Command::Plugin(PluginCommand::Install {
            client,
            from,
            dry_run,
            force,
            scope,
        }) => plugin::install(&plugin::Plan {
            client,
            from,
            dry_run,
            force,
            scope,
        }),
        Command::Plugin(PluginCommand::Uninstall {
            client,
            dry_run,
            scope,
        }) => plugin::uninstall(&plugin::RemovePlan {
            client,
            dry_run,
            scope,
        }),
        Command::Auth(AuthCommand::Sessions {
            profile,
            after,
            json,
        }) => login_sessions::list(&profile_name(profile)?, after.as_deref(), json).await,
        Command::Auth(AuthCommand::RevokeSession { id, profile }) => {
            login_sessions::revoke(&profile_name(profile)?, &id).await
        }
        Command::Auth(AuthCommand::RevokeAllSessions { profile, json }) => {
            login_sessions::revoke_all(&profile_name(profile)?, json).await
        }
        Command::Auth(AuthCommand::Logout {
            profile,
            all,
            revoke,
        }) => {
            if let Some(identifier) = revoke.as_deref() {
                login_sessions::revoke_presented(&profile_name(profile.clone())?, identifier)
                    .await?;
            }
            let stored = credentials::lock().await?;
            if all {
                let count = stored.forget(None)?;
                eprintln!("synveda: forgot {count} profile(s)");
            } else {
                let name = profile_name(profile)?;
                stored.forget(Some(&name))?;
                eprintln!("synveda: forgot profile `{name}`");
            }
            // Without --revoke the gateway is not told, and with it only
            // Synveda's ledger is: the issuer session itself is not ended
            // (ADR-0027 decision 6, ADR-0130).
            eprintln!(
                "         the tokens themselves remain valid at the issuer until they expire"
            );
            Ok(())
        }
        Command::Db(DbCommand::SetupSql { database }) => {
            let database_roles = settings::database_roles()?;
            print!("{}", database_setup::render(&database_roles, &database)?);
            Ok(())
        }
        Command::Db(DbCommand::Preflight) => database_preflight::run().await,
        Command::Db(DbCommand::Migrate { check }) => {
            let pool = connect().await?;
            let database_roles = settings::database_roles()?;
            if check {
                let metadata = synveda_store::check_migration_compatibility(&pool, &database_roles)
                    .await
                    .map_err(|err| err.to_string())?;
                if metadata.migration_head != synveda_store::epoch::CURRENT_MIGRATION_HEAD {
                    eprintln!(
                        "database migration head {} is upgradeable after a verified joint backup and writer shutdown; this image cannot serve it until migration head {} is stamped (read-only check, no writes)",
                        metadata.migration_head,
                        synveda_store::epoch::CURRENT_MIGRATION_HEAD,
                    );
                } else {
                    eprintln!("candidate database compatibility verified without writes");
                }
            } else {
                let bounds = settings::migration_bounds()?;
                let report = synveda_store::migrate_bounded(&pool, &database_roles, bounds)
                    .await
                    .map_err(|err| err.to_string())?;
                eprintln!(
                    "migrations applied: schema head {} -> {}; boundary lock wait {:.1}s, writer drain {:.1}s, schema change {:.1}s, total {:.1}s",
                    report.starting_head.as_deref().unwrap_or("none"),
                    report.metadata.migration_head,
                    report.boundary_wait.as_secs_f64(),
                    report.writer_drain.as_secs_f64(),
                    report.schema_change.as_secs_f64(),
                    report.total.as_secs_f64(),
                );
            }
            let vector = synveda_store::vector_patch::read(&pool)
                .await
                .map_err(|err| err.to_string())?;
            if let Some(advisory) = vector
                .as_ref()
                .and_then(synveda_store::vector_patch::advisory)
            {
                eprintln!("{advisory}");
            }
            Ok(())
        }
        Command::Db(DbCommand::RecoveryVerify {
            tenant,
            expect_key_refusal,
        }) => {
            let pool = connect_current_epoch().await?;
            keys::verify_recovery(&pool, tenant, expect_key_refusal).await
        }
        Command::Reset { database, force } => reset::reset(reset::Plan { database, force }).await,
        Command::Tenant(TenantCommand::Create {
            slug,
            name,
            suspended,
            #[cfg(feature = "eval-fixture")]
            dev_administrator_subject,
        }) => {
            let status = if suspended {
                TenantStatus::Suspended
            } else {
                TenantStatus::Active
            };
            #[cfg(feature = "eval-fixture")]
            if suspended && dev_administrator_subject.is_some() {
                return Err(
                    "--dev-administrator-subject cannot admit an administrator into a suspended tenant"
                        .to_owned(),
                );
            }
            #[cfg(feature = "eval-fixture")]
            if dev_administrator_subject.is_some() {
                if std::env::var("SYNVEDA_EVAL_FIXTURE").as_deref() != Ok("1") {
                    return Err(
                        "--dev-administrator-subject requires SYNVEDA_EVAL_FIXTURE=1".to_owned(),
                    );
                }
                settings::sensitive_setting("SYNVEDA_DEV_JWT_SECRET")?
                    .filter(|secret| !secret.is_empty())
                    .ok_or(
                        "--dev-administrator-subject requires SYNVEDA_DEV_JWT_SECRET or SYNVEDA_DEV_JWT_SECRET_FILE",
                    )?;
            }
            let database_roles = settings::database_roles()?;
            let pool = connect_tenant_admission().await?;
            #[cfg(feature = "eval-fixture")]
            let tenant = if let Some(subject) = dev_administrator_subject.as_deref() {
                if subject.is_empty() {
                    return Err("--dev-administrator-subject cannot be empty".to_owned());
                }
                create_eval_tenant(&pool, &database_roles, &slug, &name, status, subject).await?
            } else {
                create_tenant(&pool, &database_roles, &slug, &name, status).await?
            };
            #[cfg(not(feature = "eval-fixture"))]
            let tenant = create_tenant(&pool, &database_roles, &slug, &name, status).await?;
            render_admitted_tenant(&pool, tenant, false).await
        }
        Command::Tenant(TenantCommand::Converge { id, slug, name }) => {
            validate_deployment_tenant_admission(id, &slug, &name)?;
            let database_roles = settings::database_roles()?;
            let pool = connect_tenant_admission().await?;
            let tenant = converge_tenant(
                &pool,
                &database_roles,
                id,
                &slug,
                &name,
                TenantStatus::Active,
            )
            .await?;
            render_admitted_tenant(&pool, tenant, true).await
        }
        Command::Kms(KmsCommand::Keygen) => keys::keygen(),
        Command::Kms(KmsCommand::Rewrap) => {
            let pool = connect_current_epoch().await?;
            rewrap::rewrap(&pool).await
        }
        Command::Kms(KmsCommand::Custody(CustodyCommand::Seal {
            header,
            input_dir,
            output,
        })) => custody::seal(&header, &input_dir, &output),
        Command::Kms(KmsCommand::Custody(CustodyCommand::Open { input, output_dir })) => {
            custody::open(&input, &output_dir)
        }
        Command::Kms(KmsCommand::Custody(CustodyCommand::Verify { input })) => {
            custody::verify(&input)
        }
        Command::Tenant(TenantCommand::Suspend { tenant, reason }) => {
            let database_roles = settings::database_roles()?;
            let pool = connect_tenant_admission().await?;
            tenant_lifecycle::suspend(&pool, &database_roles, tenant, reason).await
        }
        Command::Tenant(TenantCommand::Resume { tenant, reason }) => {
            let database_roles = settings::database_roles()?;
            let pool = connect_tenant_admission().await?;
            tenant_lifecycle::resume(&pool, &database_roles, tenant, reason).await
        }
        Command::Tenant(TenantCommand::Erase {
            tenant,
            reason,
            force,
            fixture_rules,
            chunk_rows,
            timeout_seconds,
        }) => {
            let database_roles = settings::database_roles()?;
            let pool = connect_tenant_admission().await?;
            let options = tenant_lifecycle::EraseOptions {
                force,
                fixture_rules,
                chunk_rows,
                timeout_seconds,
            };
            tenant_lifecycle::erase(&pool, &database_roles, tenant, reason, options).await
        }
        Command::Tenant(TenantCommand::Inventory { tenant, cap, json }) => {
            let pool = connect_current_epoch().await?;
            tenant_lifecycle::inventory(&pool, tenant, cap, json).await
        }
        Command::Tenant(TenantCommand::Archive(TenantArchiveCommand::Export {
            tenant,
            out,
            max_bytes,
            timeout_seconds,
        })) => {
            let limits = tenant_archive::Limits::new(max_bytes, timeout_seconds)?;
            let database_roles = settings::database_roles()?;
            let pool = connect_tenant_admission().await?;
            tenant_archive::export(&pool, &database_roles, tenant, &out, limits).await
        }
        Command::Tenant(TenantCommand::Archive(TenantArchiveCommand::Verify {
            archive,
            max_bytes,
            timeout_seconds,
        })) => {
            let limits = tenant_archive::Limits::new(max_bytes, timeout_seconds)?;
            tenant_archive::verify(&archive, limits).await
        }
        Command::Tenant(TenantCommand::Archive(TenantArchiveCommand::Import {
            archive,
            max_bytes,
            timeout_seconds,
            writer_drain_seconds,
        })) => {
            let limits = tenant_archive::Limits::new(max_bytes, timeout_seconds)?;
            let database_roles = settings::database_roles()?;
            let pool = connect_tenant_admission().await?;
            tenant_archive::import(
                &pool,
                &database_roles,
                &archive,
                limits,
                std::time::Duration::from_secs(writer_drain_seconds.min(3600)),
            )
            .await
        }
        Command::Tenant(TenantCommand::Key(TenantKeyCommand::Provision { tenant })) => {
            let pool = connect_current_epoch().await?;
            keys::provision(&pool, tenant).await
        }
        Command::Tenant(TenantCommand::Key(TenantKeyCommand::Rotate { tenant })) => {
            let pool = connect_current_epoch().await?;
            keys::rotate(&pool, tenant).await
        }
        Command::Tenant(TenantCommand::Key(TenantKeyCommand::Status { tenant })) => {
            let pool = connect_current_epoch().await?;
            keys::status(&pool, tenant).await
        }
        Command::Tenant(TenantCommand::Secret(TenantSecretCommand::Put {
            tenant,
            scope,
            kind,
            label,
            provider,
            from,
        })) => {
            let pool = connect_current_epoch().await?;
            keys::put_tenant_secret_from_path(
                &pool,
                tenant,
                scope,
                kind,
                &label,
                provider.as_deref(),
                &from,
            )
            .await
        }
        Command::Tenant(TenantCommand::Secret(TenantSecretCommand::Revoke { tenant, id })) => {
            let pool = connect_current_epoch().await?;
            keys::revoke_tenant_secret(&pool, tenant, id).await
        }
        Command::Tenant(TenantCommand::Export { tenant, out }) => {
            let pool = connect_current_epoch().await?;
            keys::export(&pool, tenant, &out).await
        }
        Command::Tenant(TenantCommand::ExportOpen { archive }) => {
            let pool = connect_current_epoch().await?;
            keys::export_open(&pool, &archive).await
        }
        Command::Tenant(TenantCommand::ExportDescribe { archive }) => {
            keys::export_describe(&archive)
        }
        Command::Directory(DirectoryCommand::SetCredential { tenant, config }) => {
            let json = read_config_arg(&config)?;
            let pool = connect_current_epoch().await?;
            keys::set_directory_credential(&pool, tenant, &json).await
        }
        Command::Directory(DirectoryCommand::ClearCredential { tenant }) => {
            let pool = connect_current_epoch().await?;
            keys::clear_directory_credential(&pool, tenant).await
        }
        Command::Policy(PolicyCommand::Apply {
            tenant,
            name,
            redaction_secrets,
            redaction_pii,
            composition_budget,
            composition_index_chars,
            composition_skill_index,
            scan_block_at,
            file,
        }) => {
            let source = std::fs::read_to_string(&file)
                .map_err(|err| format!("read {}: {err}", file.display()))?;
            // Compile-check before storing: same schema, same validation
            // the gateway's reloader applies (ADR-0012 decision 2).
            synveda_policy::Pdp::new()
                .and_then(|pdp| pdp.compile_check(&name, &source))
                .map_err(|err| err.to_string())?;
            let redaction = redaction_secrets
                .zip(redaction_pii)
                .map(|(secrets, pii)| RedactionConfig { secrets, pii });
            let composition = composition_budget.map(|budget_tokens| CompositionConfig {
                budget_tokens,
                summary_chars: composition_index_chars
                    .unwrap_or(CompositionConfig::DEFAULT.summary_chars),
                skill_index: composition_skill_index
                    .unwrap_or(CompositionConfig::DEFAULT.skill_index),
                trace_retention: CompositionConfig::DEFAULT.trace_retention,
            });
            let scan = scan_block_at.map(|block_at| SkillScanConfig { block_at });
            let pool = connect_current_epoch().await?;
            let mut tx = synveda_store::rls::begin_tenant_custody_write_tx(&pool, tenant)
                .await
                .map_err(|err| err.to_string())?;
            let pack = synveda_store::policy_packs::apply(
                &mut *tx,
                tenant,
                &name,
                &source,
                &PackConfig {
                    redaction,
                    composition,
                    scan,
                    ..Default::default()
                },
            )
            .await
            .map_err(|err| err.to_string())?;
            record_break_glass(
                &mut tx,
                tenant,
                AuditAction::PolicyPackApplied,
                format!("tenant {tenant}"),
                json!({
                    "pack": pack.name,
                    "version": pack.version,
                    "redaction": pack.config.redaction,
                    "composition": pack.config.composition,
                    "scan": pack.config.scan,
                }),
            )
            .await?;
            tx.commit().await.map_err(|err| err.to_string())?;
            println!(
                "{}",
                serde_json::json!({
                    "tenant_id": pack.tenant_id,
                    "name": pack.name,
                    "version": pack.version,
                    "updated_at": pack.updated_at,
                })
            );
            Ok(())
        }
        Command::Policy(PolicyCommand::Clear { tenant, name }) => {
            let pool = connect_current_epoch().await?;
            let mut tx = synveda_store::rls::begin_tenant_custody_write_tx(&pool, tenant)
                .await
                .map_err(|err| err.to_string())?;
            let removed = synveda_store::policy_packs::clear(&mut tx, tenant, &name)
                .await
                .map_err(|err| err.to_string())?;
            if removed {
                record_break_glass(
                    &mut tx,
                    tenant,
                    AuditAction::PolicyPackCleared,
                    format!("tenant {tenant}"),
                    json!({"pack": name}),
                )
                .await?;
            }
            tx.commit().await.map_err(|err| err.to_string())?;
            eprintln!(
                "{}",
                if removed {
                    "policy pack cleared; it unloads on the next reload sweep"
                } else {
                    "no stored pack by that name"
                }
            );
            Ok(())
        }
        Command::Service(ServiceCommand::Register {
            profile,
            subject,
            scope,
            name,
        }) => service::register(&profile_name(profile)?, &subject, scope, name.as_deref()).await,
        Command::Service(ServiceCommand::Remove { profile, id }) => {
            service::remove(&profile_name(profile)?, id).await
        }
        Command::Service(ServiceCommand::List { profile }) => {
            service::list(&profile_name(profile)?).await
        }
        Command::Audit(AuditCommand::Verify { profile, json }) => {
            audit::verify(&profile_name(profile)?, json).await
        }
        Command::Audit(AuditCommand::Tail {
            profile,
            limit,
            json,
        }) => audit::tail(&profile_name(profile)?, limit, json).await,
        Command::Audit(AuditCommand::Events {
            profile,
            actor_subject,
            action,
            outcome,
            resource,
            from,
            until,
            artifact_family,
            artifact_id,
            artifact_version,
            session_id,
            context_run_id,
            after,
            limit,
            json,
        }) => {
            audit::events(
                &profile_name(profile)?,
                audit::EventQuery {
                    actor_subject,
                    action,
                    outcome,
                    resource,
                    from,
                    until,
                    artifact_family,
                    artifact_id,
                    artifact_version,
                    session_id,
                    context_run_id,
                    after,
                    limit,
                },
                json,
            )
            .await
        }
        Command::Audit(AuditCommand::Knowledge {
            subject,
            profile,
            valid_at,
            as_known_at,
            before,
            limit,
            json,
        }) => {
            audit::knowledge(
                &profile_name(profile)?,
                audit::KnowledgeQuery {
                    subject,
                    valid_at,
                    as_known_at,
                    before,
                    limit,
                },
                json,
            )
            .await
        }
        Command::Audit(AuditCommand::Export {
            output,
            profile,
            page_size,
        }) => audit::export(&profile_name(profile)?, &output, page_size).await,
        Command::Audit(AuditCommand::VerifyExport { path, json }) => {
            audit::verify_export_file(&path, json)
        }
        Command::Proposal(command) => match command {
            ProposalCommand::List {
                scope,
                state,
                limit,
                json,
                profile,
            } => proposal::list(&profile_name(profile)?, scope, state, limit, json).await,
            ProposalCommand::Show { id, json, profile } => {
                proposal::show(&profile_name(profile)?, id, json).await
            }
            ProposalCommand::Review {
                id,
                scope,
                limit,
                profile,
            } => proposal::review(&profile_name(profile)?, id, scope, limit).await,
            ProposalCommand::Approve {
                id,
                comment,
                profile,
            } => proposal::approve(&profile_name(profile)?, id, comment).await,
            ProposalCommand::Reject {
                id,
                reason,
                profile,
            } => proposal::reject(&profile_name(profile)?, id, reason).await,
            ProposalCommand::Withdraw { id, profile } => {
                proposal::withdraw(&profile_name(profile)?, id).await
            }
            ProposalCommand::Publish { id, profile } => {
                proposal::publish(&profile_name(profile)?, id).await
            }
            ProposalCommand::Apply { id, profile } => {
                proposal::apply(&profile_name(profile)?, id).await
            }
        },
        Command::Prompt(command) => match command {
            PromptCommand::List { scope, profile } => {
                prompt::list(&profile_name(profile)?, scope).await
            }
            PromptCommand::Show {
                name,
                scope,
                draft,
                commit,
                values,
                json,
                quiet,
                profile,
            } => {
                prompt::show(
                    &profile_name(profile)?,
                    prompt::Ask {
                        name: &name,
                        scope,
                        draft,
                        commit: commit.as_deref(),
                        values: &values,
                    },
                    json,
                    quiet,
                )
                .await
            }
            PromptCommand::Author {
                name,
                scope,
                file,
                description,
                variables,
                sensitivity,
                profile,
            } => {
                let template = read_template(&file)?;
                let sensitivity = sensitivity
                    .as_deref()
                    .map(str::parse::<synveda_types::Sensitivity>)
                    .transpose()
                    .map_err(|err| err.to_string())?;
                prompt::author(
                    &profile_name(profile)?,
                    prompt::Draft {
                        name: &name,
                        scope,
                        description: &description,
                        template,
                        variables: &variables,
                        sensitivity,
                    },
                )
                .await
            }
            PromptCommand::Propose {
                name,
                scope,
                title,
                profile,
            } => prompt::propose(&profile_name(profile)?, &name, scope, title.as_deref()).await,
        },
        Command::Skill(command) => match command {
            SkillCommand::List {
                scope,
                json,
                profile,
            } => skill::list(&profile_name(profile)?, scope, json).await,
            SkillCommand::Show {
                name,
                version,
                json,
                quiet,
                profile,
            } => skill::show(&profile_name(profile)?, &name, version, json, quiet).await,
            SkillCommand::Import {
                dir,
                scope,
                name,
                sensitivity,
                profile,
            } => {
                let sensitivity = sensitivity
                    .as_deref()
                    .map(str::parse::<synveda_types::Sensitivity>)
                    .transpose()
                    .map_err(|err| err.to_string())?;
                skill::import(
                    &profile_name(profile)?,
                    &dir,
                    scope,
                    name.as_deref(),
                    sensitivity,
                )
                .await
            }
            SkillCommand::ImportGit {
                folder,
                scope,
                rev,
                sensitivity,
                dry_run,
                json,
                profile,
            } => {
                let sensitivity = sensitivity
                    .as_deref()
                    .map(str::parse::<synveda_types::Sensitivity>)
                    .transpose()
                    .map_err(|err| err.to_string())?;
                skill::import_git(
                    &profile_name(profile)?,
                    &folder,
                    scope,
                    &rev,
                    sensitivity,
                    dry_run,
                    json,
                )
                .await
            }
            SkillCommand::Install {
                name,
                scope,
                client,
                root,
                json,
                profile,
            } => {
                skill::install(
                    &profile_name(profile)?,
                    &name,
                    scope,
                    &client,
                    root.as_deref(),
                    json,
                )
                .await
            }
            SkillCommand::Available {
                scope,
                json,
                profile,
            } => skill::available(&profile_name(profile)?, scope, json).await,
            SkillCommand::Sync {
                scope,
                client,
                root,
                dry_run,
                json,
                profile,
            } => {
                skill::sync(
                    &profile_name(profile)?,
                    scope,
                    &client,
                    root.as_deref(),
                    dry_run,
                    json,
                )
                .await
            }
        },

        Command::Configuration(command) => match command {
            ConfigurationCommand::Templates { json, profile } => {
                configuration::templates(&profile_name(profile)?, json).await
            }
            ConfigurationCommand::List {
                scope,
                json,
                profile,
            } => configuration::list(&profile_name(profile)?, scope, json).await,
            ConfigurationCommand::Show { id, json, profile } => {
                configuration::show(&profile_name(profile)?, id, json).await
            }
            ConfigurationCommand::Effective {
                scope,
                json,
                profile,
            } => configuration::effective(&profile_name(profile)?, scope, json).await,
            ConfigurationCommand::Compare {
                id,
                from,
                to,
                json,
                profile,
            } => configuration::compare(&profile_name(profile)?, id, from, to, json).await,
            ConfigurationCommand::Create {
                scope,
                name,
                template,
                file,
                json,
                profile,
            } => {
                configuration::create(
                    &profile_name(profile)?,
                    scope,
                    &name,
                    template,
                    file.as_deref(),
                    json,
                )
                .await
            }
            ConfigurationCommand::Publish {
                id,
                expected_version,
                file,
                json,
                profile,
            } => {
                configuration::publish(&profile_name(profile)?, id, expected_version, &file, json)
                    .await
            }
            ConfigurationCommand::Bindings {
                scope,
                json,
                profile,
            } => configuration::bindings(&profile_name(profile)?, scope, json).await,
            ConfigurationCommand::Bind {
                scope,
                artifact,
                version,
                json,
                profile,
            } => configuration::bind(&profile_name(profile)?, scope, artifact, version, json).await,
            ConfigurationCommand::UpdateBinding {
                id,
                expected_revision,
                artifact,
                version,
                enable,
                disable: _,
                reason,
                json,
                profile,
            } => {
                configuration::update_binding(
                    &profile_name(profile)?,
                    id,
                    expected_revision,
                    artifact,
                    version,
                    enable,
                    &reason,
                    json,
                )
                .await
            }
            ConfigurationCommand::Rollback {
                id,
                expected_revision,
                version,
                json,
                profile,
            } => {
                configuration::rollback(
                    &profile_name(profile)?,
                    id,
                    expected_revision,
                    version,
                    json,
                )
                .await
            }
        },

        Command::Sources(command) => match command {
            SourcesCommand::List { project, profile } => {
                sources::list(&profile_name(profile)?, project).await
            }
            SourcesCommand::Status {
                project,
                source,
                profile,
            } => sources::status(&profile_name(profile)?, project, &source).await,
            SourcesCommand::Refresh {
                project,
                source,
                idempotency_key,
                profile,
            } => {
                sources::refresh(&profile_name(profile)?, project, &source, &idempotency_key).await
            }
        },

        Command::Okf(command) => match command {
            OkfCommand::Source(command) => match command {
                OkfSourceCommand::Status {
                    job,
                    artifact,
                    profile,
                } => okf::source_status(&profile_name(profile)?, job, artifact).await,
                OkfSourceCommand::Control {
                    job,
                    artifact,
                    mode,
                    expected_content_hash,
                    reason,
                    idempotency_key,
                    profile,
                } => {
                    okf::control_source(
                        &profile_name(profile)?,
                        job,
                        artifact,
                        &mode,
                        &expected_content_hash,
                        &reason,
                        &idempotency_key,
                    )
                    .await
                }
            },
            OkfCommand::Validate {
                path,
                source_revision,
                json,
            } => okf::validate(&path, source_revision.as_deref(), json),
            OkfCommand::Inspect {
                path,
                source_revision,
                json,
            } => okf::inspect(&path, source_revision.as_deref(), json),
            OkfCommand::Import {
                path,
                project,
                dry_run,
                source_revision,
                json,
                profile,
            } => {
                okf::import(
                    &profile_name(profile)?,
                    &path,
                    project,
                    source_revision.as_deref(),
                    dry_run,
                    json,
                )
                .await
            }
            OkfCommand::Export {
                project,
                output,
                item_ids,
                json,
                profile,
            } => okf::export(&profile_name(profile)?, project, &output, &item_ids, json).await,
        },

        Command::ContextPack(command) => match command {
            ContextPackCommand::List { scope, profile } => {
                pack::list(&profile_name(profile)?, scope).await
            }
            ContextPackCommand::Author {
                name,
                scope,
                files,
                root,
                description,
                sensitivity,
                profile,
            } => {
                let sensitivity = sensitivity
                    .as_deref()
                    .map(str::parse::<synveda_types::Sensitivity>)
                    .transpose()
                    .map_err(|err| err.to_string())?;
                pack::author(
                    &profile_name(profile)?,
                    pack::Bundle {
                        name: &name,
                        scope,
                        description: &description,
                        files: &files,
                        root: root.as_ref(),
                        sensitivity,
                    },
                )
                .await
            }
            ContextPackCommand::Propose {
                name,
                scope,
                title,
                profile,
            } => pack::propose(&profile_name(profile)?, &name, scope, title.as_deref()).await,
        },
        Command::Context(command) => match command {
            ContextCommand::Preview {
                session,
                query,
                budget_tokens,
                tokenizer_encoding,
                host_allowance_file,
                restart,
                handoff,
                required_knowledge_revisions,
                max_sensitivity,
                json,
                profile,
            } => {
                context::preview(
                    &profile_name(profile)?,
                    context::PreviewOptions {
                        session,
                        query: query.as_deref(),
                        budget_tokens,
                        tokenizer_encoding: tokenizer_encoding.as_deref(),
                        host_allowance_file: host_allowance_file.as_deref(),
                        restart,
                        handoff: handoff.as_deref(),
                        required_knowledge_revisions: &required_knowledge_revisions,
                        max_sensitivity,
                        json,
                    },
                )
                .await
            }
            ContextCommand::Inspect { run, json, profile } => {
                context::inspect(&profile_name(profile)?, run, json).await
            }
            ContextCommand::Detail {
                item,
                revision,
                json,
                profile,
            } => context::detail(&profile_name(profile)?, item, revision, json).await,
        },
        Command::Procedure(options) => procedure::run(options).await,
        Command::Session(command) => match command {
            SessionCommand::TaskState {
                session,
                file,
                profile,
            } => session::derive_task_state(&profile_name(profile)?, session, &file).await,
            SessionCommand::Flush {
                dir,
                verbose,
                profile,
            } => session::flush(&profile_name(profile)?, dir, verbose).await,
            SessionCommand::RetryCapture {
                batch,
                idempotency_key,
                profile,
            } => session::retry_capture(&profile_name(profile)?, batch, &idempotency_key).await,
            SessionCommand::Spool(command) => match command {
                SpoolCommand::Status { dir, json } => session::status(dir, json),
                SpoolCommand::Purge { acknowledged, dir } => session::purge(dir, acknowledged),
            },
            SessionCommand::Source(command) => match command {
                SessionSourceCommand::Status {
                    session,
                    event,
                    profile,
                } => session::source_status(&profile_name(profile)?, session, event).await,
                SessionSourceCommand::Control {
                    session,
                    event,
                    mode,
                    expected_payload_hash,
                    reason,
                    idempotency_key,
                    profile,
                } => {
                    session::control_source(
                        &profile_name(profile)?,
                        session,
                        event,
                        &mode,
                        &expected_payload_hash,
                        &reason,
                        &idempotency_key,
                    )
                    .await
                }
            },
        },
        Command::Recall {
            query,
            workspace,
            limit,
            depth,
            json,
            quiet,
            profile,
        } => {
            recall::recall(
                &profile_name(profile)?,
                recall::Ask {
                    query: &query,
                    workspace: workspace.as_deref(),
                    limit,
                    depth: depth.as_deref(),
                },
                json,
                quiet,
            )
            .await
        }
        Command::Demo(DemoCommand::Start {
            profile,
            credentials,
            bob_credentials,
            json,
        }) => {
            demo::start(
                profile,
                &profile_name(credentials)?,
                bob_credentials.as_deref(),
                json,
            )
            .await
        }
        Command::Demo(DemoCommand::Status { credentials, json }) => {
            demo::status(&profile_name(credentials)?, json).await
        }
        Command::Demo(DemoCommand::Reset { force, credentials }) => {
            demo::reset(&profile_name(credentials)?, force).await
        }
        Command::Demo(DemoCommand::RetryReview(command)) => match command {
            RetryReviewCommand::Seed {
                author_credentials,
                reviewer_credentials,
                approver_credentials,
                viewer_credentials,
                confirm_target,
                json,
            } => {
                demo::retry_review_seed(
                    &profile_name(author_credentials)?,
                    &reviewer_credentials,
                    &approver_credentials,
                    &viewer_credentials,
                    &confirm_target,
                    json,
                )
                .await
            }
            RetryReviewCommand::Inspect {
                author_credentials,
                json,
            } => demo::retry_review_inspect(&profile_name(author_credentials)?, json).await,
            RetryReviewCommand::Capture {
                author_credentials,
                confirm_target,
                json,
            } => {
                demo::retry_review_capture(
                    &profile_name(author_credentials)?,
                    &confirm_target,
                    json,
                )
                .await
            }
            RetryReviewCommand::BindSkill {
                author_credentials,
                confirm_target,
                json,
            } => {
                demo::retry_review_bind_skill(
                    &profile_name(author_credentials)?,
                    &confirm_target,
                    json,
                )
                .await
            }
            RetryReviewCommand::Verify {
                author_credentials,
                reviewer_credentials,
                confirm_target,
                json,
            } => {
                demo::retry_review_verify(
                    &profile_name(author_credentials)?,
                    &reviewer_credentials,
                    &confirm_target,
                    json,
                )
                .await
            }
            RetryReviewCommand::Status {
                author_credentials,
                json,
            } => demo::retry_review_status(&profile_name(author_credentials)?, json).await,
            RetryReviewCommand::VerifyRestored {
                author_credentials,
                reviewer_credentials,
                confirm_target,
                json,
            } => {
                demo::retry_review_verify_restored(
                    &profile_name(author_credentials)?,
                    &reviewer_credentials,
                    &confirm_target,
                    json,
                )
                .await
            }
        },
        Command::Channel(command) => match command {
            ChannelCommand::Status {
                scope,
                json,
                profile,
            } => channel::status(&profile_name(profile)?, scope, json).await,
            ChannelCommand::History {
                scope,
                channel,
                limit,
                json,
                profile,
            } => channel::history(&profile_name(profile)?, scope, channel, limit, json).await,
            ChannelCommand::Rollback {
                scope,
                from,
                to,
                message,
                channel,
                json,
                profile,
            } => {
                channel::rollback(
                    &profile_name(profile)?,
                    scope,
                    from,
                    to,
                    message,
                    channel,
                    json,
                )
                .await
            }
            ChannelCommand::Pin {
                scope,
                commit,
                reason,
                channel,
                json,
                profile,
            } => {
                channel::pin(
                    &profile_name(profile)?,
                    scope,
                    commit,
                    reason,
                    channel,
                    json,
                )
                .await
            }
            ChannelCommand::Unpin {
                scope,
                reason,
                channel,
                json,
                profile,
            } => channel::unpin(&profile_name(profile)?, scope, reason, channel, json).await,
        },
        Command::Token(TokenCommand::Issue {
            tenant,
            subject,
            ttl_secs,
        }) => {
            let secret = settings::sensitive_setting("SYNVEDA_DEV_JWT_SECRET")?
                .filter(|secret| !secret.is_empty())
                .ok_or(
                    "SYNVEDA_DEV_JWT_SECRET or SYNVEDA_DEV_JWT_SECRET_FILE must be set to issue dev tokens",
                )?;
            let token = Hs256Verifier::new(secret.as_bytes()).issue(
                &subject,
                tenant,
                Duration::from_secs(ttl_secs),
            );
            println!("{token}");
            Ok(())
        }
    }
}

/// The break-glass actor: whoever holds the database credentials, named
/// as well as the OS names them — honest about attribution being weaker
/// than the IdP-authenticated plane (ADR-0019 decision 7).
fn break_glass() -> Actor {
    let user = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "unknown".to_owned());
    Actor::break_glass(user)
}

/// Admits a tenant and chains `tenant.created` in the same transaction.
///
/// This is the single audited break-glass tenant-admission path. Deployment
/// convergence invokes it explicitly rather than maintaining a second
/// bootstrap implementation that could drift from it.
pub(crate) async fn create_tenant(
    pool: &sqlx::PgPool,
    database_roles: &synveda_store::runtime_role::DatabaseRoles,
    slug: &str,
    name: &str,
    status: TenantStatus,
) -> Result<synveda_types::Tenant, String> {
    create_tenant_with_admission(
        pool,
        database_roles,
        slug,
        name,
        status,
        TenantAdmission::Standard,
    )
    .await
}

#[cfg(feature = "eval-fixture")]
async fn create_eval_tenant(
    pool: &sqlx::PgPool,
    database_roles: &synveda_store::runtime_role::DatabaseRoles,
    slug: &str,
    name: &str,
    status: TenantStatus,
    administrator_subject: &str,
) -> Result<synveda_types::Tenant, String> {
    create_tenant_with_admission(
        pool,
        database_roles,
        slug,
        name,
        status,
        TenantAdmission::EvalAdministrator(administrator_subject.to_owned()),
    )
    .await
}

enum TenantAdmission {
    Standard,
    #[cfg(feature = "eval-fixture")]
    EvalAdministrator(String),
}

async fn create_tenant_with_admission(
    pool: &sqlx::PgPool,
    database_roles: &synveda_store::runtime_role::DatabaseRoles,
    slug: &str,
    name: &str,
    status: TenantStatus,
    admission: TenantAdmission,
) -> Result<synveda_types::Tenant, String> {
    create_tenant_with_admission_id(
        pool,
        database_roles,
        TenantId::new(),
        slug,
        name,
        status,
        admission,
    )
    .await
}

async fn create_tenant_with_admission_id(
    pool: &sqlx::PgPool,
    database_roles: &synveda_store::runtime_role::DatabaseRoles,
    tenant_id: TenantId,
    slug: &str,
    name: &str,
    status: TenantStatus,
    admission: TenantAdmission,
) -> Result<synveda_types::Tenant, String> {
    let mut tx = synveda_store::rls::begin_migrator_tenant_tx(pool, tenant_id, database_roles)
        .await
        .map_err(|error| {
            format!(
                "tenant admission requires the exact configured migrator principal, database target and schema epoch: {error}"
            )
        })?;
    let tenant = synveda_store::tenants::create(&mut *tx, tenant_id, slug, name, status)
        .await
        .map_err(|err| err.to_string())?;
    record_tenant_admission(&mut tx, &tenant, admission).await?;
    tx.commit().await.map_err(|err| err.to_string())?;
    Ok(tenant)
}

async fn record_tenant_admission(
    tx: &mut sqlx::PgConnection,
    tenant: &synveda_types::Tenant,
    admission: TenantAdmission,
) -> Result<(), String> {
    record_break_glass(
        tx,
        tenant.id,
        AuditAction::TenantCreated,
        format!("tenant {}", tenant.id),
        json!({"slug": tenant.slug, "name": tenant.name, "status": tenant.status}),
    )
    .await?;
    match admission {
        TenantAdmission::Standard => {}
        #[cfg(feature = "eval-fixture")]
        TenantAdmission::EvalAdministrator(subject) => {
            let root = synveda_store::scopes::ensure_tenant_root(&mut *tx, tenant.id)
                .await
                .map_err(|err| err.to_string())?;
            let grant = synveda_store::access::create_grant(
                tx,
                &synveda_store::access::NewGrant {
                    id: GrantId::new(),
                    tenant_id: tenant.id,
                    scope_id: root.id,
                    subject: GrantSubject::Principal {
                        principal_id: subject.clone(),
                    },
                    role_key: RoleKey::Administrator,
                    source: GrantSource::Automation,
                    invite_id: None,
                    granted_by: None,
                },
            )
            .await
            .map_err(|err| err.to_string())?;
            record_break_glass(
                tx,
                tenant.id,
                AuditAction::AccessGranted,
                format!("scope {}", root.id),
                json!({
                    "origin": "eval-fixture-tenant-admission",
                    "grant": {
                        "id": grant.id,
                        "scope_id": grant.scope_id,
                        "subject": subject,
                        "role": RoleKey::Administrator,
                    },
                }),
            )
            .await?;
        }
    }
    Ok(())
}

/// Idempotently admits one deployment-owned tenant without creating a second
/// bootstrap path. The read and possible insert use the exact migrator
/// authority proof and tenant-scoped transaction used by ordinary admission.
/// A single retry closes the concurrent-create race; it never widens a
/// conflict with another UUID or different immutable admission fields.
async fn converge_tenant(
    pool: &sqlx::PgPool,
    database_roles: &synveda_store::runtime_role::DatabaseRoles,
    tenant_id: TenantId,
    slug: &str,
    name: &str,
    status: TenantStatus,
) -> Result<synveda_types::Tenant, String> {
    validate_deployment_tenant_admission(tenant_id, slug, name)?;
    for attempt in 0..2 {
        let mut tx = synveda_store::rls::begin_migrator_tenant_tx(
            pool,
            tenant_id,
            database_roles,
        )
        .await
        .map_err(|error| {
            format!(
                "tenant admission requires the exact configured migrator principal, database target and schema epoch: {error}"
            )
        })?;

        if let Some(existing) = synveda_store::tenants::by_id(&mut *tx, tenant_id)
            .await
            .map_err(|error| error.to_string())?
        {
            if existing.slug != slug || existing.name != name || existing.status != status {
                return Err(format!(
                    "tenant {tenant_id} already exists with a different slug, name or status"
                ));
            }
            tx.commit().await.map_err(|error| error.to_string())?;
            return Ok(existing);
        }

        let tenant =
            match synveda_store::tenants::create(&mut *tx, tenant_id, slug, name, status).await {
                Ok(tenant) => tenant,
                Err(synveda_types::Error::Conflict { .. }) if attempt == 0 => {
                    tx.rollback().await.map_err(|error| error.to_string())?;
                    continue;
                }
                Err(error) => return Err(error.to_string()),
            };
        record_tenant_admission(&mut tx, &tenant, TenantAdmission::Standard).await?;
        tx.commit().await.map_err(|error| error.to_string())?;
        return Ok(tenant);
    }
    Err("tenant admission did not converge after a concurrent create".to_owned())
}

fn is_deployment_tenant_id(tenant_id: TenantId) -> bool {
    let uuid = tenant_id.as_uuid();
    uuid.get_version_num() == 7 && uuid.as_bytes()[8] & 0b1100_0000 == 0b1000_0000
}

fn validate_deployment_tenant_admission(
    tenant_id: TenantId,
    slug: &str,
    name: &str,
) -> Result<(), String> {
    if !is_deployment_tenant_id(tenant_id) {
        return Err("tenant converge requires an RFC 4122 UUIDv7 --id".to_owned());
    }
    let slug_starts_safely = slug
        .as_bytes()
        .first()
        .is_some_and(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit());
    if !slug_starts_safely
        || slug.len() > 63
        || !slug
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        || slug.ends_with('-')
        || slug.contains("--")
    {
        return Err("tenant converge requires a bounded lowercase --slug".to_owned());
    }
    if name.is_empty()
        || name.len() > 128
        || name.starts_with('-')
        || !name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b' ' | b'-'))
        || !name.bytes().any(|byte| byte.is_ascii_alphanumeric())
    {
        return Err("tenant converge requires a bounded display --name".to_owned());
    }
    Ok(())
}

async fn render_admitted_tenant(
    pool: &sqlx::PgPool,
    tenant: synveda_types::Tenant,
    require_key: bool,
) -> Result<(), String> {
    // Key wrapping remains outside the admission transaction: a network KMS
    // outage must not hold the transaction that creates the tenant. A rerun
    // converges the already-admitted row and retries this idempotent step.
    let key = match keys::provision_quietly(pool, tenant.id).await {
        Ok(version) => serde_json::json!({ "version": version }),
        Err(error) if require_key => {
            return Err(format!(
                "tenant {0} was admitted, but its required encryption key was not provisioned: {error}; rerun the same converge command after restoring KMS availability",
                tenant.id
            ));
        }
        Err(error) => {
            eprintln!(
                "tenant admitted, but its encryption key was not provisioned: {error}\n\
                 run `synveda tenant key provision --tenant {}` once a KEK is configured",
                tenant.id
            );
            serde_json::Value::Null
        }
    };
    let mut rendered = serde_json::to_value(&tenant).map_err(|error| error.to_string())?;
    if let Some(object) = rendered.as_object_mut() {
        object.insert("encryption_key".to_owned(), key);
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&rendered).map_err(|error| error.to_string())?
    );
    Ok(())
}

/// Chains a break-glass event in the same transaction as the mutation it
/// records: the CLI audits itself like the gateway does (ADR-0019
/// decision 7) — a failed append fails the command.
/// The break-glass audit seam, for the key plane's operator commands
/// (ADR-0064 decision 12 as amended).
///
/// `pub(crate)` so `keys.rs` chains its own acts rather than every one of
/// them being threaded back through `main`.
pub(crate) async fn record_break_glass(
    tx: &mut sqlx::PgConnection,
    tenant: TenantId,
    action: AuditAction,
    resource: String,
    payload: serde_json::Value,
) -> Result<(), String> {
    synveda_audit::append(
        tx,
        tenant,
        &AuditEvent {
            occurred_at: chrono::Utc::now(),
            actor: break_glass(),
            action,
            resource,
            outcome: Outcome::Success,
            payload,
            trace_id: None,
        },
    )
    .await
    .map(|_| ())
    .map_err(|err| err.to_string())
}

/// [`connect`], then the schema epoch guard (ADR-0069).
///
/// Every store-level command except migration and reset goes through this.
/// Most operator mutations intentionally receive an owner URL; the read-only
/// recovery verifier deliberately receives the ordinary gateway URL. Either
/// could otherwise act on a database from before the context-platform cut
/// without noticing its model. `db migrate` creates the epoch, while `reset`
/// is the destructive remedy named by a refusal.
async fn connect_current_epoch() -> Result<sqlx::PgPool, String> {
    let pool = connect().await?;
    synveda_store::epoch::verify(&pool)
        .await
        .map_err(|refusal| refusal.to_string())?;
    Ok(pool)
}

/// Connects tenant admission only to an explicitly selected deployment
/// database. There is no implicit development credential.
async fn connect_tenant_admission() -> Result<sqlx::PgPool, String> {
    let url = settings::database_url()?;
    connect_url(&url).await
}

async fn connect() -> Result<sqlx::PgPool, String> {
    // Direct-binary administration must select its database explicitly. The
    // deployment owns credentials and may supply the same contract by file.
    let url = settings::database_url()?;
    connect_url(&url).await
}

async fn connect_url(url: &str) -> Result<sqlx::PgPool, String> {
    let connect_options = synveda_store::database_url::parse("DATABASE_URL", url)
        .map_err(|error| error.to_string())?;
    PgPoolOptions::new()
        .max_connections(2)
        .connect_with(connect_options)
        .await
        .map_err(|err| {
            let safe_url = settings::redacted_database_url(url);
            format!(
                "connect to {safe_url}: {err}\n\
                 (set DATABASE_URL or DATABASE_URL_FILE to select the deployment database)"
            )
        })
}

#[cfg(test)]
mod hard_cut_tests {
    use super::*;

    #[test]
    fn removed_record_classification_command_is_not_an_alias() {
        let error = Cli::try_parse_from([
            "synveda",
            "proposal",
            "classify",
            "0198f000-0000-7000-8000-000000000001",
        ])
        .err()
        .expect("the removed command must fail parsing");
        assert!(
            error.to_string().contains("unrecognized subcommand"),
            "unexpected clap refusal: {error}"
        );
    }

    #[test]
    fn removed_init_demo_flag_is_not_an_alias() {
        let error = Cli::try_parse_from(["synveda", "init", "--demo"])
            .err()
            .expect("the retired packaged seeder must fail parsing");
        assert!(
            error.to_string().contains("unexpected argument '--demo'"),
            "unexpected clap refusal: {error}"
        );
    }

    #[test]
    fn migration_check_is_the_only_non_mutating_migrate_mode() {
        Cli::try_parse_from(["synveda", "db", "migrate"])
            .expect("ordinary migration remains available");
        Cli::try_parse_from(["synveda", "db", "migrate", "--check"])
            .expect("candidate compatibility mode must parse");

        let error = Cli::try_parse_from(["synveda", "db", "migrate", "--dry-run"])
            .err()
            .expect("an imprecise migration alias must be refused");
        assert!(error.to_string().contains("--dry-run"), "{error}");
    }

    #[test]
    fn deployment_tenant_convergence_has_one_exact_non_secret_shape() {
        Cli::try_parse_from([
            "synveda",
            "tenant",
            "converge",
            "--id",
            "019b53c0-7c00-7000-8000-000000000045",
            "--slug",
            "synveda-demo",
            "--name",
            "Synveda Demo",
        ])
        .expect("deployment tenant convergence must parse");

        let error = Cli::try_parse_from([
            "synveda",
            "tenant",
            "converge",
            "--id",
            "019b53c0-7c00-7000-8000-000000000045",
            "--slug",
            "synveda-demo",
        ])
        .err()
        .expect("all immutable admission fields are required");
        assert!(error.to_string().contains("--name"), "{error}");

        let non_rfc_variant: TenantId = "019b53c0-7c00-7000-c000-000000000045"
            .parse()
            .expect("syntactically valid non-RFC UUID");
        assert_eq!(non_rfc_variant.as_uuid().get_version_num(), 7);
        assert!(
            !is_deployment_tenant_id(non_rfc_variant),
            "deployment convergence must reject non-RFC UUID variants before database access"
        );
        let deployment_id: TenantId = "019b53c0-7c00-7000-8000-000000000045"
            .parse()
            .expect("deployment UUIDv7");
        for (slug, name) in [
            ("synveda--demo", "Synveda Demo"),
            ("synveda-demo-", "Synveda Demo"),
            ("Synveda-demo", "Synveda Demo"),
            ("synveda-demo", "-Synveda Demo"),
            ("synveda-demo", "Synveda/Demo"),
            ("synveda-demo", "Synveda Démo"),
        ] {
            assert!(
                validate_deployment_tenant_admission(deployment_id, slug, name).is_err(),
                "invalid deployment admission was accepted: {slug:?} {name:?}"
            );
        }
        assert!(
            validate_deployment_tenant_admission(deployment_id, &"a".repeat(64), "Synveda Demo")
                .is_err()
        );
        assert!(
            validate_deployment_tenant_admission(deployment_id, "synveda-demo", &"A".repeat(129))
                .is_err()
        );
    }

    #[test]
    fn recovery_custody_commands_require_every_path() {
        for args in [
            &[
                "seal",
                "--header",
                "h.json",
                "--input-dir",
                "in",
                "--output",
                "out",
            ][..],
            &["open", "--input", "bundle", "--output-dir", "out"],
            &["verify", "--input", "bundle"],
        ] {
            let mut argv = vec!["synveda", "kms", "custody"];
            argv.extend_from_slice(args);
            Cli::try_parse_from(&argv).expect("documented custody command must parse");
            argv.truncate(argv.len() - 1);
            assert!(Cli::try_parse_from(&argv).is_err());
        }
        Cli::try_parse_from(["synveda", "kms", "rewrap"]).expect("rewrap reads only settings");
        assert!(Cli::try_parse_from(["synveda", "kms", "rewrap", "--force"]).is_err());
    }

    #[test]
    fn recovery_verification_has_one_tenant_scoped_command_shape() {
        for extra in [None, Some("--expect-key-refusal")] {
            let mut args = vec![
                "synveda",
                "db",
                "recovery-verify",
                "--tenant",
                "019b53c0-7c00-7000-8000-000000000045",
            ];
            if let Some(argument) = extra {
                args.push(argument);
            }
            Cli::try_parse_from(args).expect("documented recovery verification must parse");
        }

        let error = Cli::try_parse_from(["synveda", "db", "recovery-verify"])
            .err()
            .expect("recovery verification always requires an explicit tenant");
        assert!(error.to_string().contains("--tenant"), "{error}");
    }

    #[test]
    fn channel_history_requires_an_authored_artifact_ref() {
        let error = Cli::try_parse_from([
            "synveda",
            "channel",
            "history",
            "0198f000-0000-7000-8000-000000000001",
        ])
        .err()
        .expect("the removed memory default must not parse");
        assert!(error.to_string().contains("--channel"), "{error}");
    }

    #[test]
    fn okf_public_workflows_have_the_documented_command_shape() {
        let project = "0198f000-0000-7000-8000-000000000001";
        for args in [
            vec!["synveda", "okf", "validate", "bundle"],
            vec!["synveda", "okf", "inspect", "bundle"],
            vec![
                "synveda",
                "okf",
                "import",
                "bundle",
                "--project",
                project,
                "--dry-run",
            ],
            vec![
                "synveda",
                "okf",
                "export",
                "--project",
                project,
                "--output",
                "exported",
            ],
        ] {
            Cli::try_parse_from(args).expect("documented OKF command must parse");
        }
    }

    #[cfg(unix)]
    #[test]
    fn profile_selection_refuses_non_unicode_environment_input() {
        use std::os::unix::ffi::OsStringExt as _;

        let _guard = crate::testing::ENV.blocking_lock();
        let previous = std::env::var_os("SYNVEDA_PROFILE");
        unsafe {
            std::env::set_var(
                "SYNVEDA_PROFILE",
                std::ffi::OsString::from_vec(vec![0xff, 0xfe]),
            );
        }
        let error = profile_name(None).expect_err("non-Unicode profile must be refused");
        assert_eq!(error, "SYNVEDA_PROFILE must be valid UTF-8");
        assert_eq!(
            profile_name(Some("explicit".to_owned())).expect("flag takes precedence"),
            "explicit"
        );
        assert_eq!(
            profile_name(Some(String::new())).expect_err("empty flag must be refused"),
            "--profile must not be empty"
        );
        unsafe { std::env::set_var("SYNVEDA_PROFILE", "") };
        assert_eq!(
            profile_name(None).expect_err("empty environment profile must be refused"),
            "SYNVEDA_PROFILE must not be empty"
        );
        unsafe {
            match previous {
                Some(value) => std::env::set_var("SYNVEDA_PROFILE", value),
                None => std::env::remove_var("SYNVEDA_PROFILE"),
            }
        }
    }
}

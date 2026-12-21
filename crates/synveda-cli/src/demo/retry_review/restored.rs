//! Restored-target acceptance for the retry-review fixture.
//!
//! A restore lands in a new project whose client state is empty, so the
//! fixture's receipt is absent there. This check finds the verified fixture
//! by its natural keys in server state, then proves a fresh context compose
//! and a fresh reviewed Knowledge change on the restored deployment.

use serde::Serialize;
use serde_json::{Value, json};

use crate::api::Api;
use crate::demo::{random_hex, required_str};

use super::{
    CLIENT_NAME, CONTEXT_BUDGET_TOKENS, CONTEXT_QUERY, FIXTURE, LEARNING_KNOWLEDGE_TYPE,
    LEARNING_TAG, PROJECT_SLUG, REPOSITORY_URI, RETRY_RULE, SKILL_NAME, WORKSPACE_SLUG,
    connect_person, end_session, is_fixture_finding, is_pinned_binding, print_json,
    require_local_target, require_same_gateway, selects_revision, verified_head,
};

/// Prove a restored deployment serves the verified fixture and accepts a
/// fresh governed write, reading only server state.
pub async fn verify_restored(
    author_profile: &str,
    reviewer_profile: &str,
    confirm_target: &str,
    json_output: bool,
) -> Result<(), String> {
    let author = connect_person(author_profile, "author").await?;
    require_local_target(author.gateway(), confirm_target)?;
    let reviewer = connect_person(reviewer_profile, "reviewer").await?;
    require_same_gateway(&author, &reviewer, "reviewer")?;
    if author.subject == reviewer.subject {
        return Err("the author and reviewer must be distinct principals".to_owned());
    }
    // Fresh per invocation: the restored database already holds every key the
    // fixture used, so reusing one would replay the source's stored response.
    let run = random_hex(8)?;

    let fixture = find_fixture(&author, &reviewer).await?;
    let head_before = verified_audit_head(&author).await?;
    let context = compose_fresh_context(&reviewer, &fixture, &run).await?;
    let change = apply_reviewed_change(&author, &reviewer, &fixture, &run).await?;
    let audit = chain_through_change(&author, &change, head_before).await?;

    if json_output {
        print_json(&json!({
            "synthetic": true,
            "gateway_url": author.gateway(),
            "run": run,
            "fixture": fixture,
            "context": context,
            "governed_change": change,
            "audit": audit,
        }))
    } else {
        println!("Restored retry-review fixture verified through public APIs");
        println!("    Knowledge      {}", fixture.learning.knowledge_item_id);
        println!("    context run    {}", context.context_run_id);
        println!("    governed write {}", change.change_id);
        println!("    audit chain    verified through {}", audit.head_after);
        Ok(())
    }
}

/// The fixture's resource IDs as the restored server holds them.
#[derive(Serialize)]
struct RestoredFixture {
    workspace_id: String,
    project_id: String,
    #[serde(skip)]
    project_scope_id: String,
    repository_id: String,
    source_session_id: String,
    #[serde(flatten)]
    learning: ReviewedLearning,
    #[serde(flatten)]
    skill: BoundSkill,
}

/// The reviewed retry learning and the Session event it cites.
#[derive(Serialize)]
struct ReviewedLearning {
    source_event_id: String,
    knowledge_item_id: String,
    knowledge_revision_id: String,
}

/// The fixture Skill version pinned by its project binding.
#[derive(Serialize)]
struct BoundSkill {
    skill_id: String,
    skill_version_id: String,
    skill_binding_id: String,
}

#[derive(Serialize)]
struct FreshContext {
    session_id: String,
    context_run_id: String,
}

#[derive(Serialize)]
struct GovernedChange {
    change_id: String,
    knowledge_item_id: String,
    revision_id: String,
}

/// Where the verified audit chain stood around the governed change.
#[derive(Serialize)]
struct AuditChainAdvance {
    head_before: u64,
    change_seq: u64,
    head_after: u64,
}

async fn find_fixture(author: &Api, reviewer: &Api) -> Result<RestoredFixture, String> {
    let workspace = fetch_only_entry(
        author,
        "/v1/workspaces",
        "workspaces",
        "workspace",
        |entry| entry["slug"] == WORKSPACE_SLUG,
    )
    .await?;
    let workspace_id = required_str(&workspace, "id")?;
    let project = fetch_only_entry(
        author,
        &format!("/v1/workspaces/{workspace_id}/projects"),
        "projects",
        "project",
        |entry| entry["slug"] == PROJECT_SLUG,
    )
    .await?;
    let project_id = required_str(&project, "id")?;
    let project_scope_id = required_str(&project, "scope_id")?;
    let repository = fetch_only_entry(
        author,
        &format!("/v1/projects/{project_id}/repositories"),
        "repositories",
        "repository",
        |entry| entry["canonical_uri"] == REPOSITORY_URI,
    )
    .await?;
    // Only the author opens fixture Sessions; the reviewer opens context ones.
    let source_session = fetch_only_entry(
        author,
        &format!(
            "/v1/sessions?project_id={project_id}&client_name={CLIENT_NAME}&principal_id={}&limit=100",
            author.subject
        ),
        "sessions",
        "source Session",
        |entry| entry["external_session_id"] == FIXTURE,
    )
    .await?;
    let source_session_id = required_str(&source_session, "id")?;

    Ok(RestoredFixture {
        workspace_id: workspace_id.to_owned(),
        project_id: project_id.to_owned(),
        project_scope_id: project_scope_id.to_owned(),
        repository_id: required_str(&repository, "id")?.to_owned(),
        source_session_id: source_session_id.to_owned(),
        learning: find_reviewed_learning(author, project_id, source_session_id).await?,
        skill: find_bound_skill(reviewer, project_scope_id).await?,
    })
}

async fn find_reviewed_learning(
    author: &Api,
    project_id: &str,
    source_session_id: &str,
) -> Result<ReviewedLearning, String> {
    let learning = fetch_only_entry(
        author,
        &format!(
            "/v1/knowledge?project_id={project_id}&knowledge_type={LEARNING_KNOWLEDGE_TYPE}&tag={LEARNING_TAG}&limit=100"
        ),
        "items",
        "reviewed learning",
        |entry| entry["current_revision"]["body_markdown"] == RETRY_RULE,
    )
    .await?;
    let knowledge_item_id = required_str(&learning, "id")?;
    let sources = author
        .get(&format!("/v1/knowledge/{knowledge_item_id}/sources"))
        .await?;
    let source_event_id = session_event_source(&sources)?;
    let event = author
        .get(&format!(
            "/v1/sessions/{source_session_id}/events/{source_event_id}"
        ))
        .await?;
    if !is_fixture_finding(&event, source_session_id) {
        return Err(
            "the learning's provenance does not resolve to the fixture's source event".to_owned(),
        );
    }
    Ok(ReviewedLearning {
        source_event_id: source_event_id.to_owned(),
        knowledge_item_id: knowledge_item_id.to_owned(),
        knowledge_revision_id: required_str(&learning["current_revision"], "id")?.to_owned(),
    })
}

async fn find_bound_skill(reviewer: &Api, project_scope_id: &str) -> Result<BoundSkill, String> {
    let skill = fetch_only_entry(
        reviewer,
        &format!("/v1/skills/available?scope_id={project_scope_id}"),
        "skills",
        "bound Skill",
        |entry| entry["name"] == SKILL_NAME,
    )
    .await?;
    let binding = &skill["binding"];
    let skill_version_id = required_str(&skill["version"], "id")?;
    if !is_project_pin(binding, project_scope_id, skill_version_id) {
        return Err(
            "the restored Skill does not resolve through the project's pinned binding".to_owned(),
        );
    }
    Ok(BoundSkill {
        skill_id: required_str(binding, "skill_id")?.to_owned(),
        skill_version_id: skill_version_id.to_owned(),
        skill_binding_id: required_str(binding, "id")?.to_owned(),
    })
}

/// Available Skills include the caller's personal bindings, which must not
/// stand in for the project's.
fn is_project_pin(binding: &Value, project_scope_id: &str, version_id: &str) -> bool {
    binding["scope_id"] == project_scope_id && is_pinned_binding(binding, version_id)
}

async fn fetch_only_entry(
    api: &Api,
    path: &str,
    list: &str,
    label: &str,
    matches: impl Fn(&Value) -> bool,
) -> Result<Value, String> {
    let page = api.get(path).await?;
    only_entry(&page, list, label, matches).cloned()
}

/// The one entry of a single, complete listing page that `matches`.
fn only_entry<'a>(
    page: &'a Value,
    list: &str,
    label: &str,
    matches: impl Fn(&Value) -> bool,
) -> Result<&'a Value, String> {
    if page
        .get("next_cursor")
        .is_some_and(|cursor| !cursor.is_null())
    {
        return Err(format!(
            "the {label} listing spans more than one page; the restored check reads one bounded page"
        ));
    }
    let entries = page[list]
        .as_array()
        .ok_or_else(|| format!("the {label} listing has no {list} array"))?;
    let mut found = entries.iter().filter(|entry| matches(entry));
    match (found.next(), found.next()) {
        (Some(entry), None) => Ok(entry),
        (None, _) => Err(format!(
            "the restored target has no verified retry-review {label}; restore a point taken after the fixture's acceptance passed"
        )),
        (Some(_), Some(_)) => Err(format!(
            "more than one retry-review {label} is visible; the restored check will not choose between them"
        )),
    }
}

fn session_event_source(sources: &Value) -> Result<&str, String> {
    let mut events = sources["sources"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|source| source["source_type"] == "session_event")
        .filter_map(|source| source["session_event_id"].as_str());
    match (events.next(), events.next()) {
        (Some(event_id), None) => Ok(event_id),
        _ => Err("the reviewed learning does not cite exactly one Session event".to_owned()),
    }
}

async fn verified_audit_head(author: &Api) -> Result<u64, String> {
    verified_head(&author.get("/v1/audit/verify").await?)
}

/// Verification chains its own read, so only the apply's own event shows
/// that the restored chain recorded the write.
async fn chain_through_change(
    author: &Api,
    change: &GovernedChange,
    head_before: u64,
) -> Result<AuditChainAdvance, String> {
    let events = author
        .get(&format!(
            "/v1/audit/events?action=knowledge.change.applied&artifact_family=knowledge&artifact_id={}&after={head_before}&limit=100",
            change.knowledge_item_id
        ))
        .await?;
    let change_seq = applied_event_seq(&events, change).ok_or_else(|| {
        format!(
            "the restored audit chain recorded no apply of governed change {}",
            change.change_id
        )
    })?;
    let head_after = verified_audit_head(author).await?;
    if head_after < change_seq {
        return Err(format!(
            "the audit chain verified through {head_after}, short of the governed change at {change_seq}"
        ));
    }
    Ok(AuditChainAdvance {
        head_before,
        change_seq,
        head_after,
    })
}

fn applied_event_seq(page: &Value, change: &GovernedChange) -> Option<u64> {
    page["events"].as_array()?.iter().find(|event| {
        event["payload"]["change_id"] == change.change_id.as_str()
            && event["payload"]["resulting_revision_id"] == change.revision_id.as_str()
    })?["seq"]
        .as_u64()
}

async fn compose_fresh_context(
    reviewer: &Api,
    fixture: &RestoredFixture,
    run: &str,
) -> Result<FreshContext, String> {
    let session: Value = reviewer
        .post_idempotent_as(
            "/v1/sessions",
            Some(json!({
                "workspace_id": fixture.workspace_id,
                "project_id": fixture.project_id,
                "repository_id": fixture.repository_id,
                "client_name": CLIENT_NAME,
                "client_version": env!("CARGO_PKG_VERSION"),
                "external_session_id": format!("{FIXTURE}-restored-{run}"),
                "agent_name": "Restored-target context consumer",
                "model_name": "deterministic-context-demo",
                "branch": "main",
                "task_summary": "Request reviewed retry guidance from a restored deployment",
                "metadata": {"fixture": FIXTURE, "synthetic": true, "restore_acceptance_run": run},
            })),
            &format!("{FIXTURE}-restored-{run}-context-session"),
        )
        .await?;
    let session_id = required_str(&session, "id")?;
    let context_run_id =
        request_selecting_context(reviewer, session_id, &fixture.learning, run).await;
    let ended = end_session(
        reviewer,
        session_id,
        "Restored-target context request ended",
        "Restored-target acceptance context check ended",
    )
    .await;
    let context_run_id = context_run_id?;
    ended?;
    Ok(FreshContext {
        session_id: session_id.to_owned(),
        context_run_id,
    })
}

async fn request_selecting_context(
    reviewer: &Api,
    session_id: &str,
    learning: &ReviewedLearning,
    run: &str,
) -> Result<String, String> {
    let context_run: Value = reviewer
        .post_idempotent_as(
            &format!("/v1/sessions/{session_id}/context-runs"),
            Some(json!({"query": CONTEXT_QUERY, "budget_tokens": CONTEXT_BUDGET_TOKENS})),
            &format!("{FIXTURE}-restored-{run}-context"),
        )
        .await?;
    let context_run_id = required_str(&context_run, "id")?;
    let delivered = reviewer
        .get(&format!("/v1/context-runs/{context_run_id}"))
        .await?;
    if !selects_revision(
        &delivered,
        &learning.knowledge_item_id,
        &learning.knowledge_revision_id,
    ) {
        return Err(
            "fresh context on the restored target did not select the reviewed retry revision"
                .to_owned(),
        );
    }
    Ok(context_run_id.to_owned())
}

async fn apply_reviewed_change(
    author: &Api,
    reviewer: &Api,
    fixture: &RestoredFixture,
    run: &str,
) -> Result<GovernedChange, String> {
    let body_markdown = format!(
        "Synthetic restore acceptance {run}: a Knowledge change proposed, reviewed and applied on a restored deployment."
    );
    let proposed: Value = author
        .post_idempotent_as(
            "/v1/knowledge",
            Some(json!({
                "scope_id": fixture.project_scope_id,
                "project_id": fixture.project_id,
                "knowledge_type": "convention",
                "origin": "authored",
                "content": {
                    "title": format!("Restore acceptance {run}"),
                    "body_markdown": body_markdown,
                    "summary": "Synthetic governed write on a restored deployment.",
                    "tags": ["restore-acceptance"],
                    "sensitivity": "internal",
                    "confidence_permille": 900,
                    "verification_metadata": {"method": "synthetic restored-target acceptance"},
                    "metadata": {"fixture": FIXTURE, "synthetic": true, "restore_acceptance_run": run},
                },
            })),
            &format!("{FIXTURE}-restored-{run}-knowledge"),
        )
        .await?;
    require_pending_review(&proposed)?;
    let change_id = required_str(&proposed, "change_id")?;
    approve_as_reviewer(reviewer, change_id).await?;

    let applied = author
        .post(&format!("/v1/proposals/{change_id}/apply"), None)
        .await?;
    if applied["outcome"] != "applied" {
        return Err(format!(
            "change {change_id} did not apply after review: {}",
            applied["outcome"]
        ));
    }
    let knowledge_item_id = required_str(&applied, "knowledge_item_id")?;
    let revision_id = required_str(&applied, "revision_id")?;
    let live = author
        .get(&format!("/v1/knowledge/{knowledge_item_id}"))
        .await?;
    if live["current_revision"]["id"] != revision_id
        || live["current_revision"]["body_markdown"] != body_markdown
    {
        return Err(format!(
            "the applied restored-target revision {revision_id} is not the Knowledge item's head"
        ));
    }
    Ok(GovernedChange {
        change_id: change_id.to_owned(),
        knowledge_item_id: knowledge_item_id.to_owned(),
        revision_id: revision_id.to_owned(),
    })
}

async fn approve_as_reviewer(reviewer: &Api, change_id: &str) -> Result<(), String> {
    let proposal = reviewer.get(&format!("/v1/proposals/{change_id}")).await?;
    let review = reviewer
        .post(
            &format!("/v1/proposals/{change_id}/approve"),
            Some(json!({
                "expected_commit": required_str(&proposal, "commit")?,
                "comment": "Synthetic restored-target acceptance review",
            })),
        )
        .await?;
    if review["state"] != "approved" {
        return Err(format!(
            "the reviewer's approval did not satisfy change {change_id}; still outstanding: {}",
            review["outstanding"]
        ));
    }
    Ok(())
}

fn require_pending_review(proposed: &Value) -> Result<(), String> {
    match proposed["outcome"].as_str() {
        Some("pending_review") => Ok(()),
        Some("applied") => Err(
            "a fresh Knowledge change applied without review; the restored curator rule is not in force"
                .to_owned(),
        ),
        other => Err(format!(
            "the fresh Knowledge change returned governance outcome {other:?}"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_entry_requires_exactly_one_match_on_one_complete_page() {
        let page = json!({"workspaces": [
            {"id": "a", "slug": "northstar-delivery-demo"},
            {"id": "b", "slug": "other"},
        ]});
        let found = only_entry(&page, "workspaces", "workspace", |entry| {
            entry["slug"] == WORKSPACE_SLUG
        })
        .expect("one match");
        assert_eq!(found["id"], "a");

        let missing = only_entry(&page, "workspaces", "workspace", |entry| {
            entry["slug"] == "absent"
        })
        .expect_err("no match");
        assert!(missing.contains("restore a point taken after"));

        let twice = json!({"workspaces": [
            {"slug": "northstar-delivery-demo"},
            {"slug": "northstar-delivery-demo"},
        ]});
        assert!(
            only_entry(&twice, "workspaces", "workspace", |entry| {
                entry["slug"] == WORKSPACE_SLUG
            })
            .expect_err("two matches")
            .contains("more than one")
        );

        let paged = json!({"sessions": [{"external_session_id": FIXTURE}], "next_cursor": "c"});
        assert!(
            only_entry(&paged, "sessions", "source Session", |entry| {
                entry["external_session_id"] == FIXTURE
            })
            .expect_err("a partial page")
            .contains("more than one page")
        );
        assert!(only_entry(&json!({}), "sessions", "source Session", |_| true).is_err());
    }

    #[test]
    fn fixture_evidence_names_exactly_the_contract_ids() {
        let id = || "id".to_owned();
        let fixture = RestoredFixture {
            workspace_id: id(),
            project_id: id(),
            project_scope_id: id(),
            repository_id: id(),
            source_session_id: id(),
            learning: ReviewedLearning {
                source_event_id: id(),
                knowledge_item_id: id(),
                knowledge_revision_id: id(),
            },
            skill: BoundSkill {
                skill_id: id(),
                skill_version_id: id(),
                skill_binding_id: id(),
            },
        };
        let evidence = serde_json::to_value(&fixture).expect("fixture evidence");
        let mut names: Vec<&str> = evidence
            .as_object()
            .expect("an object")
            .keys()
            .map(String::as_str)
            .collect();
        names.sort_unstable();
        assert_eq!(
            names,
            [
                "knowledge_item_id",
                "knowledge_revision_id",
                "project_id",
                "repository_id",
                "skill_binding_id",
                "skill_id",
                "skill_version_id",
                "source_event_id",
                "source_session_id",
                "workspace_id",
            ]
        );
    }

    #[test]
    fn provenance_must_cite_exactly_one_fixture_event() {
        let sources = json!({"sources": [
            {"source_type": "repository", "session_event_id": null},
            {"source_type": "session_event", "session_event_id": "event-1"},
        ]});
        assert_eq!(session_event_source(&sources), Ok("event-1"));
        let doubled = json!({"sources": [
            {"source_type": "session_event", "session_event_id": "event-1"},
            {"source_type": "session_event", "session_event_id": "event-2"},
        ]});
        assert!(session_event_source(&doubled).is_err());
        assert!(session_event_source(&json!({"sources": []})).is_err());

        let event = json!({
            "session_id": "session-1",
            "client_event_id": format!("{FIXTURE}-finding"),
            "payload": {"text": RETRY_RULE, "synthetic": true, "replay": true},
        });
        assert!(is_fixture_finding(&event, "session-1"));
        assert!(!is_fixture_finding(&event, "session-2"));
        let mut edited = event.clone();
        edited["payload"]["text"] = json!("changed");
        assert!(!is_fixture_finding(&edited, "session-1"));
    }

    #[test]
    fn binding_context_audit_and_review_checks_fail_closed() {
        let project_pin =
            json!({"scope_id": "project", "enabled": true, "pinned_version_id": "v1"});
        assert!(is_project_pin(&project_pin, "project", "v1"));
        assert!(!is_project_pin(&project_pin, "personal", "v1"));
        assert!(!is_project_pin(
            &json!({"scope_id": "project", "enabled": false, "pinned_version_id": "v1"}),
            "project",
            "v1"
        ));
        assert!(!is_project_pin(&project_pin, "project", "v2"));

        let context = json!({"selections": [
            {"knowledge_item_id": "item", "knowledge_revision_id": "rev-2"},
        ]});
        assert!(selects_revision(&context, "item", "rev-2"));
        assert!(!selects_revision(&context, "item", "rev-1"));
        assert!(!selects_revision(&json!({}), "item", "rev-2"));

        let change = GovernedChange {
            change_id: "change-1".to_owned(),
            knowledge_item_id: "item".to_owned(),
            revision_id: "rev-1".to_owned(),
        };
        let applies = json!({"events": [
            {"seq": 314, "payload": {"change_id": "change-2", "resulting_revision_id": "rev-2"}},
            {"seq": 312, "payload": {"change_id": "change-1", "resulting_revision_id": "rev-1"}},
        ]});
        assert_eq!(applied_event_seq(&applies, &change), Some(312));
        assert_eq!(applied_event_seq(&json!({"events": []}), &change), None);
        assert_eq!(verified_head(&json!({"valid": true, "head_seq": 9})), Ok(9));
        assert!(verified_head(&json!({"valid": false, "head_seq": 9})).is_err());
        assert!(verified_head(&json!({"valid": true, "head_seq": 0})).is_err());

        assert!(require_pending_review(&json!({"outcome": "pending_review"})).is_ok());
        assert!(
            require_pending_review(&json!({"outcome": "applied"}))
                .expect_err("an unreviewed apply")
                .contains("without review")
        );
        assert!(require_pending_review(&json!({"outcome": "rejected"})).is_err());
        assert!(require_pending_review(&json!({})).is_err());
    }
}

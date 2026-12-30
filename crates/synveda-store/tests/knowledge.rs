//! Acceptance evidence: stable Knowledge aggregates, immutable
//! revisions, normalised provenance, bitemporal current-state correctness and
//! forced-RLS tenant isolation (ADR-0080).
//!
//! These tests need Postgres and skip when `DATABASE_URL` is absent. The
//! database-backed gate runs them through `make db-test`.

#[path = "support/tenant_fixture.rs"]
mod tenant_fixture;

use std::collections::HashSet;
use std::sync::OnceLock;
use std::time::Duration;

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use synveda_store::knowledge::{
    self, NewKnowledgeItem, NewKnowledgeRelation, NewKnowledgeRevision, NewKnowledgeSource,
};
use synveda_store::sessions::{NewSession, NewSessionEvent};
use synveda_store::workspaces::NewWorkspace;
use synveda_store::{knowledge_search, rls, scopes, sessions, workspaces};
use synveda_types::knowledge::{
    KnowledgeLifecycleState, KnowledgeOrigin, KnowledgeRelationType, KnowledgeRevisionContent,
    KnowledgeSourceType, KnowledgeType,
};
use synveda_types::session::SessionEventType;
use synveda_types::{
    Error, KnowledgeItemId, KnowledgeRelationId, KnowledgeRevisionId, KnowledgeSourceId, ScopeId,
    Sensitivity, SessionId, TenantId, TenantStatus, WorkspaceId,
};

struct Db {
    rt: tokio::runtime::Runtime,
    pool: PgPool,
}

fn db() -> Option<&'static Db> {
    static DB: OnceLock<Option<Db>> = OnceLock::new();
    DB.get_or_init(|| {
        let url = tenant_fixture::database_url("Knowledge tests")?;
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("build tokio runtime");
        let pool = rt.block_on(async {
            let pool = PgPoolOptions::new()
                .max_connections(4)
                .connect(&url)
                .await
                .expect("connect to DATABASE_URL");
            synveda_store::epoch::verify(&pool)
                .await
                .expect("apply migrations");
            pool
        });
        Some(Db { rt, pool })
    })
    .as_ref()
}

async fn tick() {
    tokio::time::sleep(Duration::from_millis(5)).await;
}

async fn new_tenant(pool: &PgPool) -> (TenantId, ScopeId) {
    let tenant_id = TenantId::new();
    let slug = format!("knowledge-{}", tenant_id.as_uuid().simple());
    tenant_fixture::create(
        pool,
        tenant_id,
        &slug,
        "Knowledge acceptance fixture",
        TenantStatus::Active,
    )
    .await
    .expect("create tenant");
    let mut tx = tenant_fixture::begin(pool, tenant_id).await;
    let root = scopes::ensure_tenant_root(&mut tx, tenant_id)
        .await
        .expect("ensure tenant root");
    tx.commit().await.expect("commit tenant root");
    (tenant_id, root.id)
}

fn manual_source(tenant_id: TenantId, scope_id: ScopeId) -> NewKnowledgeSource {
    NewKnowledgeSource {
        id: KnowledgeSourceId::new(),
        tenant_id,
        scope_id,
        source_type: KnowledgeSourceType::Manual,
        session_event_id: None,
        import_artifact_id: None,
        locator: None,
        source_revision: None,
        content_hash: None,
        metadata: serde_json::json!({"method": "acceptance_test"}),
        created_by: Some("test:knowledge".to_owned()),
    }
}

fn item(tenant_id: TenantId, scope_id: ScopeId, knowledge_type: KnowledgeType) -> NewKnowledgeItem {
    NewKnowledgeItem {
        id: KnowledgeItemId::new(),
        tenant_id,
        scope_id,
        project_id: None,
        owner_principal_id: None,
        knowledge_type,
        origin: KnowledgeOrigin::Authored,
        created_by: Some("test:knowledge".to_owned()),
    }
}

fn revision(title: &str, body: &str) -> NewKnowledgeRevision {
    NewKnowledgeRevision {
        id: KnowledgeRevisionId::new(),
        content: KnowledgeRevisionContent {
            title: title.to_owned(),
            body_markdown: body.to_owned(),
            summary: title.to_owned(),
            tags: vec!["http".to_owned(), "observability".to_owned()],
            sensitivity: Sensitivity::Internal,
            confidence_permille: 900,
            valid_from: Utc::now(),
            valid_to: None,
            stale_after: None,
            verification_metadata: serde_json::json!({"method": "reviewed"}),
            metadata: serde_json::json!({}),
        },
        created_by: Some("test:knowledge".to_owned()),
    }
}

async fn create_item(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    new: &NewKnowledgeItem,
    new_revision: &NewKnowledgeRevision,
    source_id: KnowledgeSourceId,
) -> knowledge::KnowledgeSnapshot {
    knowledge::create_item(&mut *tx, new, new_revision, &[source_id])
        .await
        .expect("create Knowledge item")
}

fn root_filters(scope_id: ScopeId, at: DateTime<Utc>) -> knowledge_search::Filters {
    knowledge_search::Filters {
        scope_ids: vec![scope_id],
        workspace_id: None,
        project_id: None,
        scope_id: None,
        owner_principal_id: None,
        knowledge_type: None,
        origin: None,
        lifecycle: None,
        tag: None,
        source_type: None,
        updated_from: None,
        updated_before: None,
        stale: None,
        at,
        as_known_at: None,
        include_history: false,
        include_transitional: false,
    }
}

#[test]
fn current_search_heads_and_explicit_transaction_history_stay_distinct() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        let (tenant_id, root_scope_id) = new_tenant(&db.pool).await;
        let source = manual_source(tenant_id, root_scope_id);
        let new_item = item(tenant_id, root_scope_id, KnowledgeType::Convention);
        let mut new_revision = revision("Request correlation", "Propagate request correlation.");
        new_revision.content.valid_from = Utc::now() - chrono::Duration::days(1);
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        knowledge::create_source(&mut tx, &source)
            .await
            .expect("create source");
        let active = create_item(&mut tx, &new_item, &new_revision, source.id).await;
        for dimension in [16, 1024] {
            knowledge_search::insert_embedding(
                &mut tx,
                tenant_id,
                new_revision.id,
                &format!("cpr17-current-{dimension}"),
                &vec![1.0; dimension],
            )
            .await
            .expect("insert immutable revision embedding");
        }
        tx.commit().await.expect("commit active Knowledge");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let archived = knowledge::set_lifecycle(
            &mut tx,
            tenant_id,
            new_item.id,
            new_revision.id,
            KnowledgeLifecycleState::Archived,
            Some("test:knowledge"),
        )
        .await
        .expect("archive Knowledge")
        .expect("item exists");
        tx.commit().await.expect("commit archived Knowledge");

        // Hold valid time before the archive. Only an explicit transaction
        // cutoff may rewind its database-stamped lifecycle or aggregate head.
        let mut filters = root_filters(root_scope_id, active.item.transaction_from);
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        for (cutoff, lifecycle, expected) in [
            (None, None, None),
            (Some(active.item.transaction_from), None, Some(&active)),
            (
                None,
                Some(KnowledgeLifecycleState::Archived),
                Some(&archived),
            ),
            (
                Some(active.item.transaction_from),
                Some(KnowledgeLifecycleState::Archived),
                None,
            ),
        ] {
            filters.as_known_at = cutoff;
            filters.lifecycle = lifecycle;
            let mut legs = vec![
                knowledge_search::list_candidates(&mut tx, tenant_id, &filters, None, 10)
                    .await
                    .expect("list selected heads"),
                knowledge_search::lexical_candidates(
                    &mut tx,
                    tenant_id,
                    &filters,
                    "correlation",
                    10,
                )
                .await
                .expect("search selected heads lexically"),
            ];
            for dimension in [16, 1024] {
                legs.push(
                    knowledge_search::semantic_candidates(
                        &mut tx,
                        tenant_id,
                        &filters,
                        &format!("cpr17-current-{dimension}"),
                        &vec![1.0; dimension],
                        10,
                    )
                    .await
                    .expect("search selected heads by revision vector"),
                );
            }
            for candidates in legs {
                match expected {
                    Some(snapshot) => {
                        assert_eq!(candidates.len(), 1);
                        assert_eq!(candidates[0].item_id, new_item.id);
                        assert_eq!(candidates[0].updated_at, snapshot.item.updated_at);
                    }
                    None => assert!(candidates.is_empty(), "{candidates:?}"),
                }
            }
        }
        tx.commit().await.expect("commit selected-head reads");
    });
}

#[test]
fn flags_and_quoted_words_in_prose_keep_lexical_recall() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        let (tenant_id, root_scope_id) = new_tenant(&db.pool).await;
        let source = manual_source(tenant_id, root_scope_id);
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        knowledge::create_source(&mut tx, &source)
            .await
            .expect("create source");
        let mut crash_loop_items = HashSet::new();
        for (title, body) in [
            (
                "Backend crash loop",
                "The backend restarted in a crash loop after db-timeout fired.",
            ),
            (
                "Raise the db-timeout",
                "A short db-timeout caused the backend crash loop.",
            ),
            ("Crash loop runbook", "Check the backend pod logs first."),
        ] {
            let new_item = item(tenant_id, root_scope_id, KnowledgeType::Episode);
            create_item(&mut tx, &new_item, &revision(title, body), source.id).await;
            crash_loop_items.insert(new_item.id);
        }
        let unrelated = item(tenant_id, root_scope_id, KnowledgeType::Convention);
        create_item(
            &mut tx,
            &unrelated,
            &revision("Request correlation", "Propagate request correlation."),
            source.id,
        )
        .await;
        tx.commit().await.expect("commit Knowledge");

        let filters = root_filters(root_scope_id, Utc::now());
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        for query in [
            "What caused the backend crash loop?",
            "What caused the backend crash loop with db-timeout?",
            "What caused the backend crash loop with --db-timeout?",
            "What caused the \"backend\" crash loop?",
        ] {
            let found =
                knowledge_search::lexical_candidates(&mut tx, tenant_id, &filters, query, 10)
                    .await
                    .expect("search Knowledge lexically")
                    .into_iter()
                    .map(|candidate| candidate.item_id)
                    .collect::<HashSet<_>>();
            assert_eq!(found, crash_loop_items, "{query}");
        }
        tx.rollback().await.expect("finish lexical reads");
    });
}

#[test]
fn revisions_are_immutable_and_current_projection_is_bitemporal() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        let (tenant_id, root_scope_id) = new_tenant(&db.pool).await;
        let source = manual_source(tenant_id, root_scope_id);
        let new_item = item(tenant_id, root_scope_id, KnowledgeType::Convention);
        let first_revision = revision("Request correlation", "Use `X-Request-Id`.");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        knowledge::create_source(&mut tx, &source)
            .await
            .expect("create source");
        let first = create_item(&mut tx, &new_item, &first_revision, source.id).await;
        tx.commit().await.expect("commit first revision");

        tick().await;
        let second_revision = revision("Trace propagation", "Use `traceparent`.");
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let second = knowledge::append_revision(
            &mut tx,
            tenant_id,
            new_item.id,
            first_revision.id,
            &second_revision,
            &[source.id],
        )
        .await
        .expect("append revision")
        .expect("item exists");
        tx.commit().await.expect("commit second revision");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let current = knowledge::current(&mut *tx, tenant_id, new_item.id)
            .await
            .expect("read current")
            .expect("current item");
        assert_eq!(current, second);
        assert_eq!(current.revision.id, second_revision.id);
        assert_eq!(current.revision.revision_number, 2);
        assert_eq!(current.revision.content.body_markdown, "Use `traceparent`.");

        let history = knowledge::as_known_at(
            &mut *tx,
            tenant_id,
            new_item.id,
            first.item.transaction_from,
        )
        .await
        .expect("read transaction history")
        .expect("first head state");
        assert_eq!(history.revision.id, first_revision.id);
        assert_eq!(
            history.revision.content.body_markdown,
            "Use `X-Request-Id`."
        );
        assert!(history.transaction_to.is_some());

        let revisions = knowledge::revisions(&mut *tx, tenant_id, new_item.id)
            .await
            .expect("list revisions");
        assert_eq!(revisions.len(), 2);
        assert_eq!(revisions[0].id, first_revision.id);
        assert_eq!(revisions[1].id, second_revision.id);
        assert_ne!(revisions[0].content_hash, revisions[1].content_hash);
        tx.commit().await.expect("commit Knowledge reads");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let stale = knowledge::append_revision(
            &mut tx,
            tenant_id,
            new_item.id,
            first_revision.id,
            &revision("Lost update", "This must not be stored."),
            &[source.id],
        )
        .await
        .expect_err("stale precondition is rejected");
        assert!(matches!(stale, Error::Conflict { .. }));
        drop(tx);

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let mutation = sqlx::query!(
            "update knowledge_revisions set title = 'mutated' where tenant_id = $1 and id = $2",
            tenant_id.as_uuid(),
            first_revision.id.as_uuid(),
        )
        .execute(&mut *tx)
        .await;
        assert!(
            mutation.is_err(),
            "revision rows are append-only for every role"
        );
    });
}

#[test]
fn all_source_shapes_are_real_and_disclosed_by_their_own_scope() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        let (tenant_id, root_scope_id) = new_tenant(&db.pool).await;
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let workspace = workspaces::create(
            &mut tx,
            &NewWorkspace {
                id: WorkspaceId::new(),
                tenant_id,
                slug: "source-workspace".to_owned(),
                display_name: "Source workspace".to_owned(),
                description: None,
                created_by: None,
            },
        )
        .await
        .expect("create workspace");
        let session = sessions::create(
            &mut tx,
            &NewSession {
                id: SessionId::new(),
                tenant_id,
                workspace_id: workspace.id,
                project_id: None,
                principal_id: "principal:alice".to_owned(),
                client_name: "knowledge-acceptance".to_owned(),
                client_version: Some("1.0.0".to_owned()),
                client_installation_id: None,
                external_session_id: None,
                agent_name: Some("fixture".to_owned()),
                model_name: None,
                repository_id: None,
                branch: None,
                task_summary: Some("Exercise provenance".to_owned()),
                metadata: serde_json::json!({}),
            },
        )
        .await
        .expect("create session");
        let event = sessions::append_events(
            &mut tx,
            tenant_id,
            session.id,
            &[NewSessionEvent {
                event_type: SessionEventType::MessageUser,
                event_schema_version: 1,
                client_event_id: "knowledge-source-event".to_owned(),
                occurred_at: Utc::now(),
                payload: serde_json::json!({"text": "Use provider event IDs"}),
                source_payload_hash: sessions::payload_hash(
                    &serde_json::json!({"text": "Use provider event IDs"}),
                ),
                redactions: None,
                quarantine: false,
            }],
        )
        .await
        .expect("append source event")
        .remove(0)
        .event;

        let shapes = [
            NewKnowledgeSource {
                id: KnowledgeSourceId::new(),
                tenant_id,
                scope_id: workspace.scope_id,
                source_type: KnowledgeSourceType::SessionEvent,
                session_event_id: Some(event.id),
                import_artifact_id: None,
                locator: None,
                source_revision: None,
                content_hash: Some(event.payload_hash.clone()),
                metadata: serde_json::json!({}),
                created_by: Some("test:knowledge".to_owned()),
            },
            manual_source(tenant_id, root_scope_id),
            located_source(
                tenant_id,
                root_scope_id,
                KnowledgeSourceType::Document,
                "docs/runbook.md",
            ),
            located_source(
                tenant_id,
                workspace.scope_id,
                KnowledgeSourceType::Repository,
                "src/http.rs",
            ),
            located_source(
                tenant_id,
                workspace.scope_id,
                KnowledgeSourceType::Url,
                "https://example.test/design",
            ),
            located_source(
                tenant_id,
                workspace.scope_id,
                KnowledgeSourceType::Okf,
                "knowledge/request-ids.md",
            ),
            located_source(
                tenant_id,
                workspace.scope_id,
                KnowledgeSourceType::SystemDerived,
                "extractor@1:event-set",
            ),
        ];
        for source in &shapes {
            knowledge::create_source(&mut tx, source)
                .await
                .unwrap_or_else(|error| panic!("create {} source: {error}", source.source_type));
        }
        let new_item = item(tenant_id, root_scope_id, KnowledgeType::Fact);
        let new_revision = revision("Provider idempotency", "Deduplicate by provider event ID.");
        let source_ids: Vec<_> = shapes.iter().map(|source| source.id).collect();
        knowledge::create_item(&mut tx, &new_item, &new_revision, &source_ids)
            .await
            .expect("create item with all source families");
        tx.commit().await.expect("commit source fixture");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let root_visible =
            knowledge::visible_sources(&mut *tx, tenant_id, new_revision.id, &[root_scope_id])
                .await
                .expect("root-visible sources");
        assert_eq!(
            root_visible
                .iter()
                .map(|source| source.source_type)
                .collect::<Vec<_>>(),
            [KnowledgeSourceType::Manual, KnowledgeSourceType::Document]
        );
        let workspace_visible =
            knowledge::visible_sources(&mut *tx, tenant_id, new_revision.id, &[workspace.scope_id])
                .await
                .expect("workspace-visible sources");
        assert_eq!(workspace_visible.len(), 5);
        assert_eq!(workspace_visible[0].session_event_id, Some(event.id));
        assert_eq!(
            knowledge::visible_sources(
                &mut *tx,
                tenant_id,
                new_revision.id,
                &[root_scope_id, workspace.scope_id],
            )
            .await
            .expect("all visible sources")
            .len(),
            KnowledgeSourceType::ALL.len()
        );
        tx.commit().await.expect("commit visible-source reads");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let confused = NewKnowledgeSource {
            id: KnowledgeSourceId::new(),
            tenant_id,
            scope_id: root_scope_id,
            source_type: KnowledgeSourceType::SessionEvent,
            session_event_id: Some(event.id),
            import_artifact_id: None,
            locator: None,
            source_revision: None,
            content_hash: Some(event.payload_hash),
            metadata: serde_json::json!({}),
            created_by: None,
        };
        let error = knowledge::create_source(&mut tx, &confused)
            .await
            .expect_err("an event cannot be relabelled into a broader scope");
        assert!(matches!(error, Error::Invalid { .. }));
    });
}

fn located_source(
    tenant_id: TenantId,
    scope_id: ScopeId,
    source_type: KnowledgeSourceType,
    locator: &str,
) -> NewKnowledgeSource {
    NewKnowledgeSource {
        id: KnowledgeSourceId::new(),
        tenant_id,
        scope_id,
        source_type,
        session_event_id: None,
        import_artifact_id: None,
        locator: Some(locator.to_owned()),
        source_revision: Some("fixture-revision".to_owned()),
        content_hash: Some("a".repeat(64)),
        metadata: serde_json::json!({"extension": {"kept": true}}),
        created_by: Some("test:knowledge".to_owned()),
    }
}

#[test]
fn relation_vocabulary_is_append_only() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        let (tenant_id, root_scope_id) = new_tenant(&db.pool).await;
        let source = manual_source(tenant_id, root_scope_id);
        let source_item = item(tenant_id, root_scope_id, KnowledgeType::Decision);
        let target_item = item(tenant_id, root_scope_id, KnowledgeType::Convention);
        let source_revision = revision("New convention", "Use `traceparent`.");
        let target_revision = revision("Old convention", "Use `X-Request-Id`.");
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        knowledge::create_source(&mut tx, &source)
            .await
            .expect("create relation source");
        create_item(&mut tx, &source_item, &source_revision, source.id).await;
        create_item(&mut tx, &target_item, &target_revision, source.id).await;
        let mut relation_ids = Vec::new();
        for relation_type in KnowledgeRelationType::ALL {
            let new = NewKnowledgeRelation {
                id: KnowledgeRelationId::new(),
                tenant_id,
                source_item_id: source_item.id,
                target_item_id: target_item.id,
                asserting_revision_id: source_revision.id,
                relation_type: *relation_type,
                metadata: serde_json::json!({}),
                created_by: Some("test:knowledge".to_owned()),
            };
            knowledge::add_relation(&mut tx, &new)
                .await
                .unwrap_or_else(|error| panic!("create {relation_type}: {error}"));
            relation_ids.push(new.id);
        }
        tx.commit().await.expect("commit relations");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let relations = knowledge::relations(&mut *tx, tenant_id, source_item.id)
            .await
            .expect("list relations");
        assert_eq!(relations.len(), KnowledgeRelationType::ALL.len());
        let actual: HashSet<_> = relations
            .iter()
            .map(|relation| relation.relation_type)
            .collect();
        let expected: HashSet<_> = KnowledgeRelationType::ALL.iter().copied().collect();
        assert_eq!(actual, expected);
        tx.commit().await.expect("commit relation read");

        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let mutation = sqlx::query!(
            "update knowledge_relations set relation_type = 'supports' where tenant_id = $1 and id = $2",
            tenant_id.as_uuid(),
            relation_ids[1].as_uuid(),
        )
        .execute(&mut *tx)
        .await;
        assert!(mutation.is_err(), "relation claims are append-only");
    });
}

#[test]
fn forced_rls_hides_every_knowledge_relation_from_another_tenant() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        // One physical connection serves both tenants, so the denial below
        // also proves that a reused pooled session carries no tenant context.
        let url = std::env::var("DATABASE_URL").expect("DATABASE_URL is set");
        let pool = PgPoolOptions::new()
            .max_connections(1)
            .connect(&url)
            .await
            .expect("connect a single-session pool");
        let (hidden_tenant, root_scope_id) = new_tenant(&pool).await;
        let source = manual_source(hidden_tenant, root_scope_id);
        let first_item = item(hidden_tenant, root_scope_id, KnowledgeType::Fact);
        let second_item = item(hidden_tenant, root_scope_id, KnowledgeType::Fact);
        let first_revision = revision("First", "First revision.");
        let second_revision = revision("Second", "Second item.");
        let mut tx = tenant_fixture::begin(&pool, hidden_tenant).await;
        knowledge::create_source(&mut tx, &source)
            .await
            .expect("create hidden source");
        create_item(&mut tx, &first_item, &first_revision, source.id).await;
        create_item(&mut tx, &second_item, &second_revision, source.id).await;
        let next_revision = revision("First updated", "Second revision.");
        knowledge::append_revision(
            &mut tx,
            hidden_tenant,
            first_item.id,
            first_revision.id,
            &next_revision,
            &[source.id],
        )
        .await
        .expect("append hidden revision")
        .expect("hidden item exists");
        knowledge_search::insert_embedding(
            &mut tx,
            hidden_tenant,
            next_revision.id,
            "isolation-16",
            &[1.0; 16],
        )
        .await
        .expect("insert hidden revision embedding");
        knowledge::add_relation(
            &mut tx,
            &NewKnowledgeRelation {
                id: KnowledgeRelationId::new(),
                tenant_id: hidden_tenant,
                source_item_id: first_item.id,
                target_item_id: second_item.id,
                asserting_revision_id: next_revision.id,
                relation_type: KnowledgeRelationType::RelatedTo,
                metadata: serde_json::json!({}),
                created_by: None,
            },
        )
        .await
        .expect("create hidden relation");
        tx.commit().await.expect("commit hidden fixture");
        let known_at = Utc::now();
        let filters = root_filters(root_scope_id, known_at);
        let historical = knowledge_search::Filters {
            as_known_at: Some(known_at),
            include_history: true,
            ..filters.clone()
        };

        let (other_tenant, _) = new_tenant(&pool).await;
        let mut tx = rls::begin_tenant_tx(&pool, other_tenant)
            .await
            .expect("begin other-tenant transaction");
        sqlx::raw_sql("set local role synveda_app")
            .execute(&mut *tx)
            .await
            .expect("demote to application role");
        let counts = sqlx::query!(
            r#"
            select
                (select count(*) from knowledge_items where tenant_id = $1) as "items!",
                (select count(*) from knowledge_items_history where tenant_id = $1) as "history!",
                (select count(*) from knowledge_revisions where tenant_id = $1) as "revisions!",
                (select count(*) from knowledge_sources where tenant_id = $1) as "sources!",
                (select count(*) from knowledge_revision_sources where tenant_id = $1) as "links!",
                (select count(*) from knowledge_relations where tenant_id = $1) as "relations!",
                (select count(*) from knowledge_revision_embeddings where tenant_id = $1)
                    as "embeddings!"
            "#,
            hidden_tenant.as_uuid(),
        )
        .fetch_one(&mut *tx)
        .await
        .expect("query hidden Knowledge relations");
        assert_eq!(
            [
                counts.items,
                counts.history,
                counts.revisions,
                counts.sources,
                counts.links,
                counts.relations,
                counts.embeddings,
            ],
            [0; 7]
        );
        let visible =
            hidden_reads(&mut tx, hidden_tenant, first_item.id, &filters, &historical).await;
        assert_eq!(
            visible, [0; 6],
            "another tenant reached hidden Knowledge reads"
        );
        tx.rollback().await.expect("finish other-tenant reads");

        // Positive control on the same physical session: the owner sees every leg.
        let mut tx = tenant_fixture::begin(&pool, hidden_tenant).await;
        let visible =
            hidden_reads(&mut tx, hidden_tenant, first_item.id, &filters, &historical).await;
        assert_eq!(visible, [1, 1, 2, 1, 1, 2], "owner reads must stay visible");
        tx.rollback().await.expect("finish owner reads");
        pool.close().await;
    });
}

/// Current, as-known, listed, lexical, semantic and historical-listing
/// result counts for one tenant's Knowledge through the caller-executed SQL.
async fn hidden_reads(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    tenant_id: TenantId,
    item_id: KnowledgeItemId,
    filters: &knowledge_search::Filters,
    historical: &knowledge_search::Filters,
) -> [usize; 6] {
    let current = knowledge::current(&mut **tx, tenant_id, item_id)
        .await
        .expect("read current Knowledge");
    let known = knowledge::as_known_at(&mut **tx, tenant_id, item_id, Utc::now())
        .await
        .expect("read as-known Knowledge");
    let listed = knowledge_search::list_candidates(tx, tenant_id, filters, None, 10)
        .await
        .expect("list Knowledge candidates");
    let lexical = knowledge_search::lexical_candidates(tx, tenant_id, filters, "revision", 10)
        .await
        .expect("search Knowledge lexically");
    let semantic = knowledge_search::semantic_candidates(
        tx,
        tenant_id,
        filters,
        "isolation-16",
        &[1.0; 16],
        10,
    )
    .await
    .expect("search Knowledge by vector");
    let history = knowledge_search::list_candidates(tx, tenant_id, historical, None, 10)
        .await
        .expect("list historical Knowledge candidates");
    [
        usize::from(current.is_some()),
        usize::from(known.is_some()),
        listed.len(),
        lexical.len(),
        semantic.len(),
        history.len(),
    ]
}

#[test]
fn lifecycle_changes_preserve_content_and_head_history() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        let (tenant_id, root_scope_id) = new_tenant(&db.pool).await;
        let source = manual_source(tenant_id, root_scope_id);
        let new_item = item(tenant_id, root_scope_id, KnowledgeType::Warning);
        let new_revision = revision("Temporary warning", "Do not deploy during maintenance.");
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        knowledge::create_source(&mut tx, &source)
            .await
            .expect("create lifecycle source");
        create_item(&mut tx, &new_item, &new_revision, source.id).await;
        tx.commit().await.expect("commit lifecycle fixture");

        tick().await;
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        let archived = knowledge::set_lifecycle(
            &mut tx,
            tenant_id,
            new_item.id,
            new_revision.id,
            KnowledgeLifecycleState::Archived,
            Some("test:knowledge"),
        )
        .await
        .expect("archive lifecycle")
        .expect("item exists");
        tx.commit().await.expect("commit lifecycle update");
        assert_eq!(
            archived.item.lifecycle_state,
            KnowledgeLifecycleState::Archived
        );
        assert_eq!(archived.revision.id, new_revision.id);
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        assert_eq!(
            knowledge::revisions(&mut *tx, tenant_id, new_item.id)
                .await
                .expect("revisions after lifecycle update")
                .len(),
            1,
            "a lifecycle transition does not invent a content revision"
        );
        tx.commit().await.expect("commit lifecycle revision read");
    });
}

#[test]
fn sealed_export_projection_contains_complete_knowledge_history_and_provenance() {
    let Some(db) = db() else { return };
    db.rt.block_on(async {
        let (tenant_id, root_scope_id) = new_tenant(&db.pool).await;
        let source = manual_source(tenant_id, root_scope_id);
        let former = item(tenant_id, root_scope_id, KnowledgeType::Convention);
        let current = item(tenant_id, root_scope_id, KnowledgeType::Convention);
        let former_revision = revision("Request id", "Use `X-Request-Id`.");
        let current_revision = revision("Trace context", "Use `traceparent`.");
        let mut tx = tenant_fixture::begin(&db.pool, tenant_id).await;
        knowledge::create_source(&mut tx, &source)
            .await
            .expect("create export source");
        create_item(&mut tx, &former, &former_revision, source.id).await;
        create_item(&mut tx, &current, &current_revision, source.id).await;
        let amended = revision(
            "Trace context everywhere",
            "Use `traceparent` on public APIs.",
        );
        knowledge::append_revision(
            &mut tx,
            tenant_id,
            current.id,
            current_revision.id,
            &amended,
            &[source.id],
        )
        .await
        .expect("append export revision")
        .expect("current item");
        knowledge::add_relation(
            &mut tx,
            &NewKnowledgeRelation {
                id: KnowledgeRelationId::new(),
                tenant_id,
                source_item_id: current.id,
                target_item_id: former.id,
                asserting_revision_id: amended.id,
                relation_type: KnowledgeRelationType::Supersedes,
                metadata: serde_json::json!({}),
                created_by: Some("test:knowledge".to_owned()),
            },
        )
        .await
        .expect("create export relation");
        tx.commit().await.expect("commit export fixture");

        let mut tx = rls::begin_tenant_tx(&db.pool, tenant_id)
            .await
            .expect("begin export snapshot");
        let exported = knowledge::export_tenant(&mut tx, tenant_id)
            .await
            .expect("export Knowledge snapshot");
        tx.commit().await.expect("commit export snapshot");

        assert_eq!(exported.item_count, 2);
        assert_eq!(exported.revision_count, 3);
        assert_eq!(exported.source_count, 1);
        assert_eq!(exported.relation_count, 1);
        assert_eq!(exported.head_history.as_array().map(Vec::len), Some(3));
        assert_eq!(exported.revisions.as_array().map(Vec::len), Some(3));
        assert_eq!(exported.sources.as_array().map(Vec::len), Some(1));
        assert_eq!(exported.revision_sources.as_array().map(Vec::len), Some(3));
        assert_eq!(exported.relations.as_array().map(Vec::len), Some(1));
        let encoded = serde_json::to_string(&exported.revisions).expect("encode revisions");
        assert!(encoded.contains("X-Request-Id"));
        assert!(encoded.contains("traceparent"));
    });
}

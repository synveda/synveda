//! A second person continues a Session someone else opened.
#[path = "support/context_world.rs"]
mod context_world;
use context_world::*;

const OCCURRED_AT: &str = "2026-12-03T10:00:00.123456Z";

async fn append(world: &World, token: &str, id: &str, occurred_at: &str) -> (StatusCode, Value) {
    let event = json!({"event_type": "tool.invoked", "client_event_id": id,
        "occurred_at": occurred_at, "payload": {"calls": [{"name": "pay", "input": "{}"}]}});
    call(
        &world.app,
        "POST",
        &format!("/v1/sessions/{}/events", world.alice_session),
        token,
        None,
        Some(json!({"events": [event]})),
    )
    .await
}

async fn grant(world: &World, subject: &str, role: RoleKey) {
    let mut tx = rls::begin_tenant_tx(&world.state.pool, world.tenant_id)
        .await
        .expect("tenant transaction");
    seed_grant(&mut tx, world.tenant_id, world.project_scope, subject, role).await;
    tx.commit().await.expect("commit grant");
}

async fn shared_and_private_knowledge(world: &World) -> (String, String) {
    let (shared, _) = create_knowledge(
        world,
        "shared",
        world.project_scope,
        Some(&world.project_id),
        None,
        &format!("Zephyr {}", distinct_words("shared")),
        "SHAREDBODY zephyr",
        None,
    )
    .await;
    let (private, _) = create_knowledge(
        world,
        "private",
        world.alice_scope,
        None,
        Some(ALICE),
        &format!("Zephyr {}", distinct_words("private")),
        "ALICEPRIVATE zephyr",
        None,
    )
    .await;
    (shared, private)
}

async fn bobs_private_knowledge(world: &World) {
    let mut tx = rls::begin_tenant_tx(&world.state.pool, world.tenant_id)
        .await
        .expect("tenant transaction");
    let scope = identities::by_subject(&mut *tx, world.tenant_id, BOB)
        .await
        .expect("read identity")
        .expect("Bob's identity")
        .scope_id;
    tx.commit().await.expect("commit read");
    let title = format!("Zephyr {}", distinct_words("bob"));
    let body = json!({"scope_id": scope, "owner_principal_id": BOB,
        "knowledge_type": "convention", "origin": "authored",
        "content": content(&title, "BOBPRIVATE zephyr", None),
        "sources": [{"scope_id": scope, "source_type": "manual"}]});
    let (status, created) = call(
        &world.app,
        "POST",
        "/v1/knowledge",
        &world.bob_token,
        Some("bob-private"),
        Some(body),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    let query = json!({"query": "zephyr"});
    let (_, run) = run_with(world, &world.bob_token, &world.bob_session, "bob", query).await;
    assert!(run.to_string().contains("BOBPRIVATE"), "{run}");
}

#[tokio::test]
async fn a_member_may_append_to_anothers_session_under_their_own_name() {
    let _guard = serial().await;
    let Some(world) = admitted_world().await else {
        return;
    };
    let (status, _) = append(&world, &world.alice_token, "call-1", OCCURRED_AT).await;
    assert_eq!(status, StatusCode::OK);

    let (status, resent) = append(&world, &world.bob_token, "call-1", OCCURRED_AT).await;
    assert_eq!(status, StatusCode::OK, "{resent}");
    assert_eq!(resent["appended"], 0);
    assert_eq!(resent["duplicates"], 1);

    let (status, changed) =
        append(&world, &world.bob_token, "call-1", "2026-12-03T10:00:01Z").await;
    assert_eq!(status, StatusCode::CONFLICT, "{changed}");

    let path = format!("/v1/sessions/{}", world.alice_session);
    let (status, session) = call(&world.app, "GET", &path, &world.bob_token, None, None).await;
    assert_eq!(status, StatusCode::OK, "{session}");
    assert_eq!(session["status"], "active");

    let (status, answered) = append(&world, &world.bob_token, "call-2", OCCURRED_AT).await;
    assert_eq!(status, StatusCode::OK, "{answered}");
    assert_eq!(answered["appended"], 1);
    let actors: Vec<String> = audit_events(&world)
        .await
        .into_iter()
        .filter(|event| event.payload["appended"] == 1)
        .map(|event| event.actor_subject)
        .collect();
    assert_eq!(actors, [ALICE, BOB]);
}

#[tokio::test]
async fn a_caller_without_session_write_is_refused_even_for_a_recorded_event() {
    let _guard = serial().await;
    let Some(world) = admitted_world().await else {
        return;
    };
    append(&world, &world.alice_token, "call-1", OCCURRED_AT).await;
    for role in [None, Some(RoleKey::Viewer), Some(RoleKey::Reviewer)] {
        if let Some(role) = role {
            grant(&world, MALLORY, role).await;
        }
        let (status, refused) = append(&world, &world.mallory_token, "call-1", OCCURRED_AT).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{role:?} {refused}");
        assert_eq!(refused["kind"], "policy_denied");
    }
}

#[tokio::test]
async fn anothers_context_run_names_only_knowledge_the_reader_may_see() {
    let _guard = serial().await;
    let Some(world) = admitted_world().await else {
        return;
    };
    let (shared, private) = shared_and_private_knowledge(&world).await;
    let session = &world.alice_session;
    let query = json!({"query": "zephyr"});
    let (_, run) = run_with(&world, &world.alice_token, session, "context", query).await;
    let run_id = run["id"].as_str().expect("context run id");

    let selected = |detail: &Value| -> Vec<String> {
        detail["selections"]
            .as_array()
            .expect("selections")
            .iter()
            .filter_map(|selection| selection["knowledge_item_id"].as_str())
            .map(str::to_owned)
            .collect()
    };
    let mut alice_sees = selected(&detail(&world, &world.alice_token, run_id).await);
    alice_sees.sort();
    let mut both = vec![shared.clone(), private.clone()];
    both.sort();
    assert_eq!(alice_sees, both);

    let bob_detail = detail(&world, &world.bob_token, run_id).await;
    assert_eq!(selected(&bob_detail), std::slice::from_ref(&shared));
    assert!(!bob_detail.to_string().contains("ALICEPRIVATE"));

    let (status, expanded) = call(
        &world.app,
        "POST",
        &format!("/v1/sessions/{session}/knowledge-expand"),
        &world.bob_token,
        None,
        Some(json!({"ids": [shared, private]})),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{expanded}");
    assert_eq!(expanded["items"][0]["status"], "served");
    assert_eq!(expanded["items"][1]["status"], "not_found_at_as_of");
    assert!(!expanded.to_string().contains("ALICEPRIVATE"));
}

#[tokio::test]
#[ignore = "needs a Python environment with LangGraph; run make langgraph-acceptance"]
async fn a_langgraph_thread_passes_between_people_on_one_session() {
    let _guard = serial().await;
    let world = admitted_world()
        .await
        .expect("acceptance requires the database fixture");
    shared_and_private_knowledge(&world).await;
    bobs_private_knowledge(&world).await;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind gateway");
    let gateway = format!("http://{}", listener.local_addr().expect("gateway address"));
    let server = tokio::spawn(axum::serve(listener, world.app.clone()).into_future());

    let repo = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let python = std::env::var("SYNVEDA_PYTHON").unwrap_or_else(|_| "python3".to_owned());
    let script = tokio::process::Command::new(python)
        .arg(repo.join("adapters/langgraph/tests/gateway_handover.py"))
        .env("GATEWAY", gateway)
        .env("WORKSPACE", &world.workspace_id)
        .env("PROJECT", &world.project_id)
        .envs([("ALICE_ID", ALICE), ("ALICE_TOKEN", &world.alice_token)])
        .envs([("BOB_ID", BOB), ("BOB_TOKEN", &world.bob_token)])
        .envs([
            ("MALLORY_ID", MALLORY),
            ("MALLORY_TOKEN", &world.mallory_token),
        ])
        .kill_on_drop(true)
        .output();
    let output = tokio::time::timeout(Duration::from_secs(60), script)
        .await
        .expect("LangGraph deadline")
        .expect("run LangGraph");
    server.abort();
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    let result: Value = serde_json::from_slice(&output.stdout).expect("LangGraph result");

    assert_eq!(result["refused"], "policy_denied");
    assert_eq!(result["paid"], json!([500]));
    let owner_prompt = result["owner_prompt"].as_str().expect("owner prompt");
    assert!(owner_prompt.contains("SHAREDBODY") && owner_prompt.contains("ALICEPRIVATE"));
    let approver_prompt = result["approver_prompt"].as_str().expect("approver prompt");
    assert!(approver_prompt.contains("SHAREDBODY"), "{approver_prompt}");
    assert!(!approver_prompt.contains("PRIVATE"), "{approver_prompt}");
    let bobs_question = result["second_question_prompt"].as_str().expect("prompt");
    assert!(bobs_question.contains("hello from bob"));
    assert!(!bobs_question.contains("BODY") && !bobs_question.contains("PRIVATE"));
    assert!(result["second_session_id"].is_string());
    assert_ne!(result["second_session_id"], result["session_id"]);

    let session = result["session_id"].as_str().expect("Session id");
    let (status, timeline) = call(
        &world.app,
        "GET",
        &format!("/v1/sessions/{session}/timeline"),
        &world.alice_token,
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{timeline}");
    let recorded: Vec<&str> = timeline["entries"]
        .as_array()
        .expect("timeline entries")
        .iter()
        .filter_map(|entry| entry["event_type"].as_str())
        .filter(|event_type| *event_type != "context.knowledge_expanded")
        .collect();
    let refused_then_approved = [
        "message.user",
        "tool.invoked",
        "tool.result",
        "tool.invoked",
        "tool.result",
        "message.assistant",
        "message.user",
        "message.assistant",
    ];
    assert_eq!(recorded, refused_then_approved);
}

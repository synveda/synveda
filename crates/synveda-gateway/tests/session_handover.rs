//! A Session continued by a second person, and Knowledge carried into a later one.
#[path = "support/context_world.rs"]
mod context_world;
use context_world::*;
use synveda_ingest::capture_worker;
use synveda_ingest::extraction::{AnyExtractor, DeterministicExtractor};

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
    let mut tx = tenant_fixture::begin(&world.state.pool, world.tenant_id).await;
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
    let title = format!("Zephyr {}", distinct_words("bob"));
    let body = json!({"scope_id": world.bob_scope, "owner_principal_id": BOB,
        "knowledge_type": "convention", "origin": "authored",
        "content": content(&title, "BOBPRIVATE zephyr", None),
        "sources": [{"scope_id": world.bob_scope, "source_type": "manual"}]});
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
    let (token, session) = (&world.bob_token, &world.bob_session);
    let run = context_run(world, token, session, "bob", "zephyr", None).await;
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
    let (run, alice_detail) =
        traverse(&world, &world.alice_token, session, "context", "zephyr").await;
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
    let mut alice_sees = selected(&alice_detail);
    alice_sees.sort();
    let mut both = vec![shared.clone(), private.clone()];
    both.sort();
    assert_eq!(alice_sees, both);

    let bob_detail = detail(&world, &world.bob_token, run_id).await;
    assert_eq!(selected(&bob_detail), std::slice::from_ref(&shared));
    assert!(!bob_detail.to_string().contains("ALICEPRIVATE"));

    let ids = json!({"ids": [shared, private]});
    let (status, expanded) = expand(&world, &world.bob_token, session, ids).await;
    assert_eq!(status, StatusCode::OK, "{expanded}");
    assert_eq!(expanded["items"][0]["status"], "served");
    assert_eq!(expanded["items"][1]["status"], "not_found_at_as_of");
    assert!(!expanded.to_string().contains("ALICEPRIVATE"));
}

async fn expand_as_alice(world: &World, session: &str, item: &str) -> Value {
    let ids = json!({"ids": [item]});
    let (status, expanded) = expand(world, &world.alice_token, session, ids).await;
    assert_eq!(status, StatusCode::OK, "{expanded}");
    expanded["items"][0].clone()
}

fn refused(item: &str) -> Value {
    json!({"id": item, "status": "not_found_at_as_of"})
}

#[tokio::test]
async fn expanding_in_anothers_session_needs_their_current_access_too() {
    let _guard = serial().await;
    let Some(world) = admitted_world().await else {
        return;
    };
    let (shared, private) = shared_and_private_knowledge(&world).await;
    let session = &world.bob_session;
    let served = expand_as_alice(&world, session, &shared).await;
    assert_eq!(served["status"], "served");
    let unknown = synveda_types::KnowledgeItemId::new().to_string();
    for item in [&private, &unknown] {
        let outcome = expand_as_alice(&world, session, item).await;
        assert_eq!(outcome, refused(item));
    }

    let mut tx = tenant_fixture::begin(&world.state.pool, world.tenant_id).await;
    let filter = access::GrantFilter {
        principal_id: Some(BOB.to_owned()),
        ..access::GrantFilter::default()
    };
    let held = access::list_grants(&mut *tx, world.tenant_id, &filter)
        .await
        .expect("Bob's grants");
    for bobs in held {
        access::revoke_grant(&mut tx, world.tenant_id, bobs.id)
            .await
            .expect("revoke grant");
    }
    tx.commit().await.expect("commit revocation");
    let outcome = expand_as_alice(&world, session, &shared).await;
    assert_eq!(outcome, refused(&shared));

    grant(&world, BOB, RoleKey::Member).await;
    let served = expand_as_alice(&world, session, &shared).await;
    assert_eq!(served["status"], "served");
    let mut tx = tenant_fixture::begin(&world.state.pool, world.tenant_id).await;
    let bob = identities::by_subject(&mut *tx, world.tenant_id, BOB)
        .await
        .expect("read Bob")
        .expect("Bob's identity");
    identities::depart(&mut tx, world.tenant_id, bob.id)
        .await
        .expect("Bob leaves");
    tx.commit().await.expect("commit departure");
    let outcome = expand_as_alice(&world, session, &shared).await;
    assert_eq!(outcome, refused(&shared));
}

#[tokio::test]
async fn nothing_is_served_to_another_in_a_session_no_person_opened() {
    let _guard = serial().await;
    let Some(world) = admitted_world().await else {
        return;
    };
    let (shared, _) = shared_and_private_knowledge(&world).await;
    let mut tx = tenant_fixture::begin(&world.state.pool, world.tenant_id).await;
    seed_identity(&mut tx, world.tenant_id, "service", IdentityKind::Service).await;
    tx.commit().await.expect("commit identity");
    for subject in ["no-identity", "service"] {
        grant(&world, subject, RoleKey::Member).await;
        let lifetime = Duration::from_secs(300);
        let token = Hs256Verifier::new(SECRET).issue(subject, world.tenant_id, lifetime);
        let session = open_session(&world, &token, subject).await;
        let outcome = expand_as_alice(&world, &session, &shared).await;
        assert_eq!(outcome, refused(&shared), "{subject}");
    }
}

async fn run_langgraph(world: &World, script: &str, env: &[(&str, &str)]) -> Value {
    run_langgraph_within(world, script, env, Duration::from_secs(60)).await
}

async fn run_langgraph_within(
    world: &World,
    script: &str,
    env: &[(&str, &str)],
    deadline: Duration,
) -> Value {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind gateway");
    let gateway = format!("http://{}", listener.local_addr().expect("gateway address"));
    let server = tokio::spawn(axum::serve(listener, world.app.clone()).into_future());

    let repo = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let python_path =
        std::env::join_paths([repo.join("sdks/python"), repo.join("adapters/langgraph")])
            .expect("Python path");
    let python = std::env::var("SYNVEDA_PYTHON").unwrap_or_else(|_| "python3".to_owned());
    let run = tokio::process::Command::new(python)
        .arg(repo.join("adapters/langgraph/tests").join(script))
        .env("PYTHONPATH", python_path)
        .env("GATEWAY", gateway)
        .env("WORKSPACE", &world.workspace_id)
        .env("PROJECT", &world.project_id)
        .envs([("ALICE_ID", ALICE), ("ALICE_TOKEN", &world.alice_token)])
        .envs([("BOB_ID", BOB), ("BOB_TOKEN", &world.bob_token)])
        .envs([
            ("MALLORY_ID", MALLORY),
            ("MALLORY_TOKEN", &world.mallory_token),
        ])
        .envs(env.iter().copied())
        .kill_on_drop(true)
        .output();
    let output = tokio::time::timeout(deadline, run)
        .await
        .expect("LangGraph deadline")
        .expect("run LangGraph");
    server.abort();
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    serde_json::from_slice(&output.stdout).expect("LangGraph result")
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
    let result = run_langgraph(&world, "gateway_handover.py", &[]).await;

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
    // The real bearer tokens reach neither store, and checkpoints keep no supplied Knowledge.
    // Both stores hold every question, so neither scan can pass by reading nothing.
    assert_eq!(result["tokens_in_checkpoints"], json!([]));
    assert_eq!(result["tokens_in_traces"], json!([]));
    assert_eq!(result["knowledge_in_checkpoints"], json!([]));
    let asked = json!(["zephyr", "hello from alice", "hello from bob"]);
    assert_eq!(result["asked_in_checkpoints"], asked);
    assert_eq!(result["asked_in_traces"], asked);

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

#[tokio::test]
#[ignore = "needs a Python environment with LangGraph; run make langgraph-acceptance"]
async fn langgraph_recall_finds_what_the_question_did_not_and_shares_only_what_both_may_read() {
    let _guard = serial().await;
    let world = admitted_world()
        .await
        .expect("acceptance requires the database fixture");
    shared_and_private_knowledge(&world).await;
    let result = run_langgraph(&world, "gateway_recall.py", &[]).await;
    let prompt = |call: usize| result["prompts"][call].as_str().expect("prompt");
    assert!(!prompt(0).contains("BODY") && !prompt(0).contains("PRIVATE"));
    assert!(
        prompt(1).contains("No Knowledge was found"),
        "{}",
        prompt(1)
    );
    let recalled = prompt(2);
    assert!(
        recalled.contains("SHAREDBODY") && recalled.contains("ALICEPRIVATE"),
        "{recalled}"
    );
    let approver = prompt(3);
    assert!(approver.contains("SHAREDBODY"), "{approver}");
    assert!(!approver.contains("PRIVATE"), "{approver}");
}

async fn run_capture(world: &World) {
    let deps = capture_worker::Deps {
        pool: world.state.pool.clone(),
        pdp: Arc::clone(&world.state.pdp),
        extractor: Arc::new(AnyExtractor::Deterministic(DeterministicExtractor::new())),
    };
    let config = capture_worker::Config::default();
    let summary = capture_worker::sweep_tenant_once(&deps, &config, world.tenant_id)
        .await
        .expect("capture sweep");
    assert!(summary.completed > 0, "{summary:?}");
}

/// Accepts the candidate with exactly this text and returns its published `item@revision`.
async fn accept_candidate(world: &World, text: &str) -> String {
    let (app, token) = (&world.app, &world.alice_token);
    let path = "/v1/capture-candidates?limit=200";
    let (status, listed) = call(app, "GET", path, token, None, None).await;
    assert_eq!(status, StatusCode::OK, "{listed}");
    let candidate = listed["candidates"]
        .as_array()
        .expect("candidates")
        .iter()
        .find(|candidate| candidate["content"]["body_markdown"] == text)
        .expect("a candidate for what the person said");
    let id = candidate["id"].as_str().expect("candidate id");
    let path = format!("/v1/capture-candidates/{id}/accept");
    let (status, accepted) = call(app, "POST", &path, token, Some("accept"), Some(json!({}))).await;
    assert_eq!(status, StatusCode::CREATED, "{accepted}");
    let published = &accepted["candidate"];
    let item = published["resulting_knowledge_item_id"].as_str();
    let revision = published["resulting_revision_id"].as_str();
    format!("{}@{}", item.expect("item"), revision.expect("revision"))
}

#[tokio::test]
#[ignore = "needs a Python environment with LangGraph; run make langgraph-acceptance"]
async fn a_later_langgraph_thread_receives_what_an_earlier_one_taught() {
    let _guard = serial().await;
    let world = admitted_world()
        .await
        .expect("acceptance requires the database fixture");
    let decision = "We decided that the FX settlement cut-off is 16:00 London time.";
    run_langgraph(&world, "gateway_example.py", &[("MESSAGE", decision)]).await;
    run_capture(&world).await;
    let published = accept_candidate(&world, decision).await;

    let question = [("MESSAGE", "When is our FX settlement cut-off?")];
    let result = run_langgraph(&world, "gateway_example.py", &question).await;
    let prompt = result["prompt"].as_str().expect("prompt");
    assert!(prompt.contains(decision), "{prompt}");
    assert!(prompt.contains(&published), "{prompt}");
}

/// Times turns with and without the adapter against the router, and each gateway call the
/// adapter makes. CI runs a small sample and checks only its shape; a local run sets
/// SYNVEDA_LATENCY_TURNS and SYNVEDA_LATENCY_THREADS and reads the printed result with
/// `--nocapture`. Each question composes one context run, which the turn's second model call
/// replays.
#[tokio::test]
#[ignore = "needs a Python environment with LangGraph; run make langgraph-acceptance"]
async fn the_langgraph_adapter_is_timed_against_a_live_gateway() {
    let _guard = serial().await;
    let world = admitted_world()
        .await
        .expect("acceptance requires the database fixture");
    shared_and_private_knowledge(&world).await;
    let (turns, threads) = (
        setting("SYNVEDA_LATENCY_TURNS", 10),
        setting("SYNVEDA_LATENCY_THREADS", 3),
    );
    assert!(turns >= 2, "SYNVEDA_LATENCY_TURNS must be at least 2");
    let (turns_text, threads_text) = (turns.to_string(), threads.to_string());
    let env = [
        ("TURNS", turns_text.as_str()),
        ("THREADS", threads_text.as_str()),
    ];
    // The test tokens live for 300 seconds.
    let result =
        run_langgraph_within(&world, "gateway_latency.py", &env, Duration::from_secs(240)).await;

    assert_eq!(result["failed_gateway_calls"], 0);
    assert_eq!(result["context_runs"], turns + threads);
    assert_eq!(result["replays_reuse_their_run"], true);
    assert_eq!(result["turn"]["n"], turns - 1);
    assert_eq!(result["turn_gateway_wait"]["n"], turns - 1);
    assert_eq!(result["turn_without_adapter"]["n"], turns);
    assert_eq!(result["first_turn"]["n"], threads + 1);
    assert_eq!(result["context_run"]["n"], turns + threads);
    assert_eq!(result["context_run_replay"]["n"], turns + threads);
    println!("adapter latency: {result}");
}

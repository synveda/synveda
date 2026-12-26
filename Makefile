# Local validation aggregate. Hosted CI also runs database-backed evaluation,
# replay and Kind acceptance; `make ci` alone does not establish those results.

# The isolated TEI image is per architecture. Upstream ships a
# versioned amd64 release and an unversioned
# arm64 build, so the arm64 side is pinned by commit; both serve BGE-M3 and
# agree to float32 rounding. Override SYNVEDA_TEI_IMAGE to pin something
# else. This fixture is not a Synveda deployment topology.
TEI_IMAGE_amd64  = ghcr.io/huggingface/text-embeddings-inference:cpu-1.8.1
TEI_IMAGE_x86_64 = $(TEI_IMAGE_amd64)
TEI_IMAGE_arm64  = ghcr.io/huggingface/text-embeddings-inference:cpu-arm64-sha-4150561
TEI_IMAGE_aarch64 = $(TEI_IMAGE_arm64)
SYNVEDA_TEI_IMAGE ?= $(or $(TEI_IMAGE_$(shell uname -m)),$(TEI_IMAGE_amd64))
export SYNVEDA_TEI_IMAGE
RETRIEVAL_COMPOSE = docker compose -p synveda-retrieval-eval -f evals/compose.retrieval.yaml

.PHONY: fmt lint test build deny check-unused-deps check-deps check-adr-status check-adapters check-api-types check-backlog check-benchmarks check-chart-images check-compose-contract check-context-hard-cut check-context-security check-corpus-licences check-demos check-deploy check-docs check-npm-licences check-product-eval check-release-parity chart-lint compose-config compose-secrets compose-issuer compose-hosts-plan compose-hosts-status compose-hosts-install compose-hosts-remove compose-resolver-check compose-up compose-browser-acceptance compose-acceptance compose-backup compose-pitr-seal compose-pitr-backup compose-pitr-mark compose-pitr-restore compose-pitr-verify compose-pitr-expire compose-kek-rewrap compose-restore-smoke compose-restore-acceptance compose-upgrade-smoke compose-smoke compose-restart-gateway compose-down compose-reset ts-build ts-test ci db-test claude-acceptance claude-acceptance-live eval eval-check eval-product eval-judge eval-read eval-longmemeval eval-longmemeval-full eval-longmemeval-judged eval-extraction-live eval-retrieval eval-security eval-load eval-load-smoke

# The canonical topology renders the closed runtime/provider matrix and
# optional profiles without starting or pulling images.
compose-config: check-compose-contract

compose-secrets:
	deploy/compose/scripts/generate-secrets.sh

compose-issuer:
	deploy/compose/scripts/generate-issuer.sh

compose-hosts-plan:
	deploy/compose/scripts/compose.sh hosts-plan

compose-hosts-status:
	deploy/compose/scripts/compose.sh hosts-status

compose-hosts-install:
	deploy/compose/scripts/compose.sh hosts-install

compose-hosts-remove:
	deploy/compose/scripts/compose.sh hosts-remove

compose-resolver-check:
	deploy/compose/scripts/compose.sh resolver-check

compose-up:
	deploy/compose/scripts/compose.sh up

compose-browser-acceptance:
	SYNVEDA_COMPOSE_PROFILES=demo,browser-acceptance deploy/compose/scripts/compose.sh up --initial-assets absent

compose-acceptance:
	SYNVEDA_COMPOSE_PROFILES="$${SYNVEDA_COMPOSE_PROFILES:-demo,browser-acceptance}" demos/cpr-45-docker-reference.sh

compose-backup:
	demos/cpr-45-docker-reference.sh backup

compose-pitr-seal:
	deploy/compose/scripts/compose.sh pitr-seal

compose-pitr-backup:
	deploy/compose/scripts/compose.sh pitr-backup

compose-pitr-mark:
	deploy/compose/scripts/compose.sh pitr-mark

compose-pitr-restore:
	SYNVEDA_COMPOSE_PROFILES=demo,browser-acceptance deploy/compose/scripts/compose.sh pitr-restore

compose-pitr-verify:
	deploy/compose/scripts/compose.sh pitr-verify

compose-pitr-expire:
	deploy/compose/scripts/compose.sh pitr-expire

compose-kek-rewrap:
	deploy/compose/scripts/compose.sh kek-rewrap

compose-restore-smoke:
	SYNVEDA_COMPOSE_PROFILES=demo,browser-acceptance demos/cpr-45-docker-reference.sh restore-smoke

compose-restore-acceptance:
	SYNVEDA_COMPOSE_PROFILES=demo,browser-acceptance deploy/compose/scripts/compose.sh restore-acceptance

compose-upgrade-smoke:
	SYNVEDA_COMPOSE_RUNTIME=reference SYNVEDA_COMPOSE_PROFILES=demo,browser-acceptance demos/cpr-45-docker-reference.sh upgrade-smoke

compose-smoke:
	deploy/compose/scripts/compose.sh smoke

compose-restart-gateway:
	deploy/compose/scripts/compose.sh restart-gateway

compose-down:
	deploy/compose/scripts/compose.sh down

compose-reset:
	deploy/compose/scripts/compose.sh reset

# The eval harness (ADR-0028; ADR-0046; ADR-0047):
# the scenario suite, the labelled extraction corpus and the Q&A corpus
# against a live stack on one fresh exact-role database fixture, gated by
# evals/baseline.json. The target owns that database lifecycle and needs Docker
# plus node. Exit status is the gate's, and this is what `ci.yml`
# runs on every pull request.
eval:
	sh evals/run.sh

# The retrieval half (ADR-0047 decision 6): the same Q&A corpus with
# real embeddings, so the dense leg means something and the `semantic`
# questions are measured rather than skipped. Its own baseline, because a
# hash embedder's geometry carries none by construction and the two sets
# of numbers are not comparable. Unlike the live-*extraction* half this
# one **is** on the nightly: BGE-M3 is served locally from an image and a
# model id written in evals/compose.retrieval.yaml, so it changes when someone
# edits that fixture — which is someone changing the code, and
# the thing ADR-0028 decision 6 asked a nightly failure to mean.
#
# The gate measures ranking, so the task's query embedding gets a 2,000 ms
# deadline instead of the product's 100 ms default. On a shared CI runner the
# CPU service missed 100 ms on about one probe in five, and each miss ran
# keyword search only. A probe that still loses its embedding breaches
# `qa_embedder_degraded` under that name. TEI's log is saved once, before the
# container is removed: beside a CI report always, on stderr after a local
# failure. The trap is set before TEI starts, so a failed health check keeps
# its log too. On a signal the shell exits with that signal's status once the
# command in progress returns, and the exit trap does the cleanup. A trap that
# only cleaned up would let the shell carry on: a signal while TEI started
# would run the evaluation without it, and a signal during the evaluation
# would end in the evaluation's own status, which could be success.
eval-retrieval:
	@set -eu; \
	tei_log() { \
	  if [ -n "$${EVAL_REPORT:-}" ] && [ -d "$$(dirname "$$EVAL_REPORT")" ]; then \
	    $(RETRIEVAL_COMPOSE) --profile semantic logs --no-color tei \
	      >"$$(dirname "$$EVAL_REPORT")/tei.log" 2>&1 || true; \
	  elif [ "$$1" -ne 0 ]; then \
	    $(RETRIEVAL_COMPOSE) --profile semantic logs --no-color --tail 300 tei >&2 || true; \
	  fi; \
	}; \
	trap 'tei_log $$?; $(RETRIEVAL_COMPOSE) --profile semantic down --remove-orphans' EXIT; \
	trap 'exit 129' HUP; \
	trap 'exit 130' INT; \
	trap 'exit 143' TERM; \
	$(RETRIEVAL_COMPOSE) --profile semantic up --detach --wait tei; \
	SYNVEDA_EMBEDDER=tei \
	SYNVEDA_TEI_URL=$${SYNVEDA_TEI_URL:-http://127.0.0.1:8110} \
	SYNVEDA_CONTEXT_EMBED_TIMEOUT_MS=$${SYNVEDA_CONTEXT_EMBED_TIMEOUT_MS:-2000} \
	EVAL_DENSE_RETRIEVAL=1 \
	EVAL_BASELINE=evals/baseline-retrieval.json sh evals/run.sh

# The nightly (ADR-0048): the security corpus at the full variant
# budget, gated by evals/baseline-security.json. `make eval` already runs
# the same suite on every pull request at a deterministic 400-variant
# slice — a product that blocks a merge on a token count and not on a
# disclosure has recorded its priorities backwards — and this is the run
# the acceptance criterion's 10,000 belongs to.
#
# Its own baseline for a different reason than the retrieval split: there the
# two paths measure incomparable things, here they measure the same thing
# at different scale. The leak counts are identical in both files, because
# zero is zero; only the two coverage floors differ, and those exist
# because a one-sided gate whose denominator the run chooses passes by
# measuring less.
eval-security:
	EVAL_SECURITY_VARIANTS=10000 \
	EVAL_BASELINE=evals/baseline-security.json sh evals/run.sh

# The same corpus through a real model instead of the rule-based
# extractor (ADR-0046 decision 12), gated by its own baseline
# because the two sets of numbers are not comparable. Deliberately not on
# the nightly: it costs money per run, it needs a key CI does not hold,
# and a gate that pages on model drift is the one ADR-0028 decision 6
# already refused. Needs ANTHROPIC_API_KEY, or SYNVEDA_EXTRACTOR=vllm
# plus SYNVEDA_VLLM_BASE_URL for the air-gapped path.
eval-extraction-live:
	SYNVEDA_EXTRACTOR=$${SYNVEDA_EXTRACTOR:-claude} \
	EVAL_BASELINE=evals/baseline-live.json sh evals/run.sh

# Parses the suite, the corpus and the baseline with no stack at all —
# what `ci` can run, and what catches a scenario that would measure
# nothing or a fixture whose label can never match.
# The load and latency suite (evals/load/README.md). The smoke profile proves
# the harness, report schema and metric names in a few minutes; the 1x, 10x
# and 24-hour soak profiles are operator runs on reviewed hardware.
eval-load-smoke:
	sh evals/load.sh evals/load/profiles/smoke.json

eval-load:
	sh evals/load.sh evals/load/profiles/$(or $(LOAD_PROFILE),first-offer-1x).json

eval-check:
	cargo run -q -p synveda-eval -- check
	node scripts/product-evaluation.mjs --check
	node --test scripts/product-evaluation.test.mjs scripts/prepare-context-model-probe.test.mjs scripts/run-context-model-probe.test.mjs

# The deterministic product/trust suite. It executes exact
# database-backed acceptance cases on a fresh migrated scratch database,
# rejects skipped DB tests, and writes one machine-readable and one
# human-readable report under target/. The existing corpus targets below
# remain separate because semantic/model measurements are not comparable with
# the deterministic path.
eval-product:
	SYNVEDA_DB_TEST_TASK=product-evaluation \
		bash scripts/db-test.sh

check-product-eval:
	node scripts/product-evaluation.mjs --check
	node --test scripts/product-evaluation.test.mjs scripts/prepare-context-model-probe.test.mjs scripts/run-context-model-probe.test.mjs

# The judge measured before it measures (ADR-0061 decision 4):
# the configured judge over the labelled sets, with no gateway and no
# database. The default judge is the lexical rubric and reaches no
# network, so this is free and runnable anywhere; SYNVEDA_JUDGE=claude
# plus ANTHROPIC_API_KEY runs the model judge, which costs money per
# pair. Off `ci` for that reason and because it gates nothing — a judge
# measurement that failed a build would be decision 5's gate through a
# side door.
eval-judge:
	cargo run -q -p synveda-eval -- judge

# LongMemEval's deterministic retrieval tier (ADR-0061
# decision 5): did the block bind the evidence sessions the instance names
# in `answer_session_ids`? Record identity — the predicate the Q&A evaluation already
# grades and the one reproducible from bytes — so it gates, against
# `evals/baseline-longmemeval.json`, and it reaches no model and costs
# nothing per run.
#
# The declared slice, per decision 7: a suite that bounds its coverage
# says what it bounded, and every report states the corpus digest, the
# instance count, the slice rule and the abstention instances excluded.
# The actor pool is sized to the slice — one actor per instance is what
# keeps forty-session haystacks from landing inside each other.
#
# Needs the corpus fetched into evals/fixtures/longmemeval (NOTICE.md says
# why it is not committed). The model-judged tier — the published QA
# accuracy, gated by nothing — is the other half of decision 5 and lands
# with the reader and the judge already built.
eval-longmemeval:
	sh evals/run-longmemeval.sh

# All 500 instances. A target somebody schedules rather than one they wait
# on: seeding an instance is ~40 sessions through the whole pipeline, and
# ADR-0061's reversal trigger (f) is already written for the day this
# outgrows a single ordered pass.
eval-longmemeval-full:
	EVAL_LONGMEMEVAL_INSTANCES=500 sh evals/run-longmemeval.sh

# The model-judged tier (decision 5): the same run, plus a reader that
# answers each question out of the block and a judge that grades the
# answer against the corpus's reference. This is the published figure and
# the marketing artefact — and it gates nothing, deliberately. A gate that
# fails when a model changes rather than when the code changes is the
# alarm ADR-0028 decision 6 already refused; breaches print, the exit
# status stays success, and `eval-longmemeval` is where a regression stops
# a build.
#
# It costs money per instance and the reader is the expensive half: its
# prompt is a whole governed block. The judge's own agreement is measured
# inside the run rather than beside it (decision 4), so a score cannot be
# published without the number that bounds what it can claim. Needs
# ANTHROPIC_API_KEY; SYNVEDA_READER/SYNVEDA_JUDGE=extractive/lexical runs
# the whole shape for free, which is what a dry run wants and not what a
# published figure is.
eval-longmemeval-judged:
	SYNVEDA_READER=$${SYNVEDA_READER:-claude} \
	SYNVEDA_JUDGE=$${SYNVEDA_JUDGE:-claude} \
	EVAL_LONGMEMEVAL_JUDGED=1 sh evals/run-longmemeval.sh

# The reader measured against its probes, graded by the configured judge
# (ADR-0061 decision 6). The blocks come from a file rather than
# from a live ContextRun, so this measures the reader and the judge and NOT
# Synveda — the axes are named probe_* rather than qa_* to keep that
# impossible to mistake. SYNVEDA_READER=claude plus ANTHROPIC_API_KEY
# runs the model reader; the default selects a line and costs nothing.
eval-read:
	cargo run -q -p synveda-eval -- read

# The full suite against a scratch database of its own, dropped afterwards
# (kept on failure, and by KEEP_TEST_DB=1). It used to run against the
# long-lived dev database and leave every tenant it admitted behind — see
# scripts/db-test.sh for what that cost.
db-test:
	pnpm --filter @synveda/claude-code-adapter build
	bash scripts/db-test.sh

# Base clients share one ordinary authenticated application workflow.
# Install sdks/python/requirements-dev.lock first; no dependency downloads here.
SYNVEDA_PYTHON ?= python3
.PHONY: sdk-check sdk-package-check interop-acceptance
sdk-check:
	SYNVEDA_PYTHON="$(SYNVEDA_PYTHON)" SYNVEDA_DATAMODEL_CODEGEN="$(SYNVEDA_DATAMODEL_CODEGEN)" node scripts/generate-sdk-contract.mjs --check
	pnpm --filter @synveda/sdk test
	PYTHONPATH=sdks/python $(SYNVEDA_PYTHON) -m unittest discover -s sdks/python/tests -v

.PHONY: langgraph-check langgraph-acceptance
langgraph-check:
	PYTHONPATH=sdks/python:adapters/langgraph $(SYNVEDA_PYTHON) -m unittest discover -s adapters/langgraph/tests

langgraph-acceptance:
	SYNVEDA_PYTHON="$(SYNVEDA_PYTHON)" bash scripts/db-test.sh \
		-p synveda-gateway --test session_handover -- --include-ignored

# Prepared wheelhouse and locked development dependencies are prerequisites;
# both consumers install offline and reuse the existing SDK test suites.
sdk-package-check:
	node scripts/check-sdk-package.mjs
	$(SYNVEDA_PYTHON) scripts/check-sdk-package.py

# CI adds session_handover, so one database fixture serves both.
INTEROP_TESTS ?= --test skills
interop-acceptance:
	cargo build -q -p synveda-cli
	pnpm --filter @synveda/claude-code-adapter build
	pnpm --filter @synveda/sdk build
	node --test --test-timeout=30000 scripts/interop-mcp.test.mjs
	SYNVEDA_PYTHON="$(SYNVEDA_PYTHON)" bash scripts/db-test.sh \
		-p synveda-gateway $(INTEROP_TESTS) -- --include-ignored --test-threads=1

# The deterministic tier: authentic Claude Code frames through the built
# hook and the plugin's MCP entry over the built CLI, the real
# gateway/PDP/schema, persisted events, timeline and audit chain.
# A fresh scratch database is created and dropped by db-test.sh.
CLAUDE_ACCEPTANCE_TESTS := a_claude_code_session_is_a_governed_run_from_start_to_end \
	a_claude_code_session_recalls_expands_and_restores_through_its_installed_entries
claude-acceptance:
	pnpm --filter @synveda/claude-code-adapter build
	cargo build -q -p synveda-cli --bin synveda
	listed=$$(cargo test -q -p synveda-gateway --test claude_lifecycle -- --list) && \
		for test in $(CLAUDE_ACCEPTANCE_TESTS); do \
			printf '%s\n' "$$listed" | grep -Fqx "$$test: test" || \
				{ echo "claude-acceptance: $$test is not in claude_lifecycle" >&2; exit 1; }; \
		done
	bash scripts/db-test.sh \
		-p synveda-gateway --test claude_lifecycle \
		-- $(CLAUDE_ACCEPTANCE_TESTS) --exact --nocapture --test-threads=1

# Tier 3 is never substituted by replay. The wrapper exits 77, with the exact
# missing prerequisite, when Claude Code or authentication is unavailable.
claude-acceptance-live:
	bash scripts/claude-acceptance-live.sh

fmt:
	cargo fmt --all --check

# Quick feedback using existing gates, with Git, Make and Node only.
# Focused code tests and the service-backed acceptance suites remain separate.
.PHONY: check-fast
check-fast: check-docs check-backlog check-adr-status check-api-types check-adapters check-context-security check-context-hard-cut check-product-eval check-corpus-licences check-benchmarks

.PHONY: check-rustdoc
check-rustdoc:
	RUSTDOCFLAGS="-D warnings" SQLX_OFFLINE=true cargo doc --workspace --no-deps --locked

.PHONY: check-ci
check-ci:
	node --test scripts/ci.test.mjs scripts/db-test-summary.test.mjs scripts/release-pipeline.test.mjs scripts/verify-starter-image-reuse.test.mjs scripts/rust-image-sbom.test.mjs scripts/rust-archive-sbom.test.mjs scripts/check-console-package.test.mjs scripts/node-runtime-inventory.test.mjs scripts/product-package-inventory.test.mjs
	node scripts/check-workflows.mjs

lint:
	cargo clippy --workspace --all-targets -- -D warnings

test:
	cargo test --workspace

build:
	cargo build --workspace

deny:
	cargo deny check

check-unused-deps:
	cargo machete

check-deps:
	node scripts/check-crate-deps.mjs
	node --test scripts/check-product-sql.test.mjs
	node scripts/check-product-sql.mjs

# The frontend's types are generated from the OpenAPI document, and the
# document is generated from the gateway's own handlers (ADR-0071
# decision 7). The Rust half of that chain is checked by
# `crates/synveda-gateway/tests/openapi.rs`, which `test` already runs; this is
# the TypeScript half. Needs nothing but node, so it runs early.
#
# To refresh both after changing a DTO or a handler annotation:
#   SYNVEDA_WRITE_OPENAPI=1 cargo test -p synveda-gateway --test openapi
#   node scripts/generate-api-types.mjs
check-api-types:
	node scripts/generate-api-types.mjs --check

# STATUS.md is the concise feature inventory. This enforces unique IDs/counts
# and requires an implementation-ready brief for open work only; delivered
# history stays in git rather than duplicate Markdown diaries.
check-backlog:
	node --test scripts/check-backlog.test.mjs scripts/check-feature-ids.test.mjs
	node scripts/check-backlog.mjs
	node scripts/check-feature-ids.mjs

# Demos are executable documentation. The demo checker derives the accepted command
# vocabulary from Clap's recursive help and the route vocabulary from the
# generated OpenAPI document, then checks every shell script without executing
# it. The fixture test deliberately adds one dead command and one dead path.
check-demos:
	node --test scripts/check-demos.test.mjs scripts/run-git-export-canary.test.mjs
	node scripts/check-demos.mjs

# A config recipe, captured protocol and a fully verified client are
# deliberately different support levels. This also checks the fixture hashes
# and the generated public support/onboarding surfaces plus README summary.
check-adapters:
	node --test scripts/check-adapter-conformance.test.mjs scripts/check-codex-fixtures.test.mjs
	node scripts/check-adapter-conformance.mjs

# The Rust/TypeScript suites execute each adversarial case; this
# inventory prevents a refactor from deleting a whole security boundary while
# leaving unrelated tests green, and enforces the non-execution/client/logging
# seams that are visible directly in source.
check-context-security:
	node --test scripts/check-context-security.test.mjs
	node scripts/check-context-security.mjs

# Active runtime code/config carries no retired route, aggregate,
# table, sidecar, hidden alias or old telemetry name; storage is exactly one
# epoch-3 baseline with the pgvector-only extension shape.
check-context-hard-cut:
	node --test scripts/check-context-hard-cut.test.mjs
	node scripts/check-context-hard-cut.mjs

# check-backlog does not read ADR headers. This closes the useful half of that
# gap: a delivered feature must not retain a Proposed ADR. Accepted decisions
# may precede delivery because ADRs are written first.
check-adr-status:
	node scripts/check-adr-status.mjs

# Current documentation, including open briefs, must resolve repository-local
# links and code-path references. Historical ADR/spike prose stays link-checked
# without becoming a claim about the current product.
check-docs:
	node --test scripts/check-docs.test.mjs
	node scripts/check-docs.mjs

# The repository licence rule on the npm side (ADR-0056 decision 8).
# Needs the workspace installed, so it runs after ts-build in `ci`.
check-npm-licences:
	node scripts/check-npm-licences.mjs

# The same rule on the corpus side (ADR-0061 compliance notes).
# `cargo deny` governs crates and check-npm-licences governs packages; a
# corpus is data, which is how a CC BY-NC one reached a feature
# specification, the phase demo goal and AGENTS.md before anyone read its
# LICENSE.txt. Needs nothing but node, so it runs early in `ci` — and it
# also fires on a developer's machine that fetched a corpus, which is
# where the licence file actually lands.
check-corpus-licences:
	node scripts/check-corpus-licences.mjs

# docs/BENCHMARKS.md's table is generated from evals/scores/*.json (ADR-0061
# decision 11); this asserts the two still agree. "Tracked per
# release is a file that accumulates rows, not a number somebody edits" —
# and this is what makes the second half of that sentence enforceable. To
# publish a row: `node scripts/publish-benchmark.mjs <report.json>`.
check-benchmarks:
	node scripts/publish-benchmark.mjs

# The same rule again, one artefact class further out (ADR-0062
# decision 11). cargo-deny governs crates, check-npm-licences packages and
# check-corpus-licences corpora; a Helm chart references container images,
# which none of those look at. Tags are matched too, so bumping an image is
# a diff somebody reads — which is the point, because an inference server's
# licence is exactly the kind that changes between releases.
check-chart-images:
	node --test scripts/check-chart-images.test.mjs
	node scripts/check-chart-images.mjs

# Validates release versions, the digest-bound reference
# package/installer, the exact release image plan and the Helm package. It uses
# no Docker daemon, registry, cluster or network and makes no pullability claim.
check-release-parity:
	node --test scripts/check-release-parity.test.mjs scripts/install.test.mjs scripts/client-package.test.mjs scripts/build-kind-image.test.mjs scripts/helm-failover.test.mjs scripts/verify-release-images.test.mjs scripts/release-registries.test.mjs scripts/consumer-compose.test.mjs scripts/consumer-recovery.test.mjs
	node scripts/check-release-parity.mjs

# All three adapters must be built from the frozen lockfile.
# Replay the captured lifecycle through the actual, extracted release archive.
.PHONY: plugin-package-check
plugin-package-check:
	node scripts/check-plugin-package.mjs

# The Helm chart renders in both shapes CI covers: the
# minimum a real install must state, and every optional path at once.
# Needs helm. The chart's defaults deliberately do not render — five values
# have no default because each is a decision somebody has to make on
# purpose — so the lint values are also the list of those decisions.
.PHONY: chart-package
chart-package:
	sh scripts/package-chart.sh

chart-lint:
	helm lint deploy/helm/synveda --strict -f deploy/helm/synveda/ci/lint-values.yaml
	helm lint deploy/helm/synveda --strict -f deploy/helm/synveda/ci/full-values.yaml
	node scripts/check-helm-contract.mjs
	node --test scripts/kubernetes-onboarding.test.mjs
	node scripts/check-starter-contract.mjs
	node scripts/check-ops5-backup-chart.mjs
	node scripts/check-portability-contract.mjs

# Requires kubeconform 0.7.0 and network access to the pinned official schemas.
.PHONY: chart-schema
chart-schema:
	node scripts/check-portability-schema.mjs

# Canonical Compose, Helm, generated API and the packaged
# reference are one runtime. Unsafe legacy uninstall automation stays refused
# until it can persist and prove the exact installed deployment receipt.
check-deploy: check-release-parity check-chart-images check-compose-contract
	node --test scripts/check-deploy-convergence.test.mjs
	node --test scripts/uninstall.test.mjs
	node scripts/check-deploy-convergence.mjs

check-compose-contract:
	node --test scripts/evaluation.test.mjs
	node --test scripts/evaluation-upgrade.test.mjs
	node --test scripts/check-pgbackrest-config.test.mjs scripts/pitr-recovery.test.mjs
	node --test scripts/generate-compose-issuer.test.mjs
	node --test scripts/check-tls-inputs.test.mjs
	node --test scripts/manage-hosts-file.test.mjs
	node --test scripts/check-compose-contract.test.mjs
	node --test scripts/compose-entrypoints.test.mjs scripts/check-host-resolution.test.mjs scripts/check-network-preflight.test.mjs scripts/check-compose-assets.test.mjs scripts/check-build-proxy-contract.test.mjs scripts/check-local-builder.test.mjs scripts/compose-browser-login.test.mjs scripts/compose-product-demo.test.mjs scripts/run-with-deadline.test.mjs scripts/check-runtime-smoke.test.mjs scripts/reset-runtime-state.test.mjs scripts/compose-lifecycle.test.mjs scripts/compose-recovery.test.mjs
	node scripts/check-compose-contract.mjs

ts-build:
	pnpm install --frozen-lockfile
	pnpm -r build

# The adapter suites; packages without a test script are skipped.
ts-test:
	pnpm -r test

ci: fmt lint test build check-rustdoc deny check-unused-deps check-ci check-deps check-api-types check-backlog check-demos check-adapters check-context-security check-context-hard-cut check-adr-status check-docs check-corpus-licences check-chart-images check-benchmarks chart-lint check-deploy eval-check sdk-check ts-build plugin-package-check check-npm-licences ts-test

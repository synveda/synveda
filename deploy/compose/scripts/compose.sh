#!/bin/sh
# Canonical Compose selector and single-host lifecycle.
set -eu

# Shell ranges follow the process locale. Pin validation to bytewise ASCII so
# non-ASCII characters cannot collate into the closed DNS/image/name grammars.
LC_ALL=C
export LC_ALL

usage() {
    echo "usage: deploy/compose/scripts/compose.sh {config [--output PATH]|hosts-plan|hosts-status|hosts-install|hosts-remove|resolver-check|up [--initial-assets absent]|acceptance|backup|pitr-seal|pitr-backup|pitr-mark|pitr-restore|pitr-verify|pitr-expire|kek-rewrap|tenant COMMAND...|restore-smoke|restore-acceptance|upgrade-smoke|smoke|restart-gateway|down|reset}" >&2
    exit 64
}

action=${1:-}
case "$action" in
    config|hosts-plan|hosts-status|hosts-install|hosts-remove|resolver-check|up|acceptance|backup|pitr-seal|pitr-backup|pitr-mark|pitr-restore|pitr-verify|pitr-expire|kek-rewrap|tenant|restore-smoke|restore-acceptance|upgrade-smoke|smoke|restart-gateway|down|reset) ;;
    *) usage ;;
esac
shift
output=
initial_asset_state=existing
if [ "$action" = acceptance ] || [ "$action" = restore-smoke ] || \
    [ "$action" = pitr-restore ]; then
    initial_asset_state=absent
fi
if [ "$action" = config ]; then
    case "${1:-}" in
        "") ;;
        --output)
            [ "$#" -eq 2 ] && [ -n "${2:-}" ] || usage
            output=$2
            shift 2
            ;;
        *) usage ;;
    esac
fi
if [ "$action" = up ]; then
    case "${1:-}" in
        "") ;;
        --initial-assets)
            [ "$#" -eq 2 ] && [ "${2:-}" = absent ] || usage
            initial_asset_state=absent
            shift 2
            ;;
        *) usage ;;
    esac
fi
# ADR-0157: one operator tenant lifecycle command, forwarded to its one-shot
# as validated glob-free words. Archive commands use the administrator one-shot.
tenant_arguments=
tenant_service=tenant-lifecycle
tenant_writers_stop=false
if [ "$action" = tenant ]; then
    [ "$#" -ge 1 ] && [ "$#" -le 24 ] || usage
    case "$1" in
        suspend|resume|inventory|erase) ;;
        archive)
            case "${2:-}" in
                verify|export) tenant_service=tenant-archive ;;
                import)
                    tenant_service=tenant-archive
                    tenant_writers_stop=true
                    ;;
                *) usage ;;
            esac
            ;;
        *) usage ;;
    esac
    for tenant_argument in "$@"; do
        case "$tenant_argument" in
            ''|*[!A-Za-z0-9._:/=-]*)
                echo "compose: tenant arguments may contain only letters, digits and . _ : / = -" >&2
                exit 64
                ;;
        esac
        tenant_arguments="$tenant_arguments $tenant_argument"
    done
    set --
fi
[ "$#" -eq 0 ] || usage

script_dir=$(CDPATH= cd "$(dirname "$0")" && pwd)
compose_dir=$(dirname "$script_dir")
repo_root=$(CDPATH= cd "$compose_dir/../.." && pwd -P)
docker_bin=${SYNVEDA_DOCKER_BIN:-docker}
node_runner=$script_dir/run-node-closed
hosts_manager=$script_dir/manage-hosts-file.mjs

runtime=${SYNVEDA_COMPOSE_RUNTIME:-development}
postgres_mode=${SYNVEDA_POSTGRES_MODE:-bundled}
pitr_enabled=${SYNVEDA_PITR_ENABLED:-false}
oidc_mode=${SYNVEDA_OIDC_MODE:-bundled}
otlp_mode=${SYNVEDA_OTLP_MODE:-discard}
profiles=${SYNVEDA_COMPOSE_PROFILES:-}
demo_profile=false
browser_acceptance_profile=false
observability_profile=false
apalis_profile=false
lifecycle_default_timeout=900
if [ "$action" = acceptance ] || [ "$action" = backup ] || \
    [ "$action" = pitr-seal ] || [ "$action" = pitr-backup ] || [ "$action" = pitr-restore ] || \
    [ "$action" = pitr-verify ] || [ "$action" = pitr-expire ] || [ "$action" = restore-smoke ] || \
    [ "$action" = upgrade-smoke ]; then
    lifecycle_default_timeout=3600
fi
lifecycle_timeout=${SYNVEDA_COMPOSE_LIFECYCLE_TIMEOUT_SECONDS:-$lifecycle_default_timeout}
# Restart waits use each service's declared stop grace plus fixed client and
# postflight margins rather than handing Docker the whole lifecycle budget.
restart_postflight_reserve_seconds=40
restart_orchestration_margin_seconds=5
restart_public_readiness_seconds=180
runtime_smoke_readiness_wait_ms=0

case "$lifecycle_timeout" in
    ''|0|0*|*[!0-9]*)
        echo "compose: SYNVEDA_COMPOSE_LIFECYCLE_TIMEOUT_SECONDS must be 240 through 3600" >&2
        exit 64
        ;;
esac
[ "$lifecycle_timeout" -ge 240 ] && [ "$lifecycle_timeout" -le 3600 ] || {
    echo "compose: SYNVEDA_COMPOSE_LIFECYCLE_TIMEOUT_SECONDS must be 240 through 3600" >&2
    exit 64
}

# These inputs are consumed by Node or OpenSSL before JavaScript can inspect
# them. Reference evidence refuses their ambient presence before the first
# helper process; recovery and explicit-HTTP development scrub them instead.
ambient_node_trust=false
if [ "${NODE_OPTIONS+x}" = x ] || [ "${NODE_EXTRA_CA_CERTS+x}" = x ] || \
    [ "${NODE_TLS_REJECT_UNAUTHORIZED+x}" = x ] || \
    [ "${NODE_USE_SYSTEM_CA+x}" = x ] || \
    [ "${NODE_USE_ENV_PROXY+x}" = x ] || [ "${SSL_CERT_FILE+x}" = x ] || \
    [ "${SSL_CERT_DIR+x}" = x ] || [ "${OPENSSL_CONF+x}" = x ] || \
    [ "${OPENSSL_CONF_INCLUDE+x}" = x ] || [ "${OPENSSL_MODULES+x}" = x ] || \
    [ "${OPENSSL_ENGINES+x}" = x ]; then
    ambient_node_trust=true
fi
case "$runtime:$action:$ambient_node_trust" in
    reference:config:true|reference:up:true|reference:acceptance:true|reference:smoke:true|\
    reference:backup:true|reference:pitr-seal:true|reference:pitr-backup:true|reference:pitr-mark:true|reference:pitr-restore:true|\
    reference:pitr-verify:true|reference:pitr-expire:true|\
    reference:kek-rewrap:true|reference:tenant:true|\
    reference:restore-smoke:true|reference:upgrade-smoke:true|\
    reference:restart-gateway:true)
        echo "compose: ambient host trust configuration is not accepted for reference evidence" >&2
        exit 78
        ;;
esac
unset NODE_OPTIONS NODE_EXTRA_CA_CERTS NODE_TLS_REJECT_UNAUTHORIZED \
    NODE_USE_SYSTEM_CA NODE_USE_ENV_PROXY SSL_CERT_FILE SSL_CERT_DIR \
    OPENSSL_CONF OPENSSL_CONF_INCLUDE OPENSSL_MODULES OPENSSL_ENGINES

# A development build is allowed to disclose the repository context only to
# the Docker daemon whose local Unix socket is proved below. Refuse every
# ambient BuildKit/Buildx/Bake selector before the first helper process. Other
# actions do not build and scrub the same controls so recovery never depends on
# a caller's build environment. DOCKER_CONFIG is deliberately retained for
# registry authentication; its builder state is isolated later with a private
# BUILDX_CONFIG directory.
ambient_build_control=false
if [ "${COMPOSE_BAKE+x}" = x ] || \
    [ "${COMPOSE_DOCKER_CLI_BUILD+x}" = x ] || \
    [ "${DOCKER_CLI_HINTS+x}" = x ] || [ "${DOCKER_CLI_HOOKS+x}" = x ] || \
    [ "${DOCKER_BUILDKIT+x}" = x ] || \
    [ "${DOCKER_DEFAULT_PLATFORM+x}" = x ] || \
    [ "${SOURCE_DATE_EPOCH+x}" = x ] || \
    [ "${BUILDKIT_COLORS+x}" = x ] || [ "${BUILDKIT_HOST+x}" = x ] || \
    [ "${BUILDKIT_PROGRESS+x}" = x ] || \
    [ "${BUILDKIT_NO_CLIENT_TOKEN+x}" = x ] || \
    [ "${BUILDKIT_TTY_LOG_LINES+x}" = x ] || \
    [ "${EXPERIMENTAL_BUILDKIT_SOURCE_POLICY+x}" = x ] || \
    [ "${BUILDX_BAKE_FILE+x}" = x ] || \
    [ "${BUILDX_BAKE_FILE_SEPARATOR+x}" = x ] || \
    [ "${BUILDX_BAKE_PATH_SEPARATOR+x}" = x ] || \
    [ "${BUILDX_BAKE_FILE_RELATIVE_PATHS+x}" = x ] || \
    [ "${BUILDX_BAKE_DISABLE_VARS_ENV_LOOKUP+x}" = x ] || \
    [ "${BUILDX_BAKE_GIT_AUTH_HEADER+x}" = x ] || \
    [ "${BUILDX_BAKE_GIT_AUTH_TOKEN+x}" = x ] || \
    [ "${BUILDX_BAKE_GIT_SSH+x}" = x ] || \
    [ "${BUILDX_BAKE_ENTITLEMENTS_FS+x}" = x ] || \
    [ "${BAKE_ALLOW_REMOTE_FS_ACCESS+x}" = x ] || \
    [ "${BAKE_CMD_CONTEXT+x}" = x ] || \
    [ "${BAKE_LOCAL_PLATFORM+x}" = x ] || \
    [ "${BUILDX_BUILDER+x}" = x ] || [ "${BUILDX_CONFIG+x}" = x ] || \
    [ "${BUILDX_CPU_PROFILE+x}" = x ] || \
    [ "${BUILDX_EXPERIMENTAL+x}" = x ] || \
    [ "${BUILDX_GIT_CHECK_DIRTY+x}" = x ] || \
    [ "${BUILDX_GIT_INFO+x}" = x ] || [ "${BUILDX_GIT_LABELS+x}" = x ] || \
    [ "${BUILDX_MEM_PROFILE+x}" = x ] || \
    [ "${BUILDX_METADATA_PROVENANCE+x}" = x ] || \
    [ "${BUILDX_METADATA_WARNINGS+x}" = x ] || \
    [ "${BUILDX_NO_DEFAULT_ATTESTATIONS+x}" = x ] || \
    [ "${BUILDX_NO_DEFAULT_OCI_ARTIFACT+x}" = x ] || \
    [ "${BUILDX_NO_DEFAULT_LOAD+x}" = x ] || \
    [ "${BUILDX_DEFAULT_POLICY+x}" = x ]; then
    ambient_build_control=true
fi
if [ "$runtime" = development ] && \
    { [ "$action" = up ] || [ "$action" = acceptance ] || \
        [ "$action" = restore-smoke ] || [ "$action" = pitr-restore ]; } && \
    [ "$ambient_build_control" = true ]; then
    echo "compose: ambient host build configuration is not accepted for development builds" >&2
    exit 78
fi
unset COMPOSE_BAKE COMPOSE_DOCKER_CLI_BUILD DOCKER_CLI_HINTS DOCKER_CLI_HOOKS \
    DOCKER_BUILDKIT \
    DOCKER_DEFAULT_PLATFORM SOURCE_DATE_EPOCH BUILDKIT_COLORS BUILDKIT_HOST \
    BUILDKIT_PROGRESS BUILDKIT_NO_CLIENT_TOKEN BUILDKIT_TTY_LOG_LINES \
    EXPERIMENTAL_BUILDKIT_SOURCE_POLICY BUILDX_BAKE_FILE \
    BUILDX_BAKE_FILE_SEPARATOR BUILDX_BAKE_PATH_SEPARATOR \
    BUILDX_BAKE_FILE_RELATIVE_PATHS BUILDX_BAKE_DISABLE_VARS_ENV_LOOKUP \
    BUILDX_BAKE_GIT_AUTH_HEADER BUILDX_BAKE_GIT_AUTH_TOKEN \
    BUILDX_BAKE_GIT_SSH BUILDX_BAKE_ENTITLEMENTS_FS \
    BAKE_ALLOW_REMOTE_FS_ACCESS BAKE_CMD_CONTEXT BAKE_LOCAL_PLATFORM \
    BUILDX_BUILDER BUILDX_CONFIG BUILDX_CPU_PROFILE \
    BUILDX_EXPERIMENTAL BUILDX_GIT_CHECK_DIRTY BUILDX_GIT_INFO \
    BUILDX_GIT_LABELS BUILDX_MEM_PROFILE BUILDX_METADATA_PROVENANCE \
    BUILDX_METADATA_WARNINGS BUILDX_NO_DEFAULT_ATTESTATIONS \
    BUILDX_NO_DEFAULT_OCI_ARTIFACT BUILDX_NO_DEFAULT_LOAD \
    BUILDX_DEFAULT_POLICY
COMPOSE_BAKE=false
DOCKER_CLI_HOOKS=false
DOCKER_BUILDKIT=1
BUILDX_BUILDER=default
BUILDKIT_PROGRESS=plain
BUILDKIT_NO_CLIENT_TOKEN=false
BUILDX_BAKE_DISABLE_VARS_ENV_LOOKUP=1
BUILDX_GIT_CHECK_DIRTY=false
BUILDX_GIT_INFO=false
BUILDX_GIT_LABELS=false
BUILDX_NO_DEFAULT_ATTESTATIONS=true
export COMPOSE_BAKE DOCKER_CLI_HOOKS DOCKER_BUILDKIT BUILDX_BUILDER \
    BUILDKIT_PROGRESS BUILDKIT_NO_CLIENT_TOKEN BUILDX_GIT_CHECK_DIRTY \
    BUILDX_BAKE_DISABLE_VARS_ENV_LOOKUP BUILDX_GIT_INFO BUILDX_GIT_LABELS \
    BUILDX_NO_DEFAULT_ATTESTATIONS

# Every lifecycle temporary is rooted in one physical directory. A development
# build refuses a root inside the repository before any helper or lock because
# asset captures and Buildx state would otherwise enter the source context.
lifecycle_temp_root=${TMPDIR:-/tmp}
lifecycle_temp_root=$(CDPATH= cd "$lifecycle_temp_root" 2>/dev/null && pwd -P) || {
    echo "compose: lifecycle temporary root was unavailable" >&2
    exit 70
}
if [ "$runtime" = development ] && \
    { [ "$action" = up ] || [ "$action" = acceptance ] || \
        [ "$action" = restore-smoke ] || [ "$action" = pitr-restore ]; }; then
    case "$lifecycle_temp_root" in
        "$repo_root"|"$repo_root"/*)
            echo "compose: lifecycle temporary root is not accepted inside the build context" >&2
            exit 78
            ;;
    esac

    # Preserve registry authentication byte-for-byte, but validate only the
    # effective config directory's location. Its contents are never opened or
    # copied. An explicit path must already be an accessible directory.
    build_docker_config_root=
    if [ "${DOCKER_CONFIG+x}" = x ]; then
        [ -n "$DOCKER_CONFIG" ] && [ -d "$DOCKER_CONFIG" ] || {
            echo "compose: Docker registry configuration path was refused" >&2
            exit 78
        }
        build_docker_config_root=$(CDPATH= cd "$DOCKER_CONFIG" 2>/dev/null && pwd -P) || {
            echo "compose: Docker registry configuration path was refused" >&2
            exit 78
        }
    else
        [ -n "${HOME:-}" ] && [ -d "$HOME" ] || {
            echo "compose: Docker registry configuration path was refused" >&2
            exit 78
        }
        build_docker_home=$(CDPATH= cd "$HOME" 2>/dev/null && pwd -P) || {
            echo "compose: Docker registry configuration path was refused" >&2
            exit 78
        }
        case "$build_docker_home" in
            "$repo_root"|"$repo_root"/*)
                echo "compose: Docker registry configuration is not accepted inside the build context" >&2
                exit 78
                ;;
        esac
        build_docker_config_path=$build_docker_home/.docker
        if [ -e "$build_docker_config_path" ] || [ -L "$build_docker_config_path" ]; then
            [ -d "$build_docker_config_path" ] || {
                echo "compose: Docker registry configuration path was refused" >&2
                exit 78
            }
            build_docker_config_root=$(CDPATH= cd "$build_docker_config_path" 2>/dev/null && pwd -P) || {
                echo "compose: Docker registry configuration path was refused" >&2
                exit 78
            }
        else
            build_docker_config_root=$build_docker_config_path
        fi
    fi
    case "$build_docker_config_root" in
        "$repo_root"|"$repo_root"/*)
            echo "compose: Docker registry configuration is not accepted inside the build context" >&2
            exit 78
            ;;
    esac
    build_docker_config_file=$build_docker_config_root/config.json
    if [ -L "$build_docker_config_file" ] || {
        [ -e "$build_docker_config_file" ] && [ ! -f "$build_docker_config_file" ]
    }; then
        echo "compose: Docker registry configuration file was refused" >&2
        exit 78
    fi
fi

lifecycle_started_at=$("$node_runner" "$script_dir/monotonic-seconds.mjs") || {
    echo "compose: lifecycle clock was unavailable" >&2
    exit 69
}
case "$lifecycle_started_at" in
    ''|*[!0-9]*)
        echo "compose: lifecycle clock was invalid" >&2
        exit 69
        ;;
esac
lifecycle_deadline=$((lifecycle_started_at + lifecycle_timeout))
lifecycle_last_remaining=$lifecycle_timeout
lifecycle_child_uncertain=false
bounded_runner_pending=false
bounded_runner_waiting=false
set_remaining_lifecycle_seconds() {
    lifecycle_now=$("$node_runner" "$script_dir/monotonic-seconds.mjs") || {
        echo "compose: lifecycle clock was unavailable" >&2
        return 69
    }
    case "$lifecycle_now" in
        ''|*[!0-9]*)
            echo "compose: lifecycle clock was invalid" >&2
            return 69
            ;;
    esac
    lifecycle_remaining=$((lifecycle_deadline - lifecycle_now))
    # CLOCK_MONOTONIC must not step backwards, but a non-increasing clamp also
    # prevents any platform/runtime anomaly from replenishing the budget.
    if [ "$lifecycle_remaining" -gt "$lifecycle_last_remaining" ]; then
        lifecycle_remaining=$lifecycle_last_remaining
    fi
    if [ "$lifecycle_remaining" -le 0 ]; then
        echo "compose: whole-operation lifecycle deadline expired" >&2
        return 124
    fi
    lifecycle_last_remaining=$lifecycle_remaining
}
run_bounded() {
    requested_seconds=$1
    shift
    docker_failure_status=
    set_remaining_lifecycle_seconds || return $?
    bounded_seconds=$lifecycle_remaining
    if [ "$requested_seconds" -lt "$bounded_seconds" ]; then
        bounded_seconds=$requested_seconds
    fi
    bounded_status_file=$(mktemp "$lifecycle_temp_root/synveda-compose-runner.XXXXXX") || {
        echo "compose: bounded runner status staging failed" >&2
        return 70
    }
    if ! chmod 600 "$bounded_status_file"; then
        rm -f -- "$bounded_status_file" 2>/dev/null || true
        bounded_status_file=
        return 70
    fi
    bounded_runner_pending=true
    "$node_runner" "$script_dir/run-with-deadline.mjs" --seconds "$bounded_seconds" \
        --status-file "$bounded_status_file" -- "$@" &
    bounded_runner_pid=$!
    bounded_status=0
    bounded_runner_waiting=true
    bounded_runner_pending=false
    wait "$bounded_runner_pid" || bounded_status=$?
    bounded_settlement_status=0
    settle_bounded_runner "$bounded_status" || bounded_settlement_status=$?
    if [ "$bounded_status" -ge 128 ]; then
        # An uncatchable signal delivered directly to the command can bypass
        # its authority-state cleanup even when the runner proves the process
        # group is gone. Parent-forwarded signals settle in compose_signal.
        lifecycle_child_uncertain=true
    fi
    if [ "$bounded_status" -eq 0 ] && [ "$bounded_settlement_status" -ne 0 ]; then
        bounded_status=$bounded_settlement_status
    fi
    # A Docker command that failed on its own left state that teardown can
    # observe; a deadline may not. Signals and unreaped children already set
    # lifecycle_child_uncertain, which compose_cleanup checks first.
    if [ "$1" = "$docker_bin" ] && [ "$bounded_status" -ne 0 ] && \
        [ "$bounded_status" -lt 124 ] && [ "$bounded_settlement_status" -eq 0 ]; then
        docker_failure_status=$bounded_status
    fi
    bounded_runner_waiting=false
    bounded_runner_pid=
    return "$bounded_status"
}
bounded_runner_pid=
bounded_status_file=
bounded_capture_file=
docker_failure_status=
bounded_output=
settle_bounded_runner() {
    settled_status=$1
    bounded_group_clean=false
    if [ -n "$bounded_status_file" ] && [ ! -L "$bounded_status_file" ] && \
        [ -f "$bounded_status_file" ]; then
        recorded_bounded_status=
        IFS= read -r recorded_bounded_status < "$bounded_status_file" || \
            recorded_bounded_status=
        if [ "$recorded_bounded_status" = "clean:$settled_status" ]; then
            bounded_group_clean=true
        fi
    fi
    if [ "$settled_status" -eq 125 ] || [ "$bounded_group_clean" != true ]; then
        lifecycle_child_uncertain=true
    fi
    if [ -n "$bounded_status_file" ]; then
        rm -f -- "$bounded_status_file" || return 70
        bounded_status_file=
    fi
}
capture_bounded_output() {
    capture_seconds=$1
    shift
    bounded_capture_file=$(mktemp "$lifecycle_temp_root/synveda-compose-output.XXXXXX") || {
        echo "compose: bounded output staging failed" >&2
        return 70
    }
    chmod 600 "$bounded_capture_file" || return 70
    capture_status=0
    run_bounded "$capture_seconds" "$@" > "$bounded_capture_file" || capture_status=$?
    if [ "$capture_status" -ne 0 ]; then
        rm -f -- "$bounded_capture_file" 2>/dev/null || true
        bounded_capture_file=
        return "$capture_status"
    fi
    bounded_output=$(cat -- "$bounded_capture_file") || {
        rm -f -- "$bounded_capture_file" 2>/dev/null || true
        bounded_capture_file=
        return 70
    }
    rm -f -- "$bounded_capture_file" || return 70
    bounded_capture_file=
}
propagate_bounded_failure() {
    case "$1" in
        124|125) exit "$1" ;;
    esac
}

# The wrapper owns provider/profile/file selection. Prevent Docker-native
# selector variables and an ambient .env from adding an unvalidated fragment.
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES COMPOSE_ENV_FILES
unset SYNVEDA_RENDER_PUBLIC_EDGE_SUBNET SYNVEDA_RENDER_PUBLIC_EDGE_GATEWAY \
    SYNVEDA_RENDER_APP_BACKEND_SUBNET SYNVEDA_RENDER_APP_BACKEND_GATEWAY \
    SYNVEDA_RENDER_DATA_SUBNET SYNVEDA_RENDER_DATA_GATEWAY \
    SYNVEDA_RENDER_KEYCLOAK_DATA_SUBNET SYNVEDA_RENDER_KEYCLOAK_DATA_GATEWAY \
    SYNVEDA_RENDER_KEYCLOAK_MANAGEMENT_SUBNET SYNVEDA_RENDER_KEYCLOAK_MANAGEMENT_GATEWAY \
    SYNVEDA_RENDER_IDENTITY_SUBNET SYNVEDA_RENDER_IDENTITY_GATEWAY \
    SYNVEDA_RENDER_IDENTITY_DYNAMIC_RANGE SYNVEDA_RENDER_PROXY_IDENTITY_ADDRESS \
    SYNVEDA_RENDER_TELEMETRY_SUBNET SYNVEDA_RENDER_TELEMETRY_GATEWAY \
    SYNVEDA_RENDER_APPLICATION_EGRESS_SUBNET SYNVEDA_RENDER_APPLICATION_EGRESS_GATEWAY \
    SYNVEDA_RENDER_IDENTITY_EGRESS_SUBNET SYNVEDA_RENDER_IDENTITY_EGRESS_GATEWAY \
    SYNVEDA_RENDER_TELEMETRY_EGRESS_SUBNET SYNVEDA_RENDER_TELEMETRY_EGRESS_GATEWAY \
    SYNVEDA_RENDER_OTEL_COLLECTOR_CONFIG
export COMPOSE_DISABLE_ENV_FILE=1

case "$runtime" in
    development|reference) ;;
    *) echo "compose: SYNVEDA_COMPOSE_RUNTIME must be development|reference" >&2; exit 64 ;;
esac
case "$postgres_mode" in
    bundled|external) ;;
    *) echo "compose: SYNVEDA_POSTGRES_MODE must be bundled|external" >&2; exit 64 ;;
esac
case "$pitr_enabled" in
    true|false) ;;
    *) echo "compose: SYNVEDA_PITR_ENABLED must be true|false" >&2; exit 64 ;;
esac
if [ "$pitr_enabled" = true ] && [ "$postgres_mode" != bundled ]; then
    echo "compose: PITR source candidate requires bundled PostgreSQL" >&2
    exit 64
fi
case "$action:$pitr_enabled" in
    pitr-seal:false|pitr-backup:false|pitr-mark:false|pitr-restore:false|pitr-verify:false|pitr-expire:false)
        echo "compose: $action requires SYNVEDA_PITR_ENABLED=true" >&2
        exit 64
        ;;
esac
case "$oidc_mode" in
    bundled|external) ;;
    *) echo "compose: SYNVEDA_OIDC_MODE must be bundled|external" >&2; exit 64 ;;
esac
case "$otlp_mode" in
    discard|external) ;;
    *) echo "compose: SYNVEDA_OTLP_MODE must be discard|external" >&2; exit 64 ;;
esac

old_ifs=$IFS
IFS=,
profile_count=0
profile_seen=,
case "$profiles" in
    ,*|*,|*,,*)
        echo "compose: empty profile selector was refused" >&2
        exit 64
        ;;
esac
for profile in $profiles; do
    case "$profile_seen" in
        *,"$profile",*)
            echo "compose: duplicate profile was refused" >&2
            exit 64
            ;;
    esac
    profile_seen=$profile_seen$profile,
    profile_count=$((profile_count + 1))
    case "$profile" in
        "") ;;
        demo) demo_profile=true ;;
        browser-acceptance) browser_acceptance_profile=true ;;
        observability) observability_profile=true ;;
        apalis) apalis_profile=true ;;
        *)
            echo "compose: unsupported profile; allowed: demo,browser-acceptance,observability,apalis" >&2
            exit 64
            ;;
    esac
done
IFS=$old_ifs

if { [ "$action" = backup ] || [ "$action" = restore-smoke ]; } && \
    { [ "$postgres_mode" != bundled ] || [ "$oidc_mode" != bundled ]; }; then
    echo "compose: logical recovery currently requires bundled PostgreSQL and bundled OIDC" >&2
    exit 69
fi
if { [ "$action" = pitr-seal ] || [ "$action" = pitr-backup ] || [ "$action" = pitr-restore ]; } && \
    [ "$oidc_mode" != bundled ]; then
    echo "compose: PITR custody currently requires the bundled OIDC provider in the same cluster" >&2
    exit 69
fi
if [ "$demo_profile" = true ] && \
    { [ "$postgres_mode" != bundled ] || [ "$oidc_mode" != bundled ]; }; then
    echo "compose: demo profile requires bundled PostgreSQL and bundled OIDC" >&2
    exit 64
fi
if [ "$apalis_profile" = true ]; then
    [ "$postgres_mode" = bundled ] && [ "$oidc_mode" = bundled ] || {
        echo "compose: experimental Apalis requires bundled PostgreSQL and bundled OIDC" >&2
        exit 64
    }
    case "$action" in
        config|up|acceptance|pitr-seal|pitr-backup|pitr-verify|pitr-expire|smoke|down|reset) ;;
        *)
            echo "compose: experimental Apalis is unavailable for this lifecycle action" >&2
            exit 69
            ;;
    esac
fi
if [ "$browser_acceptance_profile" = true ]; then
    expected_browser_profile_count=2
    [ "$apalis_profile" = false ] || expected_browser_profile_count=3
    [ "$profile_count" -eq "$expected_browser_profile_count" ] && \
        [ "$demo_profile" = true ] || {
        echo "compose: browser acceptance requires demo,browser-acceptance and optional apalis only" >&2
        exit 64
    }
    [ "$postgres_mode" = bundled ] && [ "$oidc_mode" = bundled ] || {
        echo "compose: browser acceptance requires bundled PostgreSQL and bundled OIDC" >&2
        exit 64
    }
    case "$action" in
        config|up|acceptance|backup|pitr-seal|pitr-backup|pitr-mark|pitr-restore|pitr-verify|pitr-expire|kek-rewrap|tenant|restore-smoke|restore-acceptance|upgrade-smoke|smoke|down|reset) ;;
        *)
            echo "compose: browser acceptance is unavailable for this lifecycle action" >&2
            exit 64
            ;;
    esac
fi
if [ "$action" = acceptance ] && [ "$browser_acceptance_profile" != true ]; then
    echo "compose: acceptance requires demo,browser-acceptance and optional apalis only" >&2
    exit 64
fi
case "$action" in
    restore-smoke|pitr-restore|restore-acceptance)
        if [ "$browser_acceptance_profile" != true ]; then
            echo "compose: $action requires exactly the demo,browser-acceptance profiles" >&2
            exit 64
        fi
        ;;
esac
if [ "$action" = restore-acceptance ] && [ "$runtime" != development ]; then
    echo "compose: restore-acceptance is restricted to the development runtime" >&2
    exit 64
fi
if [ "$action" = upgrade-smoke ]; then
    [ "$runtime" = reference ] || {
        echo "compose: upgrade smoke is restricted to the reference runtime" >&2
        exit 64
    }
    [ "$postgres_mode" = bundled ] && [ "$oidc_mode" = bundled ] || {
        echo "compose: upgrade smoke requires bundled PostgreSQL and bundled OIDC" >&2
        exit 64
    }
    [ "$browser_acceptance_profile" = true ] && [ "$profile_count" -eq 2 ] && \
        [ "$demo_profile" = true ] || {
        echo "compose: upgrade smoke requires exactly the demo,browser-acceptance profiles" >&2
        exit 64
    }
fi
if { [ "$action" = acceptance ] || [ "$action" = restore-smoke ] || \
    [ "$action" = reset ]; } && [ "$postgres_mode" = external ]; then
    echo "compose: acceptance, restore and reset are unavailable for operator-owned external PostgreSQL" >&2
    exit 69
fi
if { [ "$action" = up ] || [ "$action" = smoke ] || \
    [ "$action" = restart-gateway ]; } && [ "$postgres_mode" = external ] && \
    [ "$oidc_mode" = bundled ]; then
    echo "compose: executable external PostgreSQL currently requires external OIDC" >&2
    exit 69
fi

runtime_uid=${SYNVEDA_RUNTIME_UID:-$(id -u)}
runtime_gid=${SYNVEDA_RUNTIME_GID:-$(id -g)}
valid_runtime_id() {
    candidate=$1
    case "$candidate" in
        ''|0|0*|*[!0-9]*) return 1 ;;
    esac
    [ "${#candidate}" -le 10 ] && [ "$candidate" -le 2147483647 ]
}
if ! valid_runtime_id "$runtime_uid" || ! valid_runtime_id "$runtime_gid"; then
    echo "compose: SYNVEDA_RUNTIME_UID and SYNVEDA_RUNTIME_GID must be non-zero decimal integers" >&2
    exit 64
fi

suffix=${SYNVEDA_COMPOSE_PROJECT_SUFFIX:-}
project=synveda-$runtime
if [ -n "$suffix" ]; then
    suffix_value=${suffix#acceptance-}
    if [ "$suffix_value" = "$suffix" ] || [ -z "$suffix_value" ] || \
        [ "${#suffix_value}" -gt 24 ]; then
        echo "compose: project suffix must match acceptance-[a-z0-9][a-z0-9-]{0,23}" >&2
        exit 64
    fi
    case "$suffix_value" in
        *[!a-z0-9-]*|*-)
            echo "compose: project suffix must match acceptance-[a-z0-9][a-z0-9-]{0,23}" >&2
            exit 64
            ;;
    esac
    case "$suffix_value" in
        [a-z0-9]*) ;;
        *)
            echo "compose: project suffix must match acceptance-[a-z0-9][a-z0-9-]{0,23}" >&2
            exit 64
            ;;
    esac
    project=$project-$suffix
fi

# Recovery and drill roots are compared as text, so only one spelling of a
# path is accepted.
require_plain_absolute_path() {
    case "$1" in
        /*) ;;
        *) echo "compose: $2 must be an absolute path" >&2; exit 64 ;;
    esac
    case "$1" in
        *//*|*/./*|*/../*|*/.|*/..|*[[:space:]]*)
            echo "compose: $2 path was refused" >&2
            exit 64
            ;;
    esac
}

backup_id=
recovery_source_project=
database_backup_root=
recovery_secrets_root=
database_backup_dir=
recovery_secrets_dir=
if [ "$action" = backup ] || [ "$action" = restore-smoke ]; then
    if [ "$action" = backup ]; then
        recovery_source_project=$project
        backup_id=${SYNVEDA_BACKUP_ID:-$(date -u '+%Y%m%d-%H%M%S')}
    else
        recovery_source_project=${SYNVEDA_RESTORE_SOURCE_PROJECT:-}
        backup_id=${SYNVEDA_BACKUP_ID:-}
    fi
    case "$recovery_source_project" in
        synveda-development|synveda-reference|\
        synveda-development-acceptance-[a-z0-9]*|\
        synveda-reference-acceptance-[a-z0-9]*) ;;
        *) echo "compose: recovery source project was refused" >&2; exit 64 ;;
    esac
    case "$recovery_source_project" in
        *[!a-z0-9-]*|*-|*--*)
            echo "compose: recovery source project was refused" >&2
            exit 64
            ;;
    esac
    [ "${#recovery_source_project}" -le 74 ] || {
        echo "compose: recovery source project was refused" >&2
        exit 64
    }
    case "$backup_id" in
        [a-z0-9]*) ;;
        *) echo "compose: backup id was refused" >&2; exit 64 ;;
    esac
    case "$backup_id" in
        *[!a-z0-9-]*|*-|*--*) echo "compose: backup id was refused" >&2; exit 64 ;;
    esac
    [ "${#backup_id}" -le 64 ] || {
        echo "compose: backup id was refused" >&2
        exit 64
    }
    if [ "$action" = restore-smoke ] && [ "$recovery_source_project" = "$project" ]; then
        echo "compose: restore target must differ from the backup source project" >&2
        exit 64
    fi
    if [ "$action" = restore-smoke ] && [ "${SYNVEDA_CONFIRM_RESTORE:-}" != \
        "$recovery_source_project:$backup_id:$project" ]; then
        echo "compose: restore smoke requires SYNVEDA_CONFIRM_RESTORE=$recovery_source_project:$backup_id:$project" >&2
        exit 64
    fi

    default_database_backup_root=$compose_dir/backups/database/$recovery_source_project
    default_recovery_secrets_root=$compose_dir/backups/secrets/$recovery_source_project
    database_backup_root=${SYNVEDA_DATABASE_BACKUP_ROOT:-$default_database_backup_root}
    recovery_secrets_root=${SYNVEDA_RECOVERY_SECRETS_ROOT:-$default_recovery_secrets_root}
    for recovery_path in "$database_backup_root" "$recovery_secrets_root"; do
        require_plain_absolute_path "$recovery_path" "recovery root"
        case "$recovery_path" in
            "$repo_root"|"$repo_root"/*)
                case "$recovery_path" in
                    "$compose_dir/backups"/*) ;;
                    *)
                        echo "compose: in-repository recovery roots must use deploy/compose/backups" >&2
                        exit 78
                        ;;
                esac
                ;;
        esac
    done
    case "$database_backup_root" in
        "$recovery_secrets_root"|"$recovery_secrets_root"/*)
            echo "compose: database and recovery-secret roots must not overlap" >&2
            exit 78
            ;;
    esac
    case "$recovery_secrets_root" in
        "$database_backup_root"|"$database_backup_root"/*)
            echo "compose: database and recovery-secret roots must not overlap" >&2
            exit 78
            ;;
    esac
    database_backup_dir=$database_backup_root/$backup_id
    recovery_secrets_dir=$recovery_secrets_root/$backup_id
fi
valid_recovery_identifier() {
    case "$1" in
        [a-z0-9]*) ;;
        *) return 1 ;;
    esac
    case "$1" in
        *[!a-z0-9-]*|*-|*--*) return 1 ;;
    esac
    [ "${#1}" -le 64 ]
}

pitr_source_project=
pitr_custody_root=
pitr_custody_dir=
pitr_mark_root=
pitr_mark_name=
pitr_target=
custody_generation=
custody_key_file=
custodian=
# A drill verifies a superseded repository path through the generation whose
# custody bundle names it; without the pair, pitr-verify reads the installed path.
pitr_verify_config_file=
if [ "$action" = pitr-verify ] && \
    [ -n "${SYNVEDA_PITR_VERIFY_GENERATION:-}${SYNVEDA_PITR_VERIFY_CONFIG_FILE:-}" ]; then
    custody_generation=${SYNVEDA_PITR_VERIFY_GENERATION:-}
    pitr_verify_config_file=${SYNVEDA_PITR_VERIFY_CONFIG_FILE:-}
    [ -n "$pitr_verify_config_file" ] && valid_recovery_identifier "$custody_generation" || {
        echo "compose: a superseded path verify sets SYNVEDA_PITR_VERIFY_GENERATION matching [a-z0-9][a-z0-9-]{0,63} and SYNVEDA_PITR_VERIFY_CONFIG_FILE together" >&2
        exit 64
    }
fi
if [ "$action" = pitr-seal ] || [ "$action" = pitr-backup ] || \
    [ "$action" = pitr-mark ] || [ "$action" = pitr-restore ] || \
    [ "$action" = pitr-expire ] || [ -n "$pitr_verify_config_file" ]; then
    pitr_source_project=$project
    if [ "$action" = pitr-restore ]; then
        pitr_source_project=${SYNVEDA_RESTORE_SOURCE_PROJECT:-}
    elif [ -n "$pitr_verify_config_file" ]; then
        pitr_source_project=${SYNVEDA_RESTORE_SOURCE_PROJECT:-$project}
    fi
    case "$pitr_source_project" in
        synveda-development|synveda-reference|\
        synveda-development-acceptance-[a-z0-9]*|\
        synveda-reference-acceptance-[a-z0-9]*) ;;
        *) echo "compose: PITR source project was refused" >&2; exit 64 ;;
    esac
    case "$pitr_source_project" in
        *[!a-z0-9-]*|*-|*--*)
            echo "compose: PITR source project was refused" >&2
            exit 64
            ;;
    esac
    [ "${#pitr_source_project}" -le 74 ] || {
        echo "compose: PITR source project was refused" >&2
        exit 64
    }
    case "$action" in
        pitr-mark)
            pitr_mark_name=${SYNVEDA_PITR_MARK:-}
            valid_recovery_identifier "$pitr_mark_name" || {
                echo "compose: SYNVEDA_PITR_MARK must match [a-z0-9][a-z0-9-]{0,63}" >&2
                exit 64
            }
            ;;
        pitr-seal|pitr-restore)
            custody_generation=${SYNVEDA_CUSTODY_GENERATION:-}
            valid_recovery_identifier "$custody_generation" || {
                echo "compose: $action requires SYNVEDA_CUSTODY_GENERATION matching [a-z0-9][a-z0-9-]{0,63}" >&2
                exit 64
            }
            ;;
    esac
    if [ "$action" = pitr-restore ]; then
        [ "$pitr_source_project" != "$project" ] || {
            echo "compose: restore target must differ from the backup source project" >&2
            exit 64
        }
        pitr_target=${SYNVEDA_PITR_TARGET:-}
        case "$pitr_target" in
            latest) ;;
            name:*)
                valid_recovery_identifier "${pitr_target#name:}" || {
                    echo "compose: SYNVEDA_PITR_TARGET must be latest or name:<recorded mark>" >&2
                    exit 64
                }
                ;;
            *)
                echo "compose: SYNVEDA_PITR_TARGET must be latest or name:<recorded mark>" >&2
                exit 64
                ;;
        esac
        [ "${SYNVEDA_CONFIRM_RESTORE:-}" = "$pitr_source_project:$custody_generation:$project" ] || {
            echo "compose: pitr-restore requires SYNVEDA_CONFIRM_RESTORE=$pitr_source_project:$custody_generation:$project" >&2
            exit 64
        }
    fi
    default_pitr_custody_root=$compose_dir/backups/secrets/$pitr_source_project
    default_pitr_mark_root=$compose_dir/backups/marks/$pitr_source_project
    pitr_custody_root=${SYNVEDA_RECOVERY_SECRETS_ROOT:-$default_pitr_custody_root}
    pitr_mark_root=${SYNVEDA_PITR_MARK_ROOT:-$default_pitr_mark_root}
    for recovery_path in "$pitr_custody_root" "$pitr_mark_root"; do
        require_plain_absolute_path "$recovery_path" "recovery root"
        case "$recovery_path" in
            "$repo_root"|"$repo_root"/*)
                case "$recovery_path" in
                    "$compose_dir/backups"/*) ;;
                    *)
                        echo "compose: in-repository recovery roots must use deploy/compose/backups" >&2
                        exit 78
                        ;;
                esac
                ;;
        esac
    done
    if [ -n "$custody_generation" ]; then
        custody_key_file=${SYNVEDA_RECOVERY_CUSTODY_KEY_FILE:-}
        case "$custody_key_file" in
            /*) ;;
            *)
                echo "compose: $action requires an absolute SYNVEDA_RECOVERY_CUSTODY_KEY_FILE" >&2
                exit 64
                ;;
        esac
        case "$custody_key_file" in
            "$repo_root"/*|*[[:space:]]*)
                echo "compose: the recovery custodian key must live outside the repository" >&2
                exit 78
                ;;
        esac
    fi
    if [ "$action" = pitr-seal ]; then
        custodian=${SYNVEDA_RECOVERY_CUSTODIAN:-}
        case "$custodian" in
            [A-Za-z0-9]*) custodian_valid=true ;;
            *) custodian_valid=false ;;
        esac
        case "$custodian" in
            *[!A-Za-z0-9._@-]*) custodian_valid=false ;;
        esac
        [ "$custodian_valid" = true ] && [ "${#custodian}" -le 64 ] || {
            echo "compose: pitr-seal requires SYNVEDA_RECOVERY_CUSTODIAN naming the custody holder: a letter or digit, then up to 63 letters, digits, '.', '_', '@' or '-'" >&2
            exit 64
        }
    fi
fi
pitr_drill_root=
if [ "$action" = pitr-expire ]; then
    pitr_drill_root=${SYNVEDA_PITR_DRILL_RESULT_ROOT:-}
    [ -n "$pitr_drill_root" ] || {
        echo "compose: pitr-expire requires SYNVEDA_PITR_DRILL_RESULT_ROOT holding this project's drill records" >&2
        exit 64
    }
    require_plain_absolute_path "$pitr_drill_root" "drill result root"
fi
if [ "$initial_asset_state" = absent ]; then
    [ -n "$suffix" ] || {
        echo "compose: initial absence requires a suffixed development or reference browser-acceptance project" >&2
        exit 64
    }
    case "$runtime:$browser_acceptance_profile" in
        development:*|reference:true) ;;
        *)
            echo "compose: initial absence requires a suffixed development or reference browser-acceptance project" >&2
            exit 64
            ;;
    esac
fi
if [ "$browser_acceptance_profile" = true ]; then
    [ -n "$suffix" ] || {
        echo "compose: browser acceptance requires a suffixed acceptance project" >&2
        exit 64
    }
    if { [ "$action" = up ] || [ "$action" = acceptance ] || \
        [ "$action" = restore-smoke ] || [ "$action" = pitr-restore ]; } && \
        [ "$initial_asset_state" != absent ]; then
        echo "compose: browser acceptance up requires --initial-assets absent" >&2
        exit 64
    fi
fi

case "$action" in
    up|acceptance|backup|pitr-seal|pitr-backup|pitr-mark|pitr-restore|pitr-verify|pitr-expire|kek-rewrap|tenant|restore-smoke|restore-acceptance|upgrade-smoke|down|smoke|restart-gateway|reset)
        # Hold one exact-project exclusion across authority-file generation and
        # every Docker mutation. Child generators verify and borrow this lock.
        # shellcheck source=deploy/compose/scripts/project-lock.sh
        unset SYNVEDA_INTERNAL_PROJECT_LOCK_FILE SYNVEDA_INTERNAL_PROJECT_LOCK_OWNER
        . "$script_dir/project-lock.sh"
        asset_config_file=
        status_file=
        buildx_config_dir=
        restore_wrong_key_file=
        private_install_temp=
        pitr_run_stage=
        docker_mutation_uncertain=false
        docker_mutation_phase=
        compose_signal() {
            signal_name=$1
            signal_status=$2
            # A POSIX shell may defer a trap while waiting for a foreground
            # process. The deadline runner is deliberately a background child
            # so this handler can forward a parent-only signal immediately.
            trap '' HUP INT TERM
            if [ -n "$bounded_runner_pid" ]; then
                kill -"$signal_name" "$bounded_runner_pid" 2>/dev/null || true
                signal_wait_status=0
                wait "$bounded_runner_pid" 2>/dev/null || signal_wait_status=$?
                settle_bounded_runner "$signal_wait_status" 2>/dev/null || true
                bounded_runner_waiting=false
                bounded_runner_pid=
            elif [ "$bounded_runner_pending" = true ]; then
                # A signal between fork and $! publication cannot identify the
                # new process group safely. Retain the project lock so the
                # possibly-live child cannot overlap another lifecycle.
                lifecycle_child_uncertain=true
            fi
            exit "$signal_status"
        }
        # The prefix tells "teardown has not mutated yet" from a teardown step with
# the same phase name, whose deadline must not be recorded as the definite
# failure that was taken over.
hold_taken_over_lock() {
    docker_mutation_uncertain=true
    docker_mutation_phase=kept-$project_lock_taken_over_phase
    project_lock_takeover_pending=false
}

compose_cleanup() {
            cleanup_status=$?
            # Ignore re-entrant signals until temporary state and the global
            # exact-project lock are released.
            trap '' HUP INT TERM
            trap - EXIT
            if [ -n "$asset_config_file" ] && \
                ! rm -f -- "$asset_config_file" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            if [ -n "$status_file" ] && ! rm -f -- "$status_file" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            if [ -n "$buildx_config_dir" ] && \
                ! rm -rf -- "$buildx_config_dir" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            if [ -n "$restore_wrong_key_file" ] && \
                ! rm -f -- "$restore_wrong_key_file" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            if [ -n "$private_install_temp" ] && \
                ! rm -f -- "$private_install_temp" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            if [ -n "$pitr_run_stage" ] && ! rm -rf -- "$pitr_run_stage" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            if [ -n "$bounded_capture_file" ] && \
                ! rm -f -- "$bounded_capture_file" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            if [ -n "$bounded_status_file" ] && \
                ! rm -f -- "$bounded_status_file" 2>/dev/null; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=70
            fi
            # A signal during a takeover can leave its marker, which would
            # refuse every later takeover of this project.
            discard_own_takeover_marker 2>/dev/null || true
            [ "$project_lock_takeover_pending" != true ] || hold_taken_over_lock
            if [ "$docker_mutation_uncertain" = true ]; then
                if [ "$docker_mutation_phase" = "kept-$project_lock_taken_over_phase" ]; then
                    echo "compose: retained exact-project lock because teardown stopped before its own Docker step" >&2
                else
                    echo "compose: retained exact-project lock because Docker mutation state is uncertain ($docker_mutation_phase)" >&2
                fi
                if [ "$action" = pitr-seal ] && [ -e "${pitr_ceremony_record:-}" ]; then
                    echo "compose: the custody ceremony for generation $custody_generation stays open with the writers stopped; once the lock is free, finish it with make compose-pitr-seal and the inputs it opened with: the generation, replacement KEK, replacement repository configuration, images, custodian and custody root" >&2
                fi
                if [ "$lifecycle_child_uncertain" != true ] && {
                    [ "$cleanup_status" = "$docker_failure_status" ] || \
                        [ "$docker_mutation_phase" = "kept-$project_lock_taken_over_phase" ]
                } && record_definite_failure_lock "${docker_mutation_phase#kept-}" \
                    "${project_lock_taken_over_endpoint:-${pinned_docker_endpoint:-}}" \
                    2>/dev/null; then
                    echo "compose: once this process exits, down or reset takes the lock over" >&2
                fi
                # A takeover interrupted before its swap leaves an unpublished
                # claim beside the kept lock; a published one is the lock.
                discard_project_lock_claim 2>/dev/null || true
            elif [ "$lifecycle_child_uncertain" = true ]; then
                echo "compose: retained exact-project lock because a bounded child process group was not cleanly reaped" >&2
            elif ! release_project_lock; then
                [ "$cleanup_status" -ne 0 ] || cleanup_status=73
            fi
            exit "$cleanup_status"
        }
        trap compose_cleanup EXIT
        trap 'compose_signal HUP 129' HUP
        trap 'compose_signal INT 130' INT
        trap 'compose_signal TERM 143' TERM
        case "$action" in
            down|reset) acquire_project_lock teardown ;;
            *) acquire_project_lock ;;
        esac
        [ "$project_lock_takeover_pending" != true ] || hold_taken_over_lock
        ;;
esac

app_host=${SYNVEDA_APP_HOST:-app.synveda.test}
auth_host=
if [ "$oidc_mode" = bundled ]; then
    auth_host=${SYNVEDA_AUTH_HOST:-auth.synveda.test}
fi
public_scheme=${SYNVEDA_PUBLIC_SCHEME:-http}
valid_host() {
    candidate=$1
    [ "${#candidate}" -le 253 ] || return 1
    case "$candidate" in
        ''|*[!a-z0-9.-]*|localhost|*.localhost|.*|*.|*..*) return 1 ;;
    esac
    case "$candidate" in
        *[a-z]*) ;;
        *) return 1 ;;
    esac
    case "$candidate" in
        *.*) ;;
        *) return 1 ;;
    esac
    previous_ifs=$IFS
    IFS=.
    set -- $candidate
    IFS=$previous_ifs
    for label in "$@"; do
        [ -n "$label" ] && [ "${#label}" -le 63 ] || return 1
        case "$label" in
            -*|*-) return 1 ;;
        esac
    done
}
valid_host "$app_host" || {
    echo "compose: application and identity hostnames must be lower-case DNS names" >&2
    exit 64
}

otlp_endpoint_set=${SYNVEDA_OTLP_EXPORT_ENDPOINT+x}
if [ "$otlp_mode" = external ]; then
    otlp_export_endpoint=${SYNVEDA_OTLP_EXPORT_ENDPOINT:-}
    case "$otlp_export_endpoint" in
        *[!a-z0-9.:-]*|*'::'*|*'..'*|.*|*.|*:|:*|*'@'*|*'/'*|*'?'*|*'#'*)
            echo "compose: SYNVEDA_OTLP_EXPORT_ENDPOINT must be a lower-case DNS name and canonical TCP port" >&2
            exit 64
            ;;
    esac
    otlp_export_host=${otlp_export_endpoint%:*}
    otlp_export_port=${otlp_export_endpoint##*:}
    [ "$otlp_export_host" != "$otlp_export_endpoint" ] && \
        [ "$otlp_export_endpoint" = "$otlp_export_host:$otlp_export_port" ] && \
        valid_host "$otlp_export_host" && valid_runtime_id "$otlp_export_port" && \
        [ "$otlp_export_port" -le 65535 ] || {
        echo "compose: SYNVEDA_OTLP_EXPORT_ENDPOINT must be a lower-case DNS name and canonical TCP port" >&2
        exit 64
    }
    if [ "$runtime" = reference ]; then
        case "$otlp_export_host" in
            *.test|*.localhost)
                echo "compose: reference external OTLP requires an operator DNS name" >&2
                exit 64
                ;;
        esac
    fi
else
    [ -z "${otlp_endpoint_set:-}" ] || {
        echo "compose: SYNVEDA_OTLP_EXPORT_ENDPOINT is accepted only when SYNVEDA_OTLP_MODE=external" >&2
        exit 64
    }
    otlp_export_endpoint=
fi
if [ "$oidc_mode" = bundled ]; then
    valid_host "$auth_host" || {
        echo "compose: application and identity hostnames must be lower-case DNS names" >&2
        exit 64
    }
    [ "$app_host" != "$auth_host" ] || {
        echo "compose: application and identity hostnames must differ" >&2
        exit 64
    }
fi

case "$runtime" in
    development)
        [ "$public_scheme" = http ] || {
            echo "compose: development uses explicit HTTP" >&2
            exit 64
        }
        case "$app_host" in
            *.test) ;;
            *) echo "compose: development hostnames must end in .test" >&2; exit 64 ;;
        esac
        if [ "$oidc_mode" = bundled ]; then
            case "$auth_host" in
                *.test) ;;
                *) echo "compose: development hostnames must end in .test" >&2; exit 64 ;;
            esac
        fi
        restart_policy=no
        public_port=${SYNVEDA_DEV_HTTP_PORT:-8080}
        valid_runtime_id "$public_port" && [ "$public_port" -ge 1024 ] && \
            [ "$public_port" -le 65535 ] && [ "$public_port" -ne 8443 ] || {
            echo "compose: SYNVEDA_DEV_HTTP_PORT must be a canonical integer from 1024 through 65535 except reserved port 8443" >&2
            exit 64
        }
        public_app_url=http://$app_host:$public_port
        # Browser and containers resolve the same issuer authority. Caddy must
        # therefore listen on the selected public port inside the network too;
        # host-only port translation would make the issuer unreachable from
        # the diagnostic, gateway and CLI containers.
        proxy_http_port=$public_port
        proxy_https_port=8443
        keycloak_ssl_required=NONE
        insecure_development_http=true
        runtime_overlay=dev
        caddy_app_config=$compose_dir/configs/caddy/app.dev.caddy
        caddy_identity_config=$compose_dir/configs/caddy/identity.dev.caddy
        ;;
    reference)
        [ "$public_scheme" = https ] || {
            echo "compose: reference mode requires HTTPS" >&2
            exit 64
        }
        case "$app_host" in
            *.test|*.localhost)
                echo "compose: reference hostnames must be operator DNS names" >&2
                exit 64
                ;;
        esac
        if [ "$oidc_mode" = bundled ]; then
            case "$auth_host" in
                *.test|*.localhost)
                    echo "compose: reference hostnames must be operator DNS names" >&2
                    exit 64
                    ;;
            esac
        fi
        [ "${SYNVEDA_TLS_MODE:-files}" = files ] || {
            echo "compose: this checkpoint accepts reference certificate-file mode only" >&2
            exit 64
        }
        restart_policy=unless-stopped
        public_port=443
        public_app_url=https://$app_host
        proxy_http_port=80
        proxy_https_port=443
        keycloak_ssl_required=EXTERNAL
        insecure_development_http=false
        runtime_overlay=reference
        caddy_app_config=$compose_dir/configs/caddy/app.reference.caddy
        caddy_identity_config=$compose_dir/configs/caddy/identity.reference.caddy
        ;;
esac

if [ "$oidc_mode" = bundled ]; then
    case "$runtime" in
        development) public_auth_url=http://$auth_host:$public_port ;;
        reference) public_auth_url=https://$auth_host ;;
    esac
fi

if [ "$oidc_mode" = external ]; then
    caddy_identity_config=$compose_dir/configs/caddy/identity.external.caddy
fi

print_start_preflight() {
    echo "Compose preflight for $project"
    required_host="non-root macOS or Linux; Docker Engine 28.0.0+ on a local Unix socket; Docker Compose 2.33.1+; Node.js 22+"
    if [ "$runtime" = development ]; then
        required_host="$required_host; Docker Buildx with the running embedded default builder and local docker driver"
    fi
    if [ "$postgres_mode" = bundled ]; then
        required_host="$required_host; OpenSSL"
    fi
    echo "required host: $required_host; GNU Make for Make targets"
    case "$runtime" in
        development)
            echo "required public binding: 127.0.0.1:$public_port/tcp"
            if [ "$oidc_mode" = bundled ]; then
                echo "required hostname mapping: 127.0.0.1 $app_host $auth_host"
            else
                echo "required hostname mapping: 127.0.0.1 $app_host"
            fi
            ;;
        reference)
            echo "required public bindings: operator interface ports 80/tcp and 443/tcp"
            if [ "$oidc_mode" = bundled ]; then
                echo "required operator DNS: $app_host and $auth_host"
            else
                echo "required operator DNS: $app_host; external issuer DNS and trust are operator-managed"
            fi
            ;;
    esac
}

case "$action" in
    up|acceptance) print_start_preflight ;;
esac

run_hosts_manager() {
    hosts_manager_action=$1
    shift
    set -- "$hosts_manager" "$hosts_manager_action" \
        --runtime development --project "$project" --oidc "$oidc_mode" \
        --app-host "$app_host" "$@"
    if [ "$oidc_mode" = bundled ]; then
        set -- "$@" --auth-host "$auth_host"
    fi
    run_bounded "$lifecycle_timeout" "$node_runner" "$@"
}
hosts_confirmation() {
    hosts_confirmation_action=$1
    if [ "$oidc_mode" = bundled ]; then
        hosts_confirmation_identity=$auth_host
    else
        hosts_confirmation_identity=-
    fi
    printf '%s\n' "$hosts_confirmation_action:127.0.0.1:$project:$app_host:$hosts_confirmation_identity"
}

if [ "$action" = hosts-plan ]; then
    if [ "$runtime" = reference ]; then
        echo "reference mode uses operator DNS and has no managed hosts-file block"
    else
        run_hosts_manager plan
    fi
    exit 0
fi

if [ "$action" = hosts-status ]; then
    if [ "$runtime" = reference ]; then
        echo "reference mode uses operator DNS and has no managed hosts-file state"
    else
        run_hosts_manager status
    fi
    exit 0
fi

if [ "$action" = hosts-install ] || [ "$action" = hosts-remove ]; then
    [ "$runtime" = development ] || {
        echo "compose: reference mode never manages /etc/hosts" >&2
        exit 64
    }
    case "$action" in
        hosts-install)
            hosts_mutation=install
            hosts_confirmation_name=SYNVEDA_CONFIRM_HOSTS_INSTALL
            hosts_confirmation_value=${SYNVEDA_CONFIRM_HOSTS_INSTALL:-}
            ;;
        hosts-remove)
            hosts_mutation=remove
            hosts_confirmation_name=SYNVEDA_CONFIRM_HOSTS_REMOVE
            hosts_confirmation_value=${SYNVEDA_CONFIRM_HOSTS_REMOVE:-}
            ;;
    esac
    expected_hosts_confirmation=$(hosts_confirmation "$hosts_mutation")
    [ "$hosts_confirmation_value" = "$expected_hosts_confirmation" ] || {
        echo "compose: $hosts_mutation requires $hosts_confirmation_name=$expected_hosts_confirmation" >&2
        exit 64
    }
    [ -x /usr/bin/sudo ] && [ -x /usr/bin/env ] && [ -x /usr/bin/find ] && \
        [ -x /usr/bin/uname ] && [ -x /usr/bin/awk ] && [ -x /bin/ls ] || {
        echo "compose: the narrow hosts-file privilege runner is unavailable" >&2
        exit 69
    }
    node_platform=$(/usr/bin/uname -s 2>/dev/null) || node_platform=
    node_acl_tool=
    if [ "$node_platform" = Linux ]; then
        for acl_candidate in /usr/bin/getfacl /bin/getfacl; do
            [ -f "$acl_candidate" ] && [ -x "$acl_candidate" ] && [ ! -L "$acl_candidate" ] || continue
            trusted_acl_candidate=$(/usr/bin/find "$acl_candidate" -prune -type f -user root \
                ! -perm -0020 ! -perm -0002 -print 2>/dev/null) || continue
            [ "$trusted_acl_candidate" = "$acl_candidate" ] || continue
            node_acl_tool=$acl_candidate
            break
        done
    fi
    node_component_acl_free() {
        node_acl_component=$1
        case "$node_platform" in
            Darwin)
                node_acl_output=$(
                    /usr/bin/env -i LC_ALL=C PATH=/usr/bin:/bin \
                        /bin/ls -lde "$node_acl_component" 2>/dev/null
                ) || return 1
                case "$node_acl_output" in
                    *'
'*) return 1 ;;
                esac
                node_acl_mode=${node_acl_output%% *}
                case "$node_acl_mode" in *+) return 1 ;; esac
                ;;
            Linux)
                [ -n "$node_acl_tool" ] || return 1
                node_acl_output=$(
                    /usr/bin/env -i LC_ALL=C PATH=/usr/bin:/bin \
                        "$node_acl_tool" -c -p -n -- "$node_acl_component" 2>/dev/null
                ) || return 1
                printf '%s\n' "$node_acl_output" | \
                    /usr/bin/awk '
                        /^$/ { next }
                        /^#/ { bad = 1; next }
                        !/^(user|group|other)::[rwx-][rwx-][rwx-]$/ { bad = 1; next }
                        { split($0, part, ":"); seen[part[1]] += 1; count += 1 }
                        END {
                            if (bad || count != 3 || seen["user"] != 1 ||
                                seen["group"] != 1 || seen["other"] != 1) exit 1
                        }
                    ' || return 1
                ;;
            *) return 1 ;;
        esac
    }
    node_executable=
    for node_candidate in /usr/bin/node /usr/local/bin/node; do
        [ -f "$node_candidate" ] && [ -x "$node_candidate" ] && [ ! -L "$node_candidate" ] || continue
        case "$node_candidate" in
            /usr/bin/node) node_components='/ /usr /usr/bin /usr/bin/node' ;;
            /usr/local/bin/node) node_components='/ /usr /usr/local /usr/local/bin /usr/local/bin/node' ;;
        esac
        node_candidate_trusted=true
        for node_component in $node_components; do
            case "$node_component" in
                */node) node_component_type=f ;;
                *) node_component_type=d ;;
            esac
            trusted_component=$(/usr/bin/find "$node_component" -prune -type "$node_component_type" -user root \
                ! -perm -0020 ! -perm -0002 -print 2>/dev/null) || node_candidate_trusted=false
            [ "$trusted_component" = "$node_component" ] || node_candidate_trusted=false
            node_component_acl_free "$node_component" || node_candidate_trusted=false
        done
        [ "$node_candidate_trusted" = true ] || continue
        node_major=$(
            "$node_candidate" --use-bundled-ca -p 'process.versions.node.split(".")[0]' 2>/dev/null
        ) || continue
        case "$node_major" in ''|*[!0-9]*) continue ;; esac
        [ "$node_major" -ge 22 ] || continue
        node_executable=$node_candidate
        break
    done
    [ -n "$node_executable" ] || {
        echo "compose: Node executable identity was refused" >&2
        exit 69
    }
    set -- /usr/bin/sudo -- /usr/bin/env -i "$node_executable" \
        "$hosts_manager" "$hosts_mutation" \
        --runtime development --project "$project" --oidc "$oidc_mode" \
        --app-host "$app_host"
    if [ "$oidc_mode" = bundled ]; then
        set -- "$@" --auth-host "$auth_host"
    fi
    set -- "$@" --confirm "$expected_hosts_confirmation"
    exec "$@"
fi

run_hosts_ownership_preflight() {
    if [ "$runtime" = development ]; then
        hosts_status=0
        run_hosts_manager status --expect installed || hosts_status=$?
        if [ "$hosts_status" -ne 0 ]; then
            echo "compose: development hostname prerequisite failed for $project" >&2
            echo "compose: with the same selectors, inspect make compose-hosts-status and make compose-hosts-plan" >&2
            echo "compose: if the mapping is absent, install only the reviewed block with:" >&2
            echo "compose: SYNVEDA_CONFIRM_HOSTS_INSTALL=$(hosts_confirmation install) make compose-hosts-install" >&2
            echo "compose: flush the resolver cache, then run make compose-resolver-check" >&2
            return "$hosts_status"
        fi
    fi
}

run_resolver_preflight() {
    run_hosts_ownership_preflight
    set -- "$script_dir/check-host-resolution.mjs" \
        --runtime "$runtime" --oidc "$oidc_mode" \
        --app-host "$app_host" --docker-bin "$docker_bin"
    if [ "$oidc_mode" = bundled ]; then
        set -- "$@" --auth-host "$auth_host"
    fi
    run_bounded "$lifecycle_timeout" "$node_runner" "$@"
}
run_docker_preflight() {
    run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/check-host-resolution.mjs" \
        --docker-only true --docker-bin "$docker_bin"
}
pin_local_docker_endpoint() {
    capture_bounded_output "$lifecycle_timeout" "$node_runner" \
        "$script_dir/check-host-resolution.mjs" \
        --docker-only true --print-docker-endpoint true --docker-bin "$docker_bin" || return $?
    pinned_docker_endpoint=$bounded_output
    project_lock_endpoint_is_local "$pinned_docker_endpoint" || {
        echo "compose: validated Docker endpoint was refused" >&2
        return 69
    }
    DOCKER_HOST=$pinned_docker_endpoint
    export DOCKER_HOST
    unset DOCKER_CONTEXT
}
if [ "$action" = resolver-check ]; then
    run_resolver_preflight
    exit 0
fi
case "$action" in
    up|acceptance|backup|pitr-seal|pitr-backup|pitr-mark|pitr-expire|upgrade-smoke|smoke|restart-gateway) run_hosts_ownership_preflight ;;
esac
case "$action" in
    up|acceptance|backup|pitr-seal|pitr-backup|pitr-mark|pitr-restore|pitr-verify|pitr-expire|kek-rewrap|tenant|restore-smoke|restore-acceptance|upgrade-smoke|down|smoke|restart-gateway|reset) pin_local_docker_endpoint ;;
esac
# Teardown on another daemon would leave the kept state unguarded; refusing
# keeps the lock, recorded again for the original endpoint.
if [ -n "${project_lock_taken_over_endpoint:-}" ] && \
    [ "$pinned_docker_endpoint" != "$project_lock_taken_over_endpoint" ]; then
    echo "compose: the kept lock failed on Docker endpoint $project_lock_taken_over_endpoint; select it and tear the project down again" >&2
    exit 78
fi

compose_ipv4_pool_set=${SYNVEDA_COMPOSE_IPV4_POOL+x}
compose_ipv4_pool=${SYNVEDA_COMPOSE_IPV4_POOL:-172.30.240.0/24}
if [ "$runtime" = reference ] || [ -n "$suffix" ]; then
    [ -n "$compose_ipv4_pool_set" ] && [ -n "${SYNVEDA_COMPOSE_IPV4_POOL:-}" ] || {
        echo "compose: reference and acceptance projects require an explicit SYNVEDA_COMPOSE_IPV4_POOL" >&2
        exit 64
    }
fi

valid_ipv4_octet() {
    case "$1" in
        0|[1-9]|[1-9][0-9]|[1-9][0-9][0-9]) [ "$1" -le 255 ] ;;
        *) return 1 ;;
    esac
}
split_ipv4() {
    address=$1
    previous_ifs=$IFS
    IFS=.
    set -- $address
    IFS=$previous_ifs
    [ "$#" -eq 4 ] || return 1
    valid_ipv4_octet "$1" && valid_ipv4_octet "$2" && \
        valid_ipv4_octet "$3" && valid_ipv4_octet "$4" || return 1
    [ "$address" = "$1.$2.$3.$4" ] || return 1
    ipv4_a=$1
    ipv4_b=$2
    ipv4_c=$3
    ipv4_d=$4
}
validate_private_24() {
    pool_candidate=$1
    case "$pool_candidate" in
        */24) pool_network=${pool_candidate%/24} ;;
        *) echo "compose: SYNVEDA_COMPOSE_IPV4_POOL must be a private /24 CIDR" >&2; exit 64 ;;
    esac
    split_ipv4 "$pool_network" && [ "$ipv4_d" -eq 0 ] || {
        echo "compose: SYNVEDA_COMPOSE_IPV4_POOL must be a canonical private IPv4 /24 CIDR" >&2
        exit 64
    }
    case "$ipv4_a" in
        10) ;;
        172)
            [ "$ipv4_b" -ge 16 ] && [ "$ipv4_b" -le 31 ] || {
                echo "compose: SYNVEDA_COMPOSE_IPV4_POOL must be private" >&2
                exit 64
            }
            ;;
        192)
            [ "$ipv4_b" -eq 168 ] || {
                echo "compose: SYNVEDA_COMPOSE_IPV4_POOL must be private" >&2
                exit 64
            }
            ;;
        *) echo "compose: SYNVEDA_COMPOSE_IPV4_POOL must be private" >&2; exit 64 ;;
    esac
}

validate_private_24 "$compose_ipv4_pool"
pool_prefix=$ipv4_a.$ipv4_b.$ipv4_c

# Ten current networks consume fixed /28 slots from one operator-selected /24.
# The proxy is fixed at identity slot +2 while dynamic identity endpoints are
# confined to the upper /29, so Docker cannot allocate the trusted address to
# Keycloak or a one-shot convergence container first.
identity_subnet=$pool_prefix.0/28
identity_gateway=$pool_prefix.1
proxy_identity_address=$pool_prefix.2
identity_dynamic_range=$pool_prefix.8/29
public_edge_subnet=$pool_prefix.16/28
public_edge_gateway=$pool_prefix.17
app_backend_subnet=$pool_prefix.32/28
app_backend_gateway=$pool_prefix.33
synveda_data_subnet=$pool_prefix.48/28
synveda_data_gateway=$pool_prefix.49
keycloak_data_subnet=$pool_prefix.64/28
keycloak_data_gateway=$pool_prefix.65
keycloak_management_subnet=$pool_prefix.80/28
keycloak_management_gateway=$pool_prefix.81
telemetry_subnet=$pool_prefix.96/28
telemetry_gateway=$pool_prefix.97
application_egress_subnet=$pool_prefix.112/28
application_egress_gateway=$pool_prefix.113
identity_egress_subnet=$pool_prefix.128/28
identity_egress_gateway=$pool_prefix.129
telemetry_egress_subnet=$pool_prefix.144/28
telemetry_egress_gateway=$pool_prefix.145

bootstrap_tenant_id=${SYNVEDA_BOOTSTRAP_TENANT_ID:-019b53c0-7c00-7000-8000-000000000045}
bootstrap_tenant_slug=${SYNVEDA_BOOTSTRAP_TENANT_SLUG:-reference}
bootstrap_tenant_name=${SYNVEDA_BOOTSTRAP_TENANT_NAME:-Synveda Reference}
case "$bootstrap_tenant_id" in
    ????????-????-7???-[89ab]???-????????????) ;;
    *) echo "compose: bootstrap tenant UUIDv7 was refused" >&2; exit 64 ;;
esac
case "$bootstrap_tenant_id" in
    *[!0-9a-f-]*) echo "compose: bootstrap tenant UUIDv7 was refused" >&2; exit 64 ;;
esac
case "$bootstrap_tenant_slug" in
    [a-z0-9]*) ;;
    *) echo "compose: bootstrap tenant slug was refused" >&2; exit 64 ;;
esac
case "$bootstrap_tenant_slug" in
    *[!a-z0-9-]*|*-|*--*) echo "compose: bootstrap tenant slug was refused" >&2; exit 64 ;;
esac
[ "${#bootstrap_tenant_slug}" -le 63 ] || {
    echo "compose: bootstrap tenant slug was refused" >&2
    exit 64
}
case "$bootstrap_tenant_name" in
    ''|-*|*[!A-Za-z0-9._' '-]*)
        echo "compose: bootstrap tenant name was refused" >&2
        exit 64
        ;;
esac
case "$bootstrap_tenant_name" in
    *[A-Za-z0-9]*) ;;
    *) echo "compose: bootstrap tenant name was refused" >&2; exit 64 ;;
esac
[ "${#bootstrap_tenant_name}" -le 128 ] || {
    echo "compose: bootstrap tenant name was refused" >&2
    exit 64
}

for setting in DATABASE_URL SYNVEDA_MIGRATOR_DATABASE_URL SYNVEDA_GATEWAY_DATABASE_URL \
    SYNVEDA_WORKER_DATABASE_URL \
    SYNVEDA_APALIS_OWNER_PASSWORD SYNVEDA_APALIS_DATABASE_PASSWORD \
    SYNVEDA_KMS_KEY SYNVEDA_KMS_KEY_REF POSTGRES_PASSWORD KC_DB_PASSWORD KC_BOOTSTRAP_ADMIN_USERNAME \
    KC_BOOTSTRAP_ADMIN_PASSWORD SYNVEDA_KEYCLOAK_CONVERGENCE_PASSWORD \
    SYNVEDA_KEYCLOAK_DEMO_ADMIN_PASSWORD SYNVEDA_KEYCLOAK_DEMO_APPROVER_PASSWORD \
    SYNVEDA_KEYCLOAK_DEMO_MEMBER_PASSWORD \
    SYNVEDA_KEYCLOAK_DEMO_VIEWER_PASSWORD; do
    case "$setting" in
        DATABASE_URL) present=${DATABASE_URL+x} ;;
        SYNVEDA_MIGRATOR_DATABASE_URL) present=${SYNVEDA_MIGRATOR_DATABASE_URL+x} ;;
        SYNVEDA_GATEWAY_DATABASE_URL) present=${SYNVEDA_GATEWAY_DATABASE_URL+x} ;;
        SYNVEDA_WORKER_DATABASE_URL) present=${SYNVEDA_WORKER_DATABASE_URL+x} ;;
        SYNVEDA_APALIS_OWNER_PASSWORD) present=${SYNVEDA_APALIS_OWNER_PASSWORD+x} ;;
        SYNVEDA_APALIS_DATABASE_PASSWORD) present=${SYNVEDA_APALIS_DATABASE_PASSWORD+x} ;;
        SYNVEDA_KMS_KEY) present=${SYNVEDA_KMS_KEY+x} ;;
        SYNVEDA_KMS_KEY_REF) present=${SYNVEDA_KMS_KEY_REF+x} ;;
        POSTGRES_PASSWORD) present=${POSTGRES_PASSWORD+x} ;;
        KC_DB_PASSWORD) present=${KC_DB_PASSWORD+x} ;;
        KC_BOOTSTRAP_ADMIN_USERNAME) present=${KC_BOOTSTRAP_ADMIN_USERNAME+x} ;;
        KC_BOOTSTRAP_ADMIN_PASSWORD) present=${KC_BOOTSTRAP_ADMIN_PASSWORD+x} ;;
        SYNVEDA_KEYCLOAK_CONVERGENCE_PASSWORD) present=${SYNVEDA_KEYCLOAK_CONVERGENCE_PASSWORD+x} ;;
        SYNVEDA_KEYCLOAK_DEMO_ADMIN_PASSWORD) present=${SYNVEDA_KEYCLOAK_DEMO_ADMIN_PASSWORD+x} ;;
        SYNVEDA_KEYCLOAK_DEMO_APPROVER_PASSWORD) present=${SYNVEDA_KEYCLOAK_DEMO_APPROVER_PASSWORD+x} ;;
        SYNVEDA_KEYCLOAK_DEMO_MEMBER_PASSWORD) present=${SYNVEDA_KEYCLOAK_DEMO_MEMBER_PASSWORD+x} ;;
        SYNVEDA_KEYCLOAK_DEMO_VIEWER_PASSWORD) present=${SYNVEDA_KEYCLOAK_DEMO_VIEWER_PASSWORD+x} ;;
    esac
    [ -z "${present:-}" ] || {
        echo "compose: direct secret setting $setting is forbidden; use the role-specific file" >&2
        exit 78
    }
done

if [ "$action" = up ] || [ "$action" = acceptance ] || \
    [ "$action" = restore-smoke ] || [ "$action" = pitr-restore ]; then
    if [ "$action" = restore-smoke ] || [ "$action" = pitr-restore ]; then
        run_docker_preflight
    else
        run_resolver_preflight
    fi
    run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/check-network-preflight.mjs" \
        --project "$project" --pool "$compose_ipv4_pool" --docker-bin "$docker_bin"
    if [ "$postgres_mode" = bundled ]; then
        run_bounded "$lifecycle_timeout" env \
            "SYNVEDA_COMPOSE_RUNTIME=$runtime" \
            "SYNVEDA_POSTGRES_MODE=$postgres_mode" \
            "SYNVEDA_OIDC_MODE=$oidc_mode" \
            "SYNVEDA_COMPOSE_PROJECT_SUFFIX=$suffix" \
            "SYNVEDA_APP_HOST=$app_host" \
            "SYNVEDA_PUBLIC_SCHEME=$public_scheme" \
            "SYNVEDA_DEV_HTTP_PORT=$public_port" \
            "$script_dir/generate-secrets.sh" --if-missing
    fi
    if [ "$oidc_mode" = bundled ]; then
        run_bounded "$lifecycle_timeout" env \
            "SYNVEDA_COMPOSE_RUNTIME=$runtime" \
            "SYNVEDA_OIDC_MODE=$oidc_mode" \
            "SYNVEDA_COMPOSE_PROJECT_SUFFIX=$suffix" \
            "SYNVEDA_APP_HOST=$app_host" \
            "SYNVEDA_AUTH_HOST=$auth_host" \
            "SYNVEDA_PUBLIC_SCHEME=$public_scheme" \
            "SYNVEDA_DEV_HTTP_PORT=$public_port" \
            "SYNVEDA_BOOTSTRAP_TENANT_ID=$bootstrap_tenant_id" \
            "$script_dir/generate-issuer.sh" --if-missing
    fi
fi

absolute_from_compose() {
    case "$1" in
        /*) printf '%s\n' "$1" ;;
        ./*) printf '%s/%s\n' "$compose_dir" "${1#./}" ;;
        *) printf '%s/%s\n' "$compose_dir" "$1" ;;
    esac
}

secret_dir=$(absolute_from_compose "${SYNVEDA_SECRETS_DIR:-./runtime/$project/secrets}")
if [ "$postgres_mode" = external ]; then
    [ "${SYNVEDA_SECRETS_DIR+x}" = x ] && [ -n "${SYNVEDA_SECRETS_DIR:-}" ] || {
        echo "compose: external PostgreSQL requires an explicit operator-owned SYNVEDA_SECRETS_DIR" >&2
        exit 78
    }
    case "$SYNVEDA_SECRETS_DIR" in
        /*) ;;
        *)
            echo "compose: external PostgreSQL requires an absolute SYNVEDA_SECRETS_DIR" >&2
            exit 78
            ;;
    esac
fi
issuer_file=$(absolute_from_compose "${SYNVEDA_OIDC_ISSUERS_FILE:-./runtime/$project/issuers.json}")
database_authority_dir=$(absolute_from_compose "${SYNVEDA_DATABASE_AUTHORITY_DIR:-./runtime/$project/database-authority}")
keycloak_public_gate_dir=$(absolute_from_compose "${SYNVEDA_KEYCLOAK_PUBLIC_GATE_DIR:-./runtime/$project/keycloak-public-gate}")
if [ "${SYNVEDA_DATABASE_ROLES_FILE+x}" = x ]; then
    [ -n "$SYNVEDA_DATABASE_ROLES_FILE" ] || {
        echo "compose: SYNVEDA_DATABASE_ROLES_FILE must not be empty" >&2
        exit 78
    }
    database_roles_input=$SYNVEDA_DATABASE_ROLES_FILE
elif [ "$postgres_mode" = external ]; then
    echo "compose: external PostgreSQL requires an explicit topology-specific SYNVEDA_DATABASE_ROLES_FILE" >&2
    exit 78
elif [ "$oidc_mode" = bundled ]; then
    database_roles_input=./configs/database/roles.reference.json
else
    database_roles_input=./configs/database/roles.external-oidc.json
fi
database_roles_file=$(absolute_from_compose "$database_roles_input")
reject_sensitive_build_context_path() {
    candidate=$1
    allowed_root=$2
    label=$3
    case "$candidate" in
        "$repo_root"|"$repo_root"/*)
            case "$candidate" in
                "$allowed_root"|"$allowed_root"/*) ;;
                *)
                    echo "compose: $label must be outside the Docker build context or under its ignored Compose root" >&2
                    exit 78
                    ;;
            esac
            ;;
    esac
}
reject_sensitive_build_context_path "$secret_dir" "$compose_dir/runtime" secret-directory
reject_sensitive_build_context_path "$issuer_file" "$compose_dir/runtime" issuer-configuration
if [ "$oidc_mode" = bundled ]; then
    reject_sensitive_build_context_path "$database_authority_dir" "$compose_dir/runtime" database-authority
    reject_sensitive_build_context_path "$keycloak_public_gate_dir" "$compose_dir/runtime" keycloak-public-gate
fi
mode_of() {
    stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1" 2>/dev/null
}
owner_of() {
    stat -c '%u' "$1" 2>/dev/null || stat -f '%u' "$1" 2>/dev/null
}
group_of() {
    stat -c '%g' "$1" 2>/dev/null || stat -f '%g' "$1" 2>/dev/null
}
size_of() {
    stat -c '%s' "$1" 2>/dev/null || stat -f '%z' "$1" 2>/dev/null
}
require_private_directory() {
    directory=$1
    label=$2
    [ ! -L "$directory" ] && [ -d "$directory" ] || {
        echo "compose: $label directory is missing or is a symlink" >&2
        exit 78
    }
    [ "$(mode_of "$directory")" = 700 ] || {
        echo "compose: $label directory must have mode 0700" >&2
        exit 78
    }
    [ "$(owner_of "$directory")" = "$runtime_uid" ] && \
        [ "$(group_of "$directory")" = "$runtime_gid" ] || {
        echo "compose: $label directory must be owned by the runtime UID:GID" >&2
        exit 78
    }
}
require_private_directory "$secret_dir" secret
secret_dir=$(CDPATH= cd "$secret_dir" && pwd -P)
case "$secret_dir" in
    */"$project"/secrets) ;;
    *)
        echo "compose: secret directory must be scoped to project $project" >&2
        exit 78
        ;;
esac
reject_sensitive_build_context_path "$secret_dir" "$compose_dir/runtime" secret-directory
oidc_directory_secret_dir=$secret_dir/oidc-directory
require_private_directory "$oidc_directory_secret_dir" oidc-directory-secret
oidc_directory_secret_dir=$(CDPATH= cd "$oidc_directory_secret_dir" && pwd -P)
reject_sensitive_build_context_path "$oidc_directory_secret_dir" "$compose_dir/runtime" oidc-directory-secret
if [ "$oidc_mode" = bundled ]; then
    require_private_directory "$database_authority_dir" database-authority
    database_authority_dir=$(CDPATH= cd "$database_authority_dir" && pwd -P)
    reject_sensitive_build_context_path "$database_authority_dir" "$compose_dir/runtime" database-authority
    require_private_directory "$keycloak_public_gate_dir" keycloak-public-gate
    keycloak_public_gate_dir=$(CDPATH= cd "$keycloak_public_gate_dir" && pwd -P)
    reject_sensitive_build_context_path "$keycloak_public_gate_dir" "$compose_dir/runtime" keycloak-public-gate
    case "$database_authority_dir" in
        */"$project"/database-authority) ;;
        *)
            echo "compose: database-authority directory must be scoped to project $project" >&2
            exit 78
            ;;
    esac
    case "$keycloak_public_gate_dir" in
        */"$project"/keycloak-public-gate) ;;
        *)
            echo "compose: keycloak-public-gate directory must be scoped to project $project" >&2
            exit 78
            ;;
    esac
fi
issuer_parent=$(dirname "$issuer_file")
require_private_directory "$issuer_parent" issuer-configuration
issuer_parent=$(CDPATH= cd "$issuer_parent" && pwd -P)
issuer_file=$issuer_parent/$(basename "$issuer_file")
if [ "$oidc_mode" = bundled ]; then
    case "$issuer_file" in
        */"$project"/issuers.json) ;;
        *)
            echo "compose: bundled issuer input must be scoped to project $project" >&2
            exit 78
            ;;
    esac
fi
reject_sensitive_build_context_path "$issuer_file" "$compose_dir/runtime" issuer-configuration
require_private_file() {
    file=$1
    label=$2
    [ ! -L "$file" ] && [ -f "$file" ] || {
        echo "compose: required $label file is missing or is a symlink" >&2
        exit 78
    }
    mode=$(mode_of "$file")
    [ "$mode" = 600 ] || {
        echo "compose: required $label file must have mode 0600" >&2
        exit 78
    }
    [ "$(owner_of "$file")" = "$runtime_uid" ] && \
        [ "$(group_of "$file")" = "$runtime_gid" ] || {
        echo "compose: required $label file must be owned by the runtime UID:GID" >&2
        exit 78
    }
    [ -s "$file" ] || {
        echo "compose: required $label file must not be empty" >&2
        exit 78
    }
}

# On a restored target, a configuration must not archive to a path its
# source used.
guard_pitr_archive() {
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" archive-guard \
        --config "$1" --ca "$pitr_ca_enabled" --marker "$pitr_restored_marker"
}

if [ "$pitr_enabled" = true ]; then
    pitr_config_dir=$(dirname "$secret_dir")
    require_private_directory "$pitr_config_dir" pgbackrest-configuration
    pitr_config_file=$pitr_config_dir/pgbackrest.conf
    require_private_file "$pitr_config_file" pgbackrest-configuration
    reject_sensitive_build_context_path "$pitr_config_file" "$compose_dir/runtime" pgbackrest-configuration
    pitr_ca_enabled=false
    pitr_ca_file=$pitr_config_dir/pgbackrest-ca.pem
    if [ -e "$pitr_ca_file" ] || [ -L "$pitr_ca_file" ]; then
        require_private_file "$pitr_ca_file" pgbackrest-ca
        reject_sensitive_build_context_path "$pitr_ca_file" "$compose_dir/runtime" pgbackrest-ca
        [ "$(size_of "$pitr_ca_file")" -le 65536 ] && \
            openssl x509 -in "$pitr_ca_file" -noout >/dev/null 2>&1 || {
            echo "compose: pgBackRest CA file was refused" >&2
            exit 78
        }
        pitr_ca_enabled=true
    fi
    run_bounded 30 "$node_runner" "$script_dir/check-pgbackrest-config.mjs" \
        "$pitr_config_file" "$pitr_ca_enabled"
    pitr_restored_marker=$pitr_config_dir/pitr-restored.json
    if [ -e "$pitr_restored_marker" ] || [ -L "$pitr_restored_marker" ]; then
        # Rendering, teardown and reset cannot start PostgreSQL, restore
        # acceptance runs only the browser one-shot without dependencies, and
        # pitr-verify only reads the repository through the running cluster.
        # Any other action may start or recreate PostgreSQL with archiving
        # on, so it must first prove this target archives to its own
        # repository.
        case "$action" in
            pitr-restore)
                echo "compose: target already holds a PITR restore; reset it and choose a fresh project" >&2
                exit 73
                ;;
            config|down|reset|restore-acceptance|pitr-verify)
                ;;
            *)
                guard_pitr_archive "$pitr_config_file"
                ;;
        esac
    fi
fi

# From its writer stop until its backup is bound, a custody ceremony is
# recorded here, and only a rerun of pitr-seal may start writers again.
pitr_ceremony_record=$(dirname "$secret_dir")/pitr-ceremony.json
# A repository path a ceremony moved away from keeps its configuration here.
pitr_superseded_root=$(dirname "$secret_dir")/pitr-superseded
pitr_ceremony_open=false
if [ -e "$pitr_ceremony_record" ] || [ -L "$pitr_ceremony_record" ]; then
    pitr_ceremony_open=true
    case "$action" in
        config|down|reset|pitr-seal) ;;
        *)
            echo "compose: a custody ceremony is open for $project; finish it by running pitr-seal again with the generation named in $pitr_ceremony_record" >&2
            exit 78
            ;;
    esac
fi

canonical_recovery_root() {
    recovery_root_candidate=$1
    recovery_root_default=$2
    recovery_root_label=$3
    if [ -e "$recovery_root_candidate" ] || [ -L "$recovery_root_candidate" ]; then
        require_private_directory "$recovery_root_candidate" "$recovery_root_label"
        CDPATH= cd "$recovery_root_candidate" && pwd -P
        return
    fi
    [ "$action" = backup ] && [ "$recovery_root_candidate" = "$recovery_root_default" ] || {
        echo "compose: $recovery_root_label root is unavailable" >&2
        exit 73
    }
    printf '%s\n' "$recovery_root_candidate"
}

paths_overlap() {
    case "$1" in
        "$2"|"$2"/*) return 0 ;;
    esac
    case "$2" in
        "$1"/*) return 0 ;;
    esac
    return 1
}

if [ "$action" = backup ] || [ "$action" = restore-smoke ]; then
    database_backup_root=$(canonical_recovery_root \
        "$database_backup_root" "$default_database_backup_root" database-backup)
    recovery_secrets_root=$(canonical_recovery_root \
        "$recovery_secrets_root" "$default_recovery_secrets_root" recovery-secrets)
    for recovery_root in "$database_backup_root" "$recovery_secrets_root"; do
        case "$recovery_root" in
            "$repo_root"|"$repo_root"/*)
                case "$recovery_root" in
                    "$compose_dir/backups"/*) ;;
                    *)
                        echo "compose: canonical recovery roots inside the repository must use deploy/compose/backups" >&2
                        exit 78
                        ;;
                esac
                ;;
        esac
    done
    paths_overlap "$database_backup_root" "$recovery_secrets_root" && {
        echo "compose: canonical database and recovery-secret roots must not overlap" >&2
        exit 78
    }
    database_backup_dir=$database_backup_root/$backup_id
    recovery_secrets_dir=$recovery_secrets_root/$backup_id
    for recovery_root in "$database_backup_root" "$recovery_secrets_root"; do
        for protected_path in "$secret_dir" "$issuer_parent"; do
            paths_overlap "$recovery_root" "$protected_path" || continue
            echo "compose: recovery roots must not overlap active project inputs" >&2
            exit 78
        done
        if [ "$oidc_mode" = bundled ]; then
            for protected_path in "$database_authority_dir" "$keycloak_public_gate_dir"; do
                paths_overlap "$recovery_root" "$protected_path" || continue
                echo "compose: recovery roots must not overlap active project inputs" >&2
                exit 78
            done
        fi
    done
fi

canonical_pitr_root() {
    pitr_root_candidate=$1
    pitr_root_default=$2
    pitr_root_label=$3
    pitr_root_creator=$4
    if [ -e "$pitr_root_candidate" ] || [ -L "$pitr_root_candidate" ]; then
        require_private_directory "$pitr_root_candidate" "$pitr_root_label"
        CDPATH= cd "$pitr_root_candidate" && pwd -P
        return
    fi
    [ "$action" = "$pitr_root_creator" ] && \
        [ "$pitr_root_candidate" = "$pitr_root_default" ] || {
        echo "compose: $pitr_root_label root is unavailable" >&2
        exit 73
    }
    printf '%s\n' "$pitr_root_candidate"
}

# A file the operator hands to a lifecycle step, by its plain absolute path,
# resolved through its directory and held outside the repository. Sets
# operator_file.
resolve_operator_file() {
    operator_file=$1
    operator_file_label=$3
    require_plain_absolute_path "$operator_file" "$2"
    operator_file_parent=$(CDPATH= cd "$(dirname "$operator_file")" 2>/dev/null && pwd -P) || {
        echo "compose: the $operator_file_label directory could not be resolved" >&2
        exit 78
    }
    operator_file=$operator_file_parent/$(basename "$operator_file")
    paths_overlap "$operator_file" "$repo_root" && {
        echo "compose: the $operator_file_label must be held outside the repository" >&2
        exit 78
    }
    return 0
}

# A KEK the operator hands to a lifecycle step stays outside the repository
# and the project secrets until that step installs or retires it. Sets
# operator_kek_key_file and operator_kek_ref_file to the resolved pair.
require_operator_kek_pair() {
    operator_kek_role=$1
    operator_kek_variable=$2
    shift 2
    operator_kek_key_file=
    operator_kek_ref_file=
    for operator_kek_file do
        resolve_operator_file "$operator_kek_file" \
            "each of ${operator_kek_variable}_FILE and ${operator_kek_variable}_REF_FILE" \
            "$operator_kek_role KEK"
        operator_kek_file=$operator_file
        paths_overlap "$operator_kek_file" "$secret_dir" && {
            echo "compose: the $operator_kek_role KEK must be held apart from the project secrets" >&2
            exit 78
        }
        if [ -z "$operator_kek_key_file" ]; then
            operator_kek_key_file=$operator_kek_file
        else
            operator_kek_ref_file=$operator_kek_file
        fi
    done
    require_private_file "$operator_kek_key_file" "$operator_kek_role-kms-key"
    require_private_file "$operator_kek_ref_file" "$operator_kek_role-kms-key-ref"
}

previous_kms_key_file=
previous_kms_key_ref_file=
if [ "$action" = kek-rewrap ]; then
    # A PITR source keeps its pgBackRest configuration whatever the flag says.
    if [ "$pitr_enabled" = true ] || [ -e "$(dirname "$secret_dir")/pgbackrest.conf" ]; then
        echo "compose: with PITR the KEK is replaced inside its seal ceremony; run pitr-seal with SYNVEDA_KMS_REPLACEMENT_KEY_FILE and SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE" >&2
        exit 78
    fi
    previous_kms_key_file=${SYNVEDA_KMS_PREVIOUS_KEY_FILE:-}
    previous_kms_key_ref_file=${SYNVEDA_KMS_PREVIOUS_KEY_REF_FILE:-}
    require_operator_kek_pair retiring SYNVEDA_KMS_PREVIOUS_KEY \
        "$previous_kms_key_file" "$previous_kms_key_ref_file"
    previous_kms_key_file=$operator_kek_key_file
    previous_kms_key_ref_file=$operator_kek_ref_file
    if cmp -s -- "$previous_kms_key_file" "$secret_dir/synveda_kms_key" || \
        cmp -s -- "$previous_kms_key_ref_file" "$secret_dir/synveda_kms_key_ref"; then
        echo "compose: install the replacement KEK and a new reference in the project secrets before kek-rewrap" >&2
        exit 78
    fi
fi

replacement_kms_key_file=
replacement_kms_key_ref_file=
if [ "$action" = pitr-seal ] && \
    [ -n "${SYNVEDA_KMS_REPLACEMENT_KEY_FILE:-}${SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE:-}" ]; then
    replacement_kms_key_file=${SYNVEDA_KMS_REPLACEMENT_KEY_FILE:-}
    replacement_kms_key_ref_file=${SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE:-}
    require_operator_kek_pair replacement SYNVEDA_KMS_REPLACEMENT_KEY \
        "$replacement_kms_key_file" "$replacement_kms_key_ref_file"
    replacement_kms_key_file=$operator_kek_key_file
    replacement_kms_key_ref_file=$operator_kek_ref_file
fi

# Resolves a pgbackrest.conf the operator holds outside the project runtime
# and points the pitr-path one-shot at it.
resolve_pitr_path_config() {
    resolve_operator_file "$1" "$2" "$3 repository configuration"
    paths_overlap "$operator_file" "$pitr_config_dir" && {
        echo "compose: the $3 repository configuration must be held outside the project runtime" >&2
        exit 78
    }
    require_private_file "$operator_file" "pgbackrest-$3-configuration"
    export SYNVEDA_PITR_PATH_CONFIG_FILE=$operator_file
}

# A ceremony moves the repository only to a replacement configuration the
# operator holds apart from the project.
replacement_config_file=
if [ "$action" = pitr-seal ] && [ -n "${SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE:-}" ]; then
    [ "$pitr_enabled" = true ] || {
        echo "compose: SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE moves a PITR source's repository; set SYNVEDA_PITR_ENABLED=true" >&2
        exit 78
    }
    resolve_pitr_path_config "$SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE" SYNVEDA_PITR_REPLACEMENT_CONFIG_FILE replacement
    replacement_config_file=$operator_file
fi
if [ -n "$pitr_verify_config_file" ]; then
    resolve_pitr_path_config "$pitr_verify_config_file" SYNVEDA_PITR_VERIFY_CONFIG_FILE superseded
    pitr_verify_config_file=$operator_file
fi
# Expiry reaches each superseded path that still keeps its configuration
# through pitr-path, staging one path's copy at a time; the planner checks
# each record before any is used.
pitr_expire_reaches_superseded=false
if [ "$action" = pitr-expire ]; then
    for pitr_kept_config in "$pitr_superseded_root"/*/pgbackrest.conf; do
        [ -f "$pitr_kept_config" ] || continue
        pitr_expire_reaches_superseded=true
        export SYNVEDA_PITR_PATH_CONFIG_FILE=$pitr_kept_config
        break
    done
fi

tenant_archive_dir=
tenant_archive_url_file=
if [ "$tenant_service" = tenant-archive ]; then
    tenant_archive_dir=${SYNVEDA_TENANT_ARCHIVE_DIR:-}
    tenant_archive_url_file=${SYNVEDA_TENANT_ARCHIVE_DATABASE_URL_FILE:-}
    case "$tenant_archive_dir:$tenant_archive_url_file" in
        /*:/*) ;;
        *)
            echo "compose: tenant archive requires absolute SYNVEDA_TENANT_ARCHIVE_DIR and SYNVEDA_TENANT_ARCHIVE_DATABASE_URL_FILE" >&2
            exit 64
            ;;
    esac
    for tenant_archive_input in "$tenant_archive_dir" "$tenant_archive_url_file"; do
        paths_overlap "$tenant_archive_input" "$repo_root" && {
            echo "compose: keep tenant archives and the administrator URL outside the repository" >&2
            exit 78
        }
        paths_overlap "$tenant_archive_input" "$secret_dir" && {
            echo "compose: keep tenant archives and the administrator URL apart from the project secrets" >&2
            exit 78
        }
    done
    require_private_directory "$tenant_archive_dir" tenant-archive
    require_private_file "$tenant_archive_url_file" tenant-archive-database-url
fi

if [ -n "$pitr_source_project" ]; then
    pitr_custody_root=$(canonical_pitr_root \
        "$pitr_custody_root" "$default_pitr_custody_root" pitr-custody pitr-seal)
    if [ -n "$custody_generation" ]; then
        pitr_custody_dir=$pitr_custody_root/$custody_generation
    fi
    if [ "$action" = pitr-mark ] || \
        { [ "$action" = pitr-restore ] && [ "$pitr_target" != latest ]; }; then
        pitr_mark_root=$(canonical_pitr_root \
            "$pitr_mark_root" "$default_pitr_mark_root" pitr-mark pitr-mark)
    fi
    paths_overlap "$pitr_custody_root" "$pitr_mark_root" && {
        echo "compose: PITR custody and mark roots must not overlap" >&2
        exit 78
    }
    for recovery_root in "$pitr_custody_root" "$pitr_mark_root"; do
        case "$recovery_root" in
            "$repo_root"|"$repo_root"/*)
                case "$recovery_root" in
                    "$compose_dir/backups"/*) ;;
                    *)
                        echo "compose: canonical recovery roots inside the repository must use deploy/compose/backups" >&2
                        exit 78
                        ;;
                esac
                ;;
        esac
        for protected_path in "$secret_dir" "$issuer_parent" \
            "$database_authority_dir" "$keycloak_public_gate_dir"; do
            [ -n "$protected_path" ] || continue
            paths_overlap "$recovery_root" "$protected_path" || continue
            echo "compose: recovery roots must not overlap active project inputs" >&2
            exit 78
        done
    done
    if [ -n "$custody_key_file" ]; then
        require_private_file "$custody_key_file" recovery-custody-key
        custody_key_parent=$(CDPATH= cd "$(dirname "$custody_key_file")" && pwd -P)
        custody_key_file=$custody_key_parent/$(basename "$custody_key_file")
        for protected_path in "$secret_dir" "$issuer_parent" "$pitr_custody_root" \
            "$pitr_mark_root" "$repo_root"; do
            paths_overlap "$custody_key_file" "$protected_path" || continue
            echo "compose: the recovery custodian key must be held apart from project inputs and recovery sets" >&2
            exit 78
        done
    fi
fi

if [ "$action" = restore-smoke ]; then
    run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/recovery-set.mjs" verify \
        --database-dir "$database_backup_dir" \
        --secrets-dir "$recovery_secrets_dir" \
        --project "$recovery_source_project" \
        --backup-id "$backup_id" \
        --tenant-id "$bootstrap_tenant_id" \
        --postgres-image "${SYNVEDA_POSTGRES_IMAGE:-synveda/postgres:17.11-dev}"
fi

# Replaces one private project file whole, by rename from a verified copy beside it.
install_private_file() {
    private_install_source=$1
    private_install_target=$2
    private_install_name=$(basename "$private_install_target")
    require_private_file "$private_install_source" "source_$private_install_name"
    require_private_file "$private_install_target" "target_$private_install_name"
    private_install_temp=$(mktemp \
        "$(dirname "$private_install_target")/.install-${private_install_name}.XXXXXX") || {
        echo "compose: project file $private_install_name could not be staged" >&2
        exit 70
    }
    chmod 600 "$private_install_temp"
    cp "$private_install_source" "$private_install_temp" || {
        echo "compose: project file $private_install_name could not be staged" >&2
        exit 70
    }
    chmod 600 "$private_install_temp"
    require_private_file "$private_install_temp" "staged_$private_install_name"
    cmp -s -- "$private_install_source" "$private_install_temp" || {
        echo "compose: project file $private_install_name copy did not verify" >&2
        exit 70
    }
    # The copy and the rename reach stable storage before a later step, such
    # as publishing a successor custody generation, relies on them.
    sync_path "$private_install_temp" "$private_install_name"
    mv -f -- "$private_install_temp" "$private_install_target" || {
        echo "compose: project file $private_install_name could not be installed" >&2
        exit 70
    }
    private_install_temp=
    sync_path "$(dirname "$private_install_target")" "$private_install_name"
    require_private_file "$private_install_target" "installed_$private_install_name"
}

# Flushes one file or directory of the named project file to stable storage.
sync_path() {
    run_bounded 30 "$node_runner" -e \
        'const fs = require("node:fs"); const fd = fs.openSync(process.argv[1], "r"); fs.fsyncSync(fd); fs.closeSync(fd);' \
        "$1" || {
        echo "compose: project file $2 could not be synced" >&2
        exit 70
    }
}

# Replaces one project secret by a verified copy renamed over it whole.
install_project_secret() {
    install_private_file "$2" "$secret_dir/$1"
}

for name in synveda_migrator_database_url synveda_gateway_database_url \
    synveda_worker_database_url synveda_kms_key synveda_kms_key_ref; do
    require_private_file "$secret_dir/$name" "$name"
done
if [ "$postgres_mode" = bundled ]; then
    require_private_file "$secret_dir/postgres_owner_password" postgres_owner_password
    require_private_file "$secret_dir/synveda_migrator_password" synveda_migrator_password
    require_private_file "$secret_dir/synveda_gateway_password" synveda_gateway_password
    require_private_file "$secret_dir/synveda_worker_password" synveda_worker_password
fi
if [ "$postgres_mode" = external ]; then
    require_private_file "$secret_dir/postgres_root_ca" postgres_root_ca
fi
if [ "$oidc_mode" = bundled ]; then
    require_private_file "$secret_dir/postgres_owner_password" postgres_owner_password
    require_private_file "$secret_dir/keycloak_database_password" keycloak_database_password
    require_private_file "$secret_dir/keycloak_admin_username" keycloak_admin_username
    require_private_file "$secret_dir/keycloak_admin_password" keycloak_admin_password
    require_private_file "$secret_dir/keycloak_convergence_admin_password" \
        keycloak_convergence_admin_password
    if [ "$demo_profile" = true ]; then
        require_private_file "$secret_dir/keycloak_demo_admin_password" \
            keycloak_demo_admin_password
        require_private_file "$secret_dir/keycloak_demo_approver_password" \
            keycloak_demo_approver_password
        require_private_file "$secret_dir/keycloak_demo_member_password" \
            keycloak_demo_member_password
        require_private_file "$secret_dir/keycloak_demo_viewer_password" \
            keycloak_demo_viewer_password
    fi
fi
if [ "$apalis_profile" = true ]; then
    require_private_file "$secret_dir/apalis_owner_password" apalis_owner_password
    require_private_file "$secret_dir/apalis_runtime_password" apalis_runtime_password
fi
if [ "$runtime" = reference ]; then
    require_private_file "$secret_dir/tls_cert" tls_cert
    require_private_file "$secret_dir/tls_key" tls_key
    case "$action" in
        config|up|acceptance|backup|pitr-seal|pitr-backup|pitr-mark|pitr-restore|pitr-verify|pitr-expire|restore-smoke|upgrade-smoke|smoke|restart-gateway)
            set_remaining_lifecycle_seconds
            set -- "$script_dir/check-tls-inputs.mjs" \
                --cert-file "$secret_dir/tls_cert" \
                --key-file "$secret_dir/tls_key" \
                --oidc "$oidc_mode" --app-host "$app_host" \
                --valid-for-seconds "$lifecycle_remaining"
            if [ "$oidc_mode" = bundled ]; then
                set -- "$@" --auth-host "$auth_host"
            fi
            run_bounded "$lifecycle_timeout" "$node_runner" "$@"
            ;;
    esac
fi
require_private_file "$issuer_file" issuer_configuration

if [ "$action" = restore-smoke ] || [ "$action" = pitr-restore ]; then
    restore_wrong_key_file=$(mktemp "$lifecycle_temp_root/synveda-restore-wrong-key.XXXXXX") || {
        echo "compose: wrong-key verification input could not be created" >&2
        exit 70
    }
    chmod 600 "$restore_wrong_key_file"
    while :; do
        openssl rand -hex 32 > "$restore_wrong_key_file" || {
            echo "compose: wrong-key verification input could not be created" >&2
            exit 70
        }
        cmp -s -- "$restore_wrong_key_file" "$secret_dir/synveda_kms_key" || break
    done
    require_private_file "$restore_wrong_key_file" wrong_recovery_kms_key
fi

[ ! -L "$database_roles_file" ] && [ -f "$database_roles_file" ] || {
    echo "compose: database role contract file is missing or is a symlink" >&2
    exit 78
}
database_roles_bytes=$(size_of "$database_roles_file") || {
    echo "compose: database role contract size cannot be inspected" >&2
    exit 78
}
case "$database_roles_bytes" in
    ''|*[!0-9]*)
        echo "compose: database role contract size cannot be inspected" >&2
        exit 78
        ;;
esac
[ "$database_roles_bytes" -gt 0 ] && [ "$database_roles_bytes" -le 4096 ] || {
    echo "compose: database role contract must contain 1 through 4096 bytes" >&2
    exit 78
}
database_roles_parent=$(CDPATH= cd "$(dirname "$database_roles_file")" && pwd -P)
database_roles_file=$database_roles_parent/$(basename "$database_roles_file")

path_is_within() {
    candidate=$1
    directory=$2
    [ "$candidate" = "$directory" ] || case "$candidate" in
        "$directory"/*) return 0 ;;
        *) return 1 ;;
    esac
}
reject_directory_overlap() {
    first=$1
    second=$2
    label=$3
    if path_is_within "$first" "$second" || path_is_within "$second" "$first"; then
        echo "compose: $label directories must not overlap" >&2
        exit 78
    fi
}
reject_file_in_directory() {
    file=$1
    directory=$2
    label=$3
    if path_is_within "$file" "$directory"; then
        echo "compose: $label file must not be inside runtime authority state" >&2
        exit 78
    fi
}
if [ "$oidc_mode" = bundled ]; then
    reject_directory_overlap "$secret_dir" "$database_authority_dir" \
        secret-and-database-authority
    reject_directory_overlap "$secret_dir" "$keycloak_public_gate_dir" \
        secret-and-keycloak-public-gate
    reject_directory_overlap "$database_authority_dir" "$keycloak_public_gate_dir" \
        database-authority-and-keycloak-public-gate
    for state_directory in "$database_authority_dir" "$keycloak_public_gate_dir"; do
        reject_file_in_directory "$issuer_file" "$state_directory" issuer-configuration
        reject_file_in_directory "$database_roles_file" "$state_directory" database-role-contract
    done
fi
reject_file_in_directory "$issuer_file" "$secret_dir" issuer-configuration
reject_file_in_directory "$database_roles_file" "$secret_dir" database-role-contract

if [ "$oidc_mode" = bundled ]; then
    oidc_issuer=$public_auth_url/realms/synveda
else
    oidc_issuer=${SYNVEDA_OIDC_ISSUER:-}
    case "$oidc_issuer" in
        http://*|https://*) ;;
        *)
            echo "compose: external OIDC requires an absolute SYNVEDA_OIDC_ISSUER" >&2
            exit 64
            ;;
    esac
    case "$oidc_issuer" in
        *'@'*|*'?'*|*'#'*|*[[:space:]]*)
            echo "compose: SYNVEDA_OIDC_ISSUER must not contain credentials, whitespace, a query or a fragment" >&2
            exit 64
            ;;
    esac
    if [ "$runtime" = reference ]; then
        case "$oidc_issuer" in
            https://*) ;;
            *) echo "compose: reference external OIDC requires HTTPS" >&2; exit 64 ;;
        esac
    fi
fi
issuer_bytes=$(size_of "$issuer_file") || {
    echo "compose: issuer configuration size cannot be inspected" >&2
    exit 78
}
case "$issuer_bytes" in
    ''|*[!0-9]*)
        echo "compose: issuer configuration size cannot be inspected" >&2
        exit 78
        ;;
esac
[ "$issuer_bytes" -le 1048576 ] || {
    echo "compose: issuer configuration exceeds the 1048576 byte startup bound" >&2
    exit 78
}

postgres_bootstrap_url_set=${SYNVEDA_POSTGRES_BOOTSTRAP_URL+x}
database_expected_host=
database_expected_port=
database_expected_name=
if [ "$postgres_mode" = bundled ]; then
    [ -z "${postgres_bootstrap_url_set:-}" ] || {
        echo "compose: SYNVEDA_POSTGRES_BOOTSTRAP_URL is not accepted with bundled PostgreSQL" >&2
        exit 64
    }
    postgres_bootstrap_url=postgresql://synveda_owner@postgres:5432/postgres
    postgres_bundled_cluster=true
    database_expected_host=postgres
    database_expected_port=5432
    database_expected_name=synveda
elif [ "$oidc_mode" = bundled ]; then
    postgres_bootstrap_url=${SYNVEDA_POSTGRES_BOOTSTRAP_URL:-}
    case "$postgres_bootstrap_url" in
        postgres://*|postgresql://*) ;;
        *)
            echo "compose: external PostgreSQL with bundled Keycloak requires SYNVEDA_POSTGRES_BOOTSTRAP_URL" >&2
            exit 64
            ;;
    esac
    case "$postgres_bootstrap_url" in
        *'?'*|*'#'*|*[![:print:]]*|*' '*)
            echo "compose: SYNVEDA_POSTGRES_BOOTSTRAP_URL must contain no query, fragment or whitespace" >&2
            exit 64
            ;;
    esac
    pg_location=${postgres_bootstrap_url#*://}
    pg_authority=${pg_location%%/*}
    pg_database=${pg_location#*/}
    [ "$pg_authority" != "$pg_location" ] && [ -n "$pg_database" ] && \
        [ "$pg_database" = "${pg_database##*/}" ] || {
        echo "compose: SYNVEDA_POSTGRES_BOOTSTRAP_URL must identify one database" >&2
        exit 64
    }
    case "$pg_authority" in
        *@*)
            pg_user=${pg_authority%%@*}
            pg_endpoint=${pg_authority#*@}
            ;;
        *)
            echo "compose: SYNVEDA_POSTGRES_BOOTSTRAP_URL must name a login without a password" >&2
            exit 64
            ;;
    esac
    case "$pg_user" in
        ''|*:*|*'@'*|*[!A-Za-z0-9_-]*)
            echo "compose: SYNVEDA_POSTGRES_BOOTSTRAP_URL must name a login without a password" >&2
            exit 64
            ;;
    esac
    pg_host=${pg_endpoint%:*}
    pg_port=${pg_endpoint##*:}
    [ "$pg_host" != "$pg_endpoint" ] && valid_host "$pg_host" && \
    valid_runtime_id "$pg_port" && [ "$pg_port" -le 65535 ] || {
        echo "compose: SYNVEDA_POSTGRES_BOOTSTRAP_URL must identify one canonical DNS host and port" >&2
        exit 64
    }
    postgres_bundled_cluster=false
    database_expected_host=$pg_host
    database_expected_port=$pg_port
    database_expected_name=synveda
else
    [ -z "${postgres_bootstrap_url_set:-}" ] || {
        echo "compose: SYNVEDA_POSTGRES_BOOTSTRAP_URL is not accepted without a bundled database bootstrap" >&2
        exit 64
    }
    postgres_bootstrap_url=
    postgres_bundled_cluster=false
    database_expected_host=${SYNVEDA_DATABASE_EXPECTED_HOST:-}
    database_expected_port=${SYNVEDA_DATABASE_EXPECTED_PORT:-}
    database_expected_name=${SYNVEDA_DATABASE_EXPECTED_NAME:-}
    valid_host "$database_expected_host" && \
        valid_runtime_id "$database_expected_port" && \
        [ "$database_expected_port" -le 65535 ] || {
        echo "compose: external PostgreSQL requires a canonical SYNVEDA_DATABASE_EXPECTED_HOST and SYNVEDA_DATABASE_EXPECTED_PORT" >&2
        exit 64
    }
    case "$database_expected_name" in
        [a-z]*)
            case "$database_expected_name" in
                *[!a-z0-9_]*)
                    echo "compose: SYNVEDA_DATABASE_EXPECTED_NAME must be a canonical PostgreSQL database name" >&2
                    exit 64
                    ;;
            esac
            [ "${#database_expected_name}" -le 63 ] || {
                echo "compose: SYNVEDA_DATABASE_EXPECTED_NAME must be a canonical PostgreSQL database name" >&2
                exit 64
            }
            ;;
        *)
            echo "compose: SYNVEDA_DATABASE_EXPECTED_NAME must be a canonical PostgreSQL database name" >&2
            exit 64
            ;;
    esac
fi

product_image=${SYNVEDA_PRODUCT_IMAGE:-synveda/product:dev}
candidate_product_image=
starting_product_image_set=${SYNVEDA_PRODUCT_STARTING_IMAGE+x}
if [ "$action" = upgrade-smoke ]; then
    candidate_product_image=$product_image
    starting_product_image=${SYNVEDA_PRODUCT_STARTING_IMAGE:-}
    product_image=$starting_product_image
elif [ -n "${starting_product_image_set:-}" ]; then
    echo "compose: SYNVEDA_PRODUCT_STARTING_IMAGE is accepted only for upgrade smoke" >&2
    exit 64
fi
postgres_image=${SYNVEDA_POSTGRES_IMAGE:-synveda/postgres:17.11-dev}
keycloak_image=${SYNVEDA_KEYCLOAK_IMAGE:-synveda/keycloak:26.7.2-dev}
caddy_image=${SYNVEDA_CADDY_IMAGE:-synveda/proxy:2.11.4-dev}
otel_image=${SYNVEDA_OTEL_COLLECTOR_IMAGE:-otel/opentelemetry-collector-contrib:0.159.0@sha256:1f2c54a30e713fac6b3ae77a1ec84010c2007e29ced8ec666214fc2f6739c1cc}
browser_image=${SYNVEDA_BROWSER_IMAGE:-synveda/browser-acceptance:1.62.1-dev}
prometheus_image=${SYNVEDA_PROMETHEUS_IMAGE:-prom/prometheus:v3.13.3-distroless@sha256:2e9a8ad75536755572d703e645fcc39c8104d9f0215d49d613db35194b0d8bc2}
valid_image_reference() {
    case "$1" in
        ''|*[!A-Za-z0-9_./:@+-]*) return 1 ;;
    esac
}
digest_image() {
    candidate=$1
    valid_image_reference "$candidate" || return 1
    case "$candidate" in *@sha256:*) ;; *) return 1 ;; esac
    digest=${candidate##*@sha256:}
    repository=${candidate%@sha256:*}
    [ -n "$repository" ] && [ "${#digest}" -eq 64 ] || return 1
    case "$repository" in *@*) return 1 ;; esac
    case "$digest" in
        *[!0-9a-f]*) return 1 ;;
    esac
}
for image_reference in "$product_image" "$postgres_image" "$keycloak_image" \
    "$caddy_image" "$otel_image"; do
    valid_image_reference "$image_reference" || {
        echo "compose: image references must use the closed OCI reference character set" >&2
        exit 64
    }
done
if [ "$action" = upgrade-smoke ]; then
    valid_image_reference "$candidate_product_image" || {
        echo "compose: candidate product image must use the closed OCI reference character set" >&2
        exit 64
    }
    [ "$candidate_product_image" != "$product_image" ] || {
        echo "compose: starting and candidate product image references must differ" >&2
        exit 64
    }
fi
if [ "$observability_profile" = true ]; then
    valid_image_reference "$prometheus_image" || {
        echo "compose: Prometheus image must use the closed OCI reference character set" >&2
        exit 64
    }
fi
if [ "$browser_acceptance_profile" = true ]; then
    valid_image_reference "$browser_image" || {
        echo "compose: browser acceptance image must use the closed OCI reference character set" >&2
        exit 64
    }
    browser_seccomp_profile=$compose_dir/browser/seccomp_profile.json
    [ ! -L "$browser_seccomp_profile" ] && [ -f "$browser_seccomp_profile" ] || {
        echo "compose: reviewed browser seccomp profile was unavailable" >&2
        exit 78
    }
    browser_seccomp_parent=$(CDPATH= cd "$(dirname "$browser_seccomp_profile")" && pwd -P) || {
        echo "compose: reviewed browser seccomp profile was unavailable" >&2
        exit 78
    }
    browser_seccomp_profile=$browser_seccomp_parent/$(basename "$browser_seccomp_profile")
    run_bounded 30 "$node_runner" "$script_dir/check-browser-seccomp.mjs" \
        --profile "$browser_seccomp_profile"
fi
if [ "$runtime" = reference ]; then
    digest_image "$product_image" || {
        echo "compose: reference product image must use an OCI sha256 digest" >&2
        exit 64
    }
    if [ "$action" = upgrade-smoke ]; then
        digest_image "$candidate_product_image" || {
            echo "compose: candidate product image must use an OCI sha256 digest" >&2
            exit 64
        }
    fi
    if [ "$postgres_mode" = bundled ] || [ "$oidc_mode" = bundled ]; then
        digest_image "$postgres_image" || {
            echo "compose: reference PostgreSQL server/client image must use an OCI sha256 digest" >&2
            exit 64
        }
    fi
    if [ "$oidc_mode" = bundled ]; then
        digest_image "$keycloak_image" || {
            echo "compose: reference Keycloak image must use an OCI sha256 digest" >&2
            exit 64
        }
    fi
    digest_image "$caddy_image" || {
        echo "compose: reference proxy image must use an OCI sha256 digest" >&2
        exit 64
    }
    if [ "$browser_acceptance_profile" = true ]; then
        digest_image "$browser_image" || {
            echo "compose: reference browser acceptance image must use an OCI sha256 digest" >&2
            exit 64
        }
    fi
fi
digest_image "$otel_image" || {
    echo "compose: Collector image must use an OCI sha256 digest" >&2
    exit 64
}
if [ "$observability_profile" = true ]; then
    digest_image "$prometheus_image" || {
        echo "compose: Prometheus image must use an OCI sha256 digest" >&2
        exit 64
    }
    prometheus_port=${SYNVEDA_PROMETHEUS_PORT:-9090}
    valid_runtime_id "$prometheus_port" && [ "$prometheus_port" -ge 1024 ] && \
        [ "$prometheus_port" -le 65535 ] && [ "$prometheus_port" -ne "$public_port" ] || {
        echo "compose: SYNVEDA_PROMETHEUS_PORT must be a canonical integer from 1024 through 65535 distinct from the public port" >&2
        exit 64
    }
else
    prometheus_port=
fi
keycloak_database_url=
keycloak_database_url_set=${SYNVEDA_KEYCLOAK_DATABASE_URL+x}
if [ "$oidc_mode" = bundled ]; then
    if [ "$postgres_mode" = bundled ]; then
        [ -z "${keycloak_database_url_set:-}" ] || {
            echo "compose: SYNVEDA_KEYCLOAK_DATABASE_URL is not accepted with bundled PostgreSQL" >&2
            exit 64
        }
        keycloak_database_url=jdbc:postgresql://postgres:5432/keycloak
    else
        keycloak_database_url=${SYNVEDA_KEYCLOAK_DATABASE_URL:-}
        case "$keycloak_database_url" in
            jdbc:postgresql://*/*) ;;
            *)
                echo "compose: external PostgreSQL with bundled Keycloak requires SYNVEDA_KEYCLOAK_DATABASE_URL" >&2
                exit 64
                ;;
        esac
        case "$keycloak_database_url" in
            *@*|*'?'*|*'#'*)
                echo "compose: SYNVEDA_KEYCLOAK_DATABASE_URL must be credential-free and contain no query or fragment" >&2
                exit 64
                ;;
        esac
        jdbc_location=${keycloak_database_url#jdbc:postgresql://}
        jdbc_host_port=${jdbc_location%%/*}
        jdbc_database=${jdbc_location#*/}
        [ "$jdbc_host_port" != "$jdbc_location" ] && \
            [ -n "$jdbc_database" ] && [ "$jdbc_database" = "${jdbc_database##*/}" ] || {
            echo "compose: SYNVEDA_KEYCLOAK_DATABASE_URL must identify one host, port and database" >&2
            exit 64
        }
        jdbc_host=${jdbc_host_port%:*}
        jdbc_port=${jdbc_host_port##*:}
        jdbc_database_valid=true
        case "$jdbc_database" in
            [A-Za-z0-9_]*) ;;
            *) jdbc_database_valid=false ;;
        esac
        case "$jdbc_database" in
            *[!A-Za-z0-9_-]*) jdbc_database_valid=false ;;
            *) ;;
        esac
        [ "$jdbc_host" != "$jdbc_host_port" ] && valid_host "$jdbc_host" && \
            valid_runtime_id "$jdbc_port" && [ "$jdbc_port" -le 65535 ] && \
            [ "${#jdbc_database}" -le 63 ] && [ "$jdbc_database_valid" = true ] || {
            echo "compose: SYNVEDA_KEYCLOAK_DATABASE_URL must identify one canonical DNS host, port and database" >&2
            exit 64
        }
        [ "$pg_database" = postgres ] && [ "$jdbc_database" = keycloak ] && \
            [ "$pg_host" = "$jdbc_host" ] && [ "$pg_port" = "$jdbc_port" ] || {
            echo "compose: Keycloak bootstrap and JDBC settings must use one endpoint, with postgres and keycloak databases" >&2
            exit 64
        }
    fi
else
    [ -z "${keycloak_database_url_set:-}" ] || {
        echo "compose: SYNVEDA_KEYCLOAK_DATABASE_URL is not accepted with external OIDC" >&2
        exit 64
    }
fi

capture_bounded_output 30 "$docker_bin" compose version --short || {
    compose_version_status=$?
    propagate_bounded_failure "$compose_version_status"
    echo "compose: Docker Compose is required" >&2
    exit 69
}
compose_version=$bounded_output
version_numbers=$(printf '%s\n' "$compose_version" | sed -E 's/^[^0-9]*([0-9]+)\.([0-9]+)\.([0-9]+).*/\1 \2 \3/')
set -- $version_numbers
[ "$#" -eq 3 ] || {
    echo "compose: could not parse Docker Compose version" >&2
    exit 69
}
if [ "$1" -lt 2 ] || \
    { [ "$1" -eq 2 ] && [ "$2" -lt 33 ]; } || \
    { [ "$1" -eq 2 ] && [ "$2" -eq 33 ] && [ "$3" -lt 1 ]; }; then
    echo "compose: Docker Compose 2.33.1 or newer is required" >&2
    exit 69
fi

export SYNVEDA_COMPOSE_RUNTIME=$runtime
export SYNVEDA_POSTGRES_MODE=$postgres_mode
export SYNVEDA_OIDC_MODE=$oidc_mode
export SYNVEDA_OTLP_MODE=$otlp_mode
export SYNVEDA_RUNTIME_UID=$runtime_uid
export SYNVEDA_RUNTIME_GID=$runtime_gid
export SYNVEDA_COMPOSE_RESTART_POLICY=$restart_policy
export SYNVEDA_APP_HOST=$app_host
export SYNVEDA_PUBLIC_SCHEME=$public_scheme
export SYNVEDA_PUBLIC_PORT=$public_port
export SYNVEDA_PUBLIC_APP_URL=$public_app_url
if [ "$oidc_mode" = bundled ]; then
    export SYNVEDA_AUTH_HOST=$auth_host
    export SYNVEDA_PUBLIC_AUTH_URL=$public_auth_url
else
    unset SYNVEDA_AUTH_HOST SYNVEDA_PUBLIC_AUTH_URL
fi
export SYNVEDA_INSECURE_DEVELOPMENT_HTTP=$insecure_development_http
export SYNVEDA_OIDC_ISSUER=$oidc_issuer
export SYNVEDA_BOOTSTRAP_TENANT_ID=$bootstrap_tenant_id
export SYNVEDA_BOOTSTRAP_TENANT_SLUG=$bootstrap_tenant_slug
export SYNVEDA_BOOTSTRAP_TENANT_NAME=$bootstrap_tenant_name
export SYNVEDA_POSTGRES_BOOTSTRAP_URL=$postgres_bootstrap_url
export SYNVEDA_POSTGRES_BUNDLED_CLUSTER=$postgres_bundled_cluster
export SYNVEDA_DATABASE_EXPECTED_HOST=$database_expected_host
export SYNVEDA_DATABASE_EXPECTED_PORT=$database_expected_port
export SYNVEDA_DATABASE_EXPECTED_NAME=$database_expected_name
export SYNVEDA_DEV_HTTP_PORT=$public_port
export SYNVEDA_PROXY_HTTP_PORT=$proxy_http_port
export SYNVEDA_PROXY_HTTPS_PORT=$proxy_https_port
export SYNVEDA_RENDER_PUBLIC_EDGE_SUBNET=$public_edge_subnet
export SYNVEDA_RENDER_PUBLIC_EDGE_GATEWAY=$public_edge_gateway
export SYNVEDA_RENDER_APP_BACKEND_SUBNET=$app_backend_subnet
export SYNVEDA_RENDER_APP_BACKEND_GATEWAY=$app_backend_gateway
export SYNVEDA_RENDER_DATA_SUBNET=$synveda_data_subnet
export SYNVEDA_RENDER_DATA_GATEWAY=$synveda_data_gateway
export SYNVEDA_RENDER_KEYCLOAK_DATA_SUBNET=$keycloak_data_subnet
export SYNVEDA_RENDER_KEYCLOAK_DATA_GATEWAY=$keycloak_data_gateway
export SYNVEDA_RENDER_KEYCLOAK_MANAGEMENT_SUBNET=$keycloak_management_subnet
export SYNVEDA_RENDER_KEYCLOAK_MANAGEMENT_GATEWAY=$keycloak_management_gateway
export SYNVEDA_RENDER_IDENTITY_SUBNET=$identity_subnet
export SYNVEDA_RENDER_IDENTITY_GATEWAY=$identity_gateway
export SYNVEDA_RENDER_IDENTITY_DYNAMIC_RANGE=$identity_dynamic_range
export SYNVEDA_RENDER_PROXY_IDENTITY_ADDRESS=$proxy_identity_address
export SYNVEDA_RENDER_TELEMETRY_SUBNET=$telemetry_subnet
export SYNVEDA_RENDER_TELEMETRY_GATEWAY=$telemetry_gateway
export SYNVEDA_RENDER_APPLICATION_EGRESS_SUBNET=$application_egress_subnet
export SYNVEDA_RENDER_APPLICATION_EGRESS_GATEWAY=$application_egress_gateway
export SYNVEDA_RENDER_IDENTITY_EGRESS_SUBNET=$identity_egress_subnet
export SYNVEDA_RENDER_IDENTITY_EGRESS_GATEWAY=$identity_egress_gateway
export SYNVEDA_RENDER_TELEMETRY_EGRESS_SUBNET=$telemetry_egress_subnet
export SYNVEDA_RENDER_TELEMETRY_EGRESS_GATEWAY=$telemetry_egress_gateway
case "$otlp_mode:$observability_profile" in
    discard:false) otel_collector_config=$compose_dir/configs/otel/collector.yaml ;;
    discard:true) otel_collector_config=$compose_dir/configs/otel/collector.observability.yaml ;;
    external:false) otel_collector_config=$compose_dir/configs/otel/collector.external.yaml ;;
    external:true) otel_collector_config=$compose_dir/configs/otel/collector.external.observability.yaml ;;
esac
export SYNVEDA_RENDER_OTEL_COLLECTOR_CONFIG=$otel_collector_config
if [ "$otlp_mode" = external ]; then
    export SYNVEDA_OTLP_EXPORT_ENDPOINT=$otlp_export_endpoint
else
    unset SYNVEDA_OTLP_EXPORT_ENDPOINT
fi
export SYNVEDA_CADDY_APP_CONFIG=$caddy_app_config
export SYNVEDA_CADDY_IDENTITY_CONFIG=$caddy_identity_config
export SYNVEDA_SECRETS_DIR=$secret_dir
if [ "$pitr_enabled" = true ]; then
    export SYNVEDA_PITR_CONFIG_FILE=$pitr_config_file
    if [ "$pitr_ca_enabled" = true ]; then
        export SYNVEDA_PITR_CA_FILE=$pitr_ca_file
    else
        unset SYNVEDA_PITR_CA_FILE
    fi
else
    unset SYNVEDA_PITR_CONFIG_FILE SYNVEDA_PITR_CA_FILE
fi
export SYNVEDA_OIDC_DIRECTORY_SECRETS_DIR=$oidc_directory_secret_dir
export SYNVEDA_OIDC_ISSUERS_FILE=$issuer_file
export SYNVEDA_DATABASE_ROLES_FILE=$database_roles_file
export SYNVEDA_DATABASE_AUTHORITY_DIR=$database_authority_dir
export SYNVEDA_KEYCLOAK_PUBLIC_GATE_DIR=$keycloak_public_gate_dir
export SYNVEDA_PRODUCT_IMAGE=$product_image
export SYNVEDA_POSTGRES_IMAGE=$postgres_image
export SYNVEDA_KEYCLOAK_IMAGE=$keycloak_image
export SYNVEDA_KEYCLOAK_DATABASE_URL=$keycloak_database_url
export SYNVEDA_KEYCLOAK_SSL_REQUIRED=$keycloak_ssl_required
export SYNVEDA_CADDY_IMAGE=$caddy_image
export SYNVEDA_OTEL_COLLECTOR_IMAGE=$otel_image
if [ "$observability_profile" = true ]; then
    export SYNVEDA_PROMETHEUS_IMAGE=$prometheus_image
    export SYNVEDA_PROMETHEUS_PORT=$prometheus_port
else
    unset SYNVEDA_PROMETHEUS_IMAGE SYNVEDA_PROMETHEUS_PORT
fi
if [ "$browser_acceptance_profile" = true ]; then
    export SYNVEDA_BROWSER_IMAGE=$browser_image
    export SYNVEDA_BROWSER_SECCOMP_PROFILE=$browser_seccomp_profile
else
    unset SYNVEDA_BROWSER_IMAGE SYNVEDA_BROWSER_SECCOMP_PROFILE
fi
if [ "$action" = backup ]; then
    export SYNVEDA_BACKUP_PROJECT=$project
    export SYNVEDA_BACKUP_ID=$backup_id
    # The recovery service is profile-gated and absent from the source asset
    # inventory. Give Compose a closed placeholder until the real fresh stage
    # is created immediately before the one-shot runs.
    export SYNVEDA_BACKUP_STAGING_DIR=$database_backup_dir
else
    unset SYNVEDA_BACKUP_PROJECT
fi
if [ "$action" = restore-smoke ]; then
    export SYNVEDA_RESTORE_DATABASE_DIR=$database_backup_dir
    export SYNVEDA_RESTORE_WRONG_KMS_KEY_FILE=$restore_wrong_key_file
elif [ "$action" = pitr-restore ]; then
    unset SYNVEDA_RESTORE_DATABASE_DIR
    export SYNVEDA_RESTORE_WRONG_KMS_KEY_FILE=$restore_wrong_key_file
else
    unset SYNVEDA_RESTORE_DATABASE_DIR SYNVEDA_RESTORE_WRONG_KMS_KEY_FILE
fi
if [ "$action" = kek-rewrap ]; then
    export SYNVEDA_KMS_PREVIOUS_KEY_FILE=$previous_kms_key_file
    export SYNVEDA_KMS_PREVIOUS_KEY_REF_FILE=$previous_kms_key_ref_file
    export SYNVEDA_KMS_REPLACEMENT_KEY_FILE=$secret_dir/synveda_kms_key
    export SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE=$secret_dir/synveda_kms_key_ref
elif [ -n "$replacement_kms_key_file" ]; then
    # A ceremony rewraps from the installed KEK and installs the replacement
    # only afterwards, so a rerun still holds the KEK the database names.
    export SYNVEDA_KMS_PREVIOUS_KEY_FILE=$secret_dir/synveda_kms_key
    export SYNVEDA_KMS_PREVIOUS_KEY_REF_FILE=$secret_dir/synveda_kms_key_ref
    export SYNVEDA_KMS_REPLACEMENT_KEY_FILE=$replacement_kms_key_file
    export SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE=$replacement_kms_key_ref_file
else
    unset SYNVEDA_KMS_PREVIOUS_KEY_FILE SYNVEDA_KMS_PREVIOUS_KEY_REF_FILE \
        SYNVEDA_KMS_REPLACEMENT_KEY_FILE SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE
fi
if [ "$tenant_service" = tenant-archive ]; then
    export SYNVEDA_TENANT_ARCHIVE_DIR=$tenant_archive_dir
    export SYNVEDA_TENANT_ARCHIVE_DATABASE_URL_FILE=$tenant_archive_url_file
else
    unset SYNVEDA_TENANT_ARCHIVE_DIR SYNVEDA_TENANT_ARCHIVE_DATABASE_URL_FILE
fi
unset SYNVEDA_CUSTODY_HEADER_DIR SYNVEDA_CUSTODY_ENTRIES_DIR \
    SYNVEDA_CUSTODY_OUTPUT_DIR SYNVEDA_CUSTODY_BUNDLE_DIR SYNVEDA_CUSTODY_OPENED_DIR
if [ -n "$custody_key_file" ]; then
    export SYNVEDA_RECOVERY_CUSTODY_KEY_FILE=$custody_key_file
    # The utilities are profile-gated; give Compose closed placeholders until
    # the private stages exist immediately before each one-shot runs.
    export SYNVEDA_CUSTODY_HEADER_DIR=$pitr_custody_dir
    export SYNVEDA_CUSTODY_ENTRIES_DIR=$pitr_custody_dir
    export SYNVEDA_CUSTODY_OUTPUT_DIR=$pitr_custody_dir
    export SYNVEDA_CUSTODY_BUNDLE_DIR=$pitr_custody_dir
    export SYNVEDA_CUSTODY_OPENED_DIR=$pitr_custody_dir
else
    unset SYNVEDA_RECOVERY_CUSTODY_KEY_FILE
fi

set -- compose --project-directory "$compose_dir" \
    --env-file "$compose_dir/.env.example" -p "$project" \
    -f "$compose_dir/compose.yaml" -f "$compose_dir/compose.$runtime_overlay.yaml"
if [ "$runtime" = development ] && [ "$postgres_mode" = bundled ]; then
    set -- "$@" -f "$compose_dir/compose.postgres.dev.yaml"
fi
if [ "$runtime" = development ] && [ "$pitr_enabled" = true ]; then
    set -- "$@" -f "$compose_dir/compose.postgres.pitr.dev.yaml"
fi
if [ "$runtime" = development ] && [ "$oidc_mode" = bundled ]; then
    set -- "$@" -f "$compose_dir/compose.keycloak.dev.yaml"
fi
if [ "$postgres_mode" = bundled ]; then
    set -- "$@" -f "$compose_dir/compose.postgres.yaml"
fi
if [ "$pitr_enabled" = true ]; then
    set -- "$@" -f "$compose_dir/compose.postgres.pitr.yaml"
    if [ "$pitr_ca_enabled" = true ]; then
        set -- "$@" -f "$compose_dir/compose.postgres.pitr.ca.yaml"
    fi
fi
if [ "$oidc_mode" = bundled ]; then
    set -- "$@" -f "$compose_dir/compose.keycloak.yaml"
fi
if [ "$postgres_mode" = bundled ] && [ "$oidc_mode" = bundled ]; then
    set -- "$@" -f "$compose_dir/compose.keycloak-postgres.yaml"
fi
if [ "$postgres_mode" = external ] && [ "$oidc_mode" = bundled ]; then
    set -- "$@" -f "$compose_dir/compose.keycloak-external-postgres.yaml"
fi
if [ "$postgres_mode" = external ]; then
    set -- "$@" -f "$compose_dir/compose.external-postgres.yaml"
fi
if [ "$postgres_mode" = external ] || [ "$oidc_mode" = external ]; then
    set -- "$@" -f "$compose_dir/compose.external.yaml"
fi
if [ "$otlp_mode" = external ]; then
    set -- "$@" -f "$compose_dir/compose.otlp-external.yaml"
fi
if [ "$demo_profile" = true ]; then
    set -- "$@" -f "$compose_dir/compose.demo.yaml"
fi
if [ "$browser_acceptance_profile" = true ]; then
    set -- "$@" -f "$compose_dir/compose.browser-acceptance.yaml"
    if [ "$runtime" = development ]; then
        set -- "$@" -f "$compose_dir/compose.browser-acceptance.dev.yaml"
    fi
fi
if [ "$observability_profile" = true ]; then
    set -- "$@" -f "$compose_dir/compose.observability.yaml"
fi
if [ "$apalis_profile" = true ]; then
    set -- "$@" -f "$compose_dir/compose.apalis.yaml"
    if [ "$runtime" = development ]; then
        set -- "$@" -f "$compose_dir/compose.apalis.dev.yaml"
    fi
fi
if [ "$action" = backup ]; then
    set -- "$@" -f "$compose_dir/compose.backup.yaml"
fi
if [ "$action" = restore-smoke ]; then
    set -- "$@" -f "$compose_dir/compose.restore.yaml"
fi
if [ "$action" = pitr-seal ] || [ "$action" = pitr-restore ] || [ -n "$pitr_verify_config_file" ]; then
    set -- "$@" -f "$compose_dir/compose.recovery-custody.yaml"
fi
if [ "$action" = kek-rewrap ] || [ -n "$replacement_kms_key_file" ]; then
    set -- "$@" -f "$compose_dir/compose.kms-rewrap.yaml"
fi
if [ "$action" = tenant ]; then
    set -- "$@" -f "$compose_dir/compose.tenant-lifecycle.yaml"
    if [ "$tenant_service" = tenant-archive ]; then
        set -- "$@" -f "$compose_dir/compose.tenant-archive.yaml"
    fi
fi
if [ -n "$replacement_config_file" ] || [ -n "$pitr_verify_config_file" ] || \
    [ "$pitr_expire_reaches_superseded" = true ]; then
    set -- "$@" -f "$compose_dir/compose.postgres.pitr.path.yaml"
    if [ "$pitr_ca_enabled" = true ]; then
        set -- "$@" -f "$compose_dir/compose.postgres.pitr.path.ca.yaml"
    fi
fi
if [ "$action" = pitr-restore ]; then
    set -- "$@" -f "$compose_dir/compose.postgres.pitr.restore.yaml"
    if [ "$pitr_ca_enabled" = true ]; then
        set -- "$@" -f "$compose_dir/compose.postgres.pitr.restore.ca.yaml"
    fi
fi
old_ifs=$IFS
IFS=,
for profile in $profiles; do
    [ -z "$profile" ] || set -- "$@" --profile "$profile"
done
IFS=$old_ifs

render_asset_contract() {
    if [ -z "$asset_config_file" ]; then
        asset_config_file=$(mktemp "$lifecycle_temp_root/synveda-compose-assets.XXXXXX") || \
            return 70
        chmod 600 "$asset_config_file" || return 70
    else
        : > "$asset_config_file" || return 70
    fi
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        config --format json > "$asset_config_file"
}

prepare_asset_contract() {
    render_asset_contract "$@"
    if [ "$initial_asset_state" = absent ]; then
        prove_assets_absent
    else
        prove_assets_existing
    fi
}

prove_assets_absent() {
    run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/check-compose-assets.mjs" \
        --config-file "$asset_config_file" --project "$project" \
        --docker-bin "$docker_bin" --state absent
}

prove_assets_existing() {
    run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/check-compose-assets.mjs" \
        --config-file "$asset_config_file" --project "$project" \
        --docker-bin "$docker_bin" --state existing
}

prove_assets_converged() {
    run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/check-compose-assets.mjs" \
        --config-file "$asset_config_file" --project "$project" \
        --docker-bin "$docker_bin" --state converged
}

prove_assets_stopped() {
    run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/check-compose-assets.mjs" \
        --config-file "$asset_config_file" --project "$project" \
        --docker-bin "$docker_bin" --state stopped
}

prepare_local_build_boundary() {
    build_context_status=0
    capture_bounded_output 30 "$docker_bin" context show || build_context_status=$?
    if [ "$build_context_status" -ne 0 ]; then
        propagate_bounded_failure "$build_context_status"
        echo "compose: pinned Docker build context was unavailable" >&2
        return 69
    fi
    [ "$bounded_output" = default ] || {
        echo "compose: pinned Docker build context was refused" >&2
        return 69
    }
    buildx_config_dir=$(mktemp -d "$lifecycle_temp_root/synveda-compose-buildx.XXXXXX") || {
        echo "compose: private Buildx state creation failed" >&2
        return 70
    }
    chmod 700 "$buildx_config_dir" || {
        echo "compose: private Buildx state permissions failed" >&2
        return 70
    }
    [ ! -L "$buildx_config_dir" ] && [ -d "$buildx_config_dir" ] || {
        echo "compose: private Buildx state was refused" >&2
        return 70
    }
    BUILDX_CONFIG=$buildx_config_dir
    export BUILDX_CONFIG
    run_bounded 25 "$node_runner" "$script_dir/check-local-builder.mjs" \
        --docker-bin "$docker_bin" || {
        builder_status=$?
        propagate_bounded_failure "$builder_status"
        return "$builder_status"
    }
}

run_runtime_smoke() {
    status_file=$(mktemp "$lifecycle_temp_root/synveda-compose-status.XXXXXX") || return 70
    runtime_smoke_status=0
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        ps --all --format json > "$status_file" || runtime_smoke_status=$?
    if [ "$runtime_smoke_status" -ne 0 ]; then
        rm -f -- "$status_file" 2>/dev/null || true
        status_file=
        return "$runtime_smoke_status"
    fi
    set -- "$script_dir/check-runtime-smoke.mjs" \
        --status-file "$status_file" --runtime "$runtime" \
        --postgres "$postgres_mode" --oidc "$oidc_mode" \
        --browser "$browser_acceptance_profile" \
        --observability "$observability_profile" \
        --apalis "$apalis_profile" \
        --app-url "$public_app_url" --issuer "$oidc_issuer"
    if [ "$observability_profile" = true ]; then
        set -- "$@" --prometheus-url "http://127.0.0.1:$prometheus_port"
    fi
    if [ "$runtime_smoke_readiness_wait_ms" -gt 0 ]; then
        set -- "$@" --readiness-wait-ms "$runtime_smoke_readiness_wait_ms"
    fi
    run_bounded "$lifecycle_timeout" "$node_runner" "$@" || runtime_smoke_status=$?
    if ! rm -f -- "$status_file"; then
        [ "$runtime_smoke_status" -ne 0 ] || runtime_smoke_status=70
    fi
    status_file=
    return "$runtime_smoke_status"
}

print_operator_summary() {
    echo "browser URL: $public_app_url/console/"
    if [ "$demo_profile" = true ]; then
        echo "login accounts: synveda-demo-admin (author), synveda-demo-member (reviewer), synveda-demo-approver (second approver), synveda-demo-viewer (restricted viewer)"
        echo "author password file: $secret_dir/keycloak_demo_admin_password"
        echo "reviewer password file: $secret_dir/keycloak_demo_member_password"
        echo "approver password file: $secret_dir/keycloak_demo_approver_password"
        echo "viewer password file: $secret_dir/keycloak_demo_viewer_password"
    else
        echo "login accounts: no demo accounts selected; use SYNVEDA_COMPOSE_PROFILES=demo for the local demo identities"
        echo "credential directory: $secret_dir"
    fi
    echo "status: with the same SYNVEDA_* selectors, run make compose-smoke"
    echo "gateway logs: docker logs --tail 200 $project-gateway-1"
    echo "worker logs: docker logs --tail 200 $project-worker-1"
    echo "stop: with the same SYNVEDA_* selectors, run make compose-down"
}

wait_for_browser_acceptance() {
    browser_identity_status=0
    capture_bounded_output 30 "$docker_bin" "$@" \
        ps --all --quiet --no-trunc browser-acceptance || browser_identity_status=$?
    if [ "$browser_identity_status" -ne 0 ]; then
        propagate_bounded_failure "$browser_identity_status"
        echo "compose: browser acceptance container identity was unavailable" >&2
        return 69
    fi
    browser_container_identity=$bounded_output
    if [ "${#browser_container_identity}" -ne 64 ]; then
        echo "compose: browser acceptance container identity was refused" >&2
        return 78
    fi
    case "$browser_container_identity" in
        *[!0-9a-f]*)
            echo "compose: browser acceptance container identity was refused" >&2
            return 78
            ;;
    esac
    browser_wait_status=0
    capture_bounded_output "$lifecycle_timeout" "$docker_bin" container wait \
        "$browser_container_identity" || browser_wait_status=$?
    if [ "$browser_wait_status" -ne 0 ]; then
        propagate_bounded_failure "$browser_wait_status"
        echo "compose: browser acceptance result was unavailable" >&2
        return 69
    fi
    case "$bounded_output" in
        0) ;;
        ''|*[!0-9]*)
            echo "compose: browser acceptance result was malformed" >&2
            return 78
            ;;
        *)
            echo "compose: browser acceptance failed" >&2
            return 78
            ;;
    esac
}

capture_restart_container_identity() {
    restart_identity_status=0
    capture_bounded_output 30 "$docker_bin" "$@" \
        ps --all --quiet --no-trunc "$restart_service_name" || restart_identity_status=$?
    if [ "$restart_identity_status" -ne 0 ]; then
        propagate_bounded_failure "$restart_identity_status"
        echo "compose: exact $restart_service_name container identity was unavailable" >&2
        return 69
    fi
    restart_container_identity=$bounded_output
    if [ "${#restart_container_identity}" -ne 64 ]; then
        echo "compose: exact $restart_service_name container identity was refused" >&2
        return 78
    fi
    case "$restart_container_identity" in
        *[!0-9a-f]*)
            echo "compose: exact $restart_service_name container identity was refused" >&2
            return 78
            ;;
    esac
}

start_compose_graph() {
    prepare_asset_contract "$@"
    if [ "$runtime" = development ]; then
        prepare_local_build_boundary
        docker_mutation_phase=compose-build
        docker_mutation_uncertain=true
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            build --builder default
        docker_mutation_uncertain=false
        docker_mutation_phase=
    fi
    docker_mutation_uncertain=true
    docker_mutation_phase=compose-up
    if [ "$browser_acceptance_profile" = true ]; then
        # Converge the normal graph before running the unreferenced one-shot.
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
            --force-recreate --scale browser-acceptance=0
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            up --no-build --detach --no-deps --force-recreate \
            browser-acceptance
        browser_acceptance_status=0
        wait_for_browser_acceptance "$@" || browser_acceptance_status=$?
        case "$browser_acceptance_status" in
            0) ;;
            78)
                docker_mutation_uncertain=false
                docker_mutation_phase=
                exit 78
                ;;
            *) exit "$browser_acceptance_status" ;;
        esac
    else
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
            --force-recreate
    fi
    asset_convergence_status=0
    prove_assets_converged || asset_convergence_status=$?
    case "$asset_convergence_status" in
        0) ;;
        78)
            docker_mutation_uncertain=false
            docker_mutation_phase=
            exit 78
            ;;
        *) exit "$asset_convergence_status" ;;
    esac
    docker_mutation_uncertain=false
    docker_mutation_phase=
    if [ "$browser_acceptance_profile" = true ]; then
        run_resolver_preflight
        run_runtime_smoke "$@"
    fi
}

wait_for_restart_recovery() {
    set -- "$@" up --no-build --detach --wait \
        --wait-timeout "$restart_health_seconds" --no-deps --no-recreate
    for restart_recovery_service in $restart_recovery_services; do
        set -- "$@" "$restart_recovery_service"
    done
    run_bounded "$restart_health_runner_seconds" "$docker_bin" "$@"
}

restart_selected_service() {
    capture_restart_container_identity "$@"
    restart_container_identity_before=$restart_container_identity
    restart_runner_seconds=$((restart_stop_seconds + 15))
    restart_health_runner_seconds=$((restart_health_seconds + 5))
    restart_required_seconds=$((
        restart_runner_seconds +
        restart_health_runner_seconds +
        restart_public_readiness_seconds +
        restart_postflight_reserve_seconds +
        restart_orchestration_margin_seconds
    ))
    set_remaining_lifecycle_seconds
    [ "$lifecycle_remaining" -ge "$restart_required_seconds" ] || {
        echo "compose: insufficient lifecycle budget remains for a bounded $restart_service_name restart" >&2
        exit 124
    }
    docker_mutation_uncertain=true
    docker_mutation_phase=compose-restart-$restart_service_name
    run_bounded "$restart_runner_seconds" "$docker_bin" "$@" \
        restart --no-deps --timeout "$restart_stop_seconds" "$restart_service_name"
    wait_for_restart_recovery "$@"
    prove_assets_converged
    run_resolver_preflight
    runtime_smoke_readiness_wait_ms=$((restart_public_readiness_seconds * 1000))
    run_runtime_smoke "$@"
    runtime_smoke_readiness_wait_ms=0
    capture_restart_container_identity "$@"
    [ "$restart_container_identity" = "$restart_container_identity_before" ] || {
        echo "compose: $restart_service_name container identity changed during restart" >&2
        exit 78
    }
    docker_mutation_uncertain=false
    docker_mutation_phase=
    echo "canonical Compose $restart_service_name restart passed for $project"
}

rerun_browser_acceptance() {
    docker_mutation_uncertain=true
    docker_mutation_phase=compose-browser-recheck
    browser_acceptance_status=0
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --no-deps --force-recreate browser-acceptance || \
        browser_acceptance_status=$?
    [ "$browser_acceptance_status" -eq 0 ] || return "$browser_acceptance_status"
    browser_acceptance_status=0
    wait_for_browser_acceptance "$@" || browser_acceptance_status=$?
    case "$browser_acceptance_status" in
        0) ;;
        78)
            docker_mutation_uncertain=false
            docker_mutation_phase=
            return 78
            ;;
        *) return "$browser_acceptance_status" ;;
    esac
    prove_assets_converged || return $?
    run_resolver_preflight || return $?
    run_runtime_smoke "$@" || return $?
    docker_mutation_uncertain=false
    docker_mutation_phase=
}

run_product_acceptance() {
    product_acceptance_phase=$1
    shift
    docker_mutation_uncertain=true
    docker_mutation_phase=compose-product-acceptance-$product_acceptance_phase
    product_acceptance_status=0
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" run --rm --no-deps --no-TTY \
        --entrypoint node browser-acceptance product-demo.mjs \
        "$product_acceptance_phase" || product_acceptance_status=$?
    case "$product_acceptance_status" in
        0) ;;
        124|125) return "$product_acceptance_status" ;;
        *)
            docker_mutation_uncertain=false
            docker_mutation_phase=
            return "$product_acceptance_status"
            ;;
    esac
    docker_mutation_uncertain=false
    docker_mutation_phase=
}

run_pitr_pgbackrest() {
    pitr_command=$1
    shift
    set -- "$docker_bin" "$@" exec -T -u postgres postgres pgbackrest \
        --config=/var/run/postgresql/pgbackrest.conf --stanza=synveda --repo1-type=s3 \
        --repo1-cipher-type=aes-256-cbc --repo1-storage-verify-tls=y \
        --log-level-file=off
    case "$pitr_command" in
        stanza-create|check|backup)
            # The bundled cluster's only administrator is synveda_owner; pgBackRest
            # would otherwise connect as a nonexistent postgres role.
            set -- "$@" --pg1-path=/var/lib/postgresql/data --pg1-user=synveda_owner
            ;;
    esac
    pitr_quiet='--log-level-console=off --log-level-stderr=error'
    pitr_parameter=
    set -f
    # The planner emits whitespace-free --annotation and retention options.
    # shellcheck disable=SC2086
    case "$pitr_command" in
        backup) set -- "$@" --start-fast --no-expire-auto --type=full ;;
        info) set -- "$@" $pitr_quiet --output=json ;;
        # Without --set, verify covers every backup and the whole archive.
        verify) set -- "$@" $pitr_quiet --output=text --verbose ;;
        repo-ls)
            set -- "$@" $pitr_quiet --output=json --recurse
            pitr_parameter=archive/synveda/$pitr_archive_id
            ;;
        annotate) set -- "$@" --repo=1 --set="$pitr_annotate_label" $pitr_annotation_options ;;
        expire) set -- "$@" --log-level-console=info $pitr_retention_options ;;
    esac
    set +f
    run_bounded "$lifecycle_timeout" "$@" "$pitr_command" ${pitr_parameter:+"$pitr_parameter"}
}

resolve_product_image_id() {
    resolved_product_image_id=
    image_reference_to_resolve=$1
    capture_bounded_output 60 "$docker_bin" image inspect \
        --format '{{.Id}}' "$image_reference_to_resolve" || return $?
    resolved_product_image_id=$bounded_output
    case "$resolved_product_image_id" in
        sha256:????????????????????????????????????????????????????????????????) ;;
        *)
            echo "compose: product image identity was malformed" >&2
            return 78
            ;;
    esac
    case "${resolved_product_image_id#sha256:}" in
        *[!0-9a-f]*)
            echo "compose: product image identity was malformed" >&2
            return 78
            ;;
    esac
}

verify_upgrade_service_image() {
    upgrade_service=$1
    expected_image_reference=$2
    expected_image_id=$3
    shift 3
    capture_bounded_output 30 "$docker_bin" "$@" \
        ps --all --quiet --no-trunc "$upgrade_service" || return $?
    upgrade_container_id=$bounded_output
    case "$upgrade_container_id" in
        ????????????????????????????????????????????????????????????????) ;;
        *)
            echo "compose: exact $upgrade_service container identity was refused" >&2
            return 78
            ;;
    esac
    case "$upgrade_container_id" in
        *[!0-9a-f]*)
            echo "compose: exact $upgrade_service container identity was refused" >&2
            return 78
            ;;
    esac
    capture_bounded_output 30 "$docker_bin" container inspect --format \
        '{{.Id}}|{{.Image}}|{{.Config.Image}}|{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}|{{index .Config.Labels "com.docker.compose.oneoff"}}' \
        "$upgrade_container_id" || return $?
    expected_upgrade_identity="$upgrade_container_id|$expected_image_id|$expected_image_reference|$project|$upgrade_service|False"
    [ "$bounded_output" = "$expected_upgrade_identity" ] || {
        echo "compose: exact $upgrade_service runtime image identity was refused" >&2
        return 78
    }
}

verify_upgrade_product_images() {
    expected_image_reference=$1
    expected_image_id=$2
    shift 2
    verify_upgrade_service_image gateway "$expected_image_reference" \
        "$expected_image_id" "$@" || return $?
    verify_upgrade_service_image worker "$expected_image_reference" \
        "$expected_image_id" "$@"
}

prove_no_project_oneoffs() {
    capture_bounded_output 30 "$docker_bin" container ls --all --quiet \
        --filter "label=com.docker.compose.project=$project" \
        --filter 'label=com.docker.compose.oneoff=True' || return $?
    [ -z "$bounded_output" ] || {
        echo "compose: an upgrade compatibility one-shot remains" >&2
        return 78
    }
}

select_upgrade_product_image() {
    product_image=$1
    SYNVEDA_PRODUCT_IMAGE=$product_image
    export SYNVEDA_PRODUCT_IMAGE
    shift
    render_asset_contract "$@"
}

verify_upgrade_checkpoint() {
    checkpoint_image_reference=$1
    checkpoint_image_id=$2
    shift 2
    prove_assets_converged || return $?
    verify_upgrade_product_images "$checkpoint_image_reference" \
        "$checkpoint_image_id" "$@" || return $?
    run_resolver_preflight || return $?
    run_runtime_smoke "$@" || return $?
    rerun_browser_acceptance "$@" || return $?
    docker_mutation_uncertain=true
    docker_mutation_phase=$upgrade_checkpoint_phase
    run_product_acceptance verify "$@"
}

transition_upgrade_product_image() {
    transition_image_reference=$1
    transition_image_id=$2
    transition_name=$3
    shift 3
    previous_image_reference=$last_verified_product_image
    previous_image_id=$last_verified_product_image_id

    select_upgrade_product_image "$transition_image_reference" "$@" || return $?
    docker_mutation_uncertain=true
    docker_mutation_phase=compose-upgrade-$transition_name
    transition_status=0
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --pull never --detach --wait \
        --wait-timeout "$lifecycle_timeout" --no-deps --force-recreate \
        gateway worker || transition_status=$?
    if [ "$transition_status" -eq 0 ]; then
        upgrade_checkpoint_phase=compose-upgrade-$transition_name-checkpoint
        verify_upgrade_checkpoint "$transition_image_reference" \
            "$transition_image_id" "$@" || transition_status=$?
    fi
    if [ "$transition_status" -eq 0 ]; then
        last_verified_product_image=$transition_image_reference
        last_verified_product_image_id=$transition_image_id
        docker_mutation_uncertain=false
        docker_mutation_phase=
        return 0
    fi
    case "$transition_status" in
        124|125) return "$transition_status" ;;
    esac

    echo "compose: $transition_name failed; restoring the last verified product image" >&2
    docker_mutation_uncertain=true
    docker_mutation_phase=compose-upgrade-$transition_name-recovery
    recovery_status=0
    select_upgrade_product_image "$previous_image_reference" "$@" || recovery_status=$?
    if [ "$recovery_status" -eq 0 ]; then
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            up --no-build --pull never --detach --wait \
            --wait-timeout "$lifecycle_timeout" --no-deps --force-recreate \
            gateway worker || recovery_status=$?
    fi
    if [ "$recovery_status" -eq 0 ]; then
        upgrade_checkpoint_phase=compose-upgrade-$transition_name-recovery-checkpoint
        verify_upgrade_checkpoint "$previous_image_reference" \
            "$previous_image_id" "$@" || recovery_status=$?
    fi
    if [ "$recovery_status" -eq 0 ]; then
        docker_mutation_uncertain=false
        docker_mutation_phase=
        echo "compose: restored the last verified product image after $transition_name failure" >&2
        return "$transition_status"
    fi
    echo "compose: recovery to the last verified product image failed" >&2
    return "$transition_status"
}

run_upgrade_smoke() {
    prepare_asset_contract "$@"
    resolve_product_image_id "$starting_product_image" || return $?
    starting_product_image_id=$resolved_product_image_id
    last_verified_product_image=$starting_product_image
    last_verified_product_image_id=$starting_product_image_id
    upgrade_checkpoint_phase=compose-upgrade-starting-checkpoint
    verify_upgrade_checkpoint "$starting_product_image" \
        "$starting_product_image_id" "$@" || return $?

    run_bounded "$lifecycle_timeout" "$docker_bin" image pull \
        "$candidate_product_image" || return $?
    resolve_product_image_id "$candidate_product_image" || return $?
    candidate_product_image_id=$resolved_product_image_id
    [ "$candidate_product_image_id" != "$starting_product_image_id" ] || {
        echo "compose: starting and candidate product references resolve to one image" >&2
        return 78
    }

    select_upgrade_product_image "$candidate_product_image" "$@" || return $?
    docker_mutation_uncertain=true
    docker_mutation_phase=compose-upgrade-compatibility-check
    compatibility_status=0
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        run --rm --no-deps --no-TTY --pull never migrate migration-check || \
        compatibility_status=$?
    case "$compatibility_status" in
        124|125) return "$compatibility_status" ;;
    esac
    prove_no_project_oneoffs || return $?
    docker_mutation_uncertain=false
    docker_mutation_phase=
    if [ "$compatibility_status" -ne 0 ]; then
        select_upgrade_product_image "$starting_product_image" "$@" || return $?
        verify_upgrade_product_images "$starting_product_image" \
            "$starting_product_image_id" "$@" || return $?
        return "$compatibility_status"
    fi

    transition_upgrade_product_image "$candidate_product_image" \
        "$candidate_product_image_id" candidate-first "$@" || return $?
    transition_upgrade_product_image "$starting_product_image" \
        "$starting_product_image_id" starting-rollback "$@" || return $?
    transition_upgrade_product_image "$candidate_product_image" \
        "$candidate_product_image_id" candidate-final "$@"
}

volume_format='{{.Name}}|{{.Driver}}|{{.Scope}}|{{json .Options}}|{{index .Labels "com.docker.compose.project"}}|{{index .Labels "com.docker.compose.volume"}}|{{index .Labels "com.synveda.contract"}}|{{index .Labels "com.synveda.volume"}}'
inspect_project_volume() {
    checked_volume_key=$1
    checked_volume_name=${project}_$checked_volume_key
    checked_volume_expected_prefix="$checked_volume_name|local|local|"
    checked_volume_expected_suffix="|$project|$checked_volume_key|cpr-45|$checked_volume_key"
    capture_bounded_output 30 "$docker_bin" volume ls --quiet \
        --filter "name=^${checked_volume_name}$" || {
        inventory_status=$?
        propagate_bounded_failure "$inventory_status"
        echo "compose: named project $checked_volume_key volume inventory was unavailable" >&2
        exit 69
    }
    checked_named_volume_candidates=$bounded_output
    capture_bounded_output 30 "$docker_bin" volume ls --quiet \
        --filter "label=com.docker.compose.project=$project" \
        --filter "label=com.docker.compose.volume=$checked_volume_key" || {
        inventory_status=$?
        propagate_bounded_failure "$inventory_status"
        echo "compose: project $checked_volume_key volume inventory was unavailable" >&2
        exit 69
    }
    checked_labelled_volume_candidates=$bounded_output
    checked_volume_present=false
    case "$checked_named_volume_candidates:$checked_labelled_volume_candidates" in
        :) ;;
        "$checked_volume_name:$checked_volume_name") checked_volume_present=true ;;
        *)
            echo "compose: exact project $checked_volume_key volume inventory was refused" >&2
            exit 78
            ;;
    esac
    if [ "$checked_volume_present" = true ]; then
        capture_bounded_output 30 "$docker_bin" volume inspect \
            --format "$volume_format" "$checked_volume_name" || {
            inspection_status=$?
            propagate_bounded_failure "$inspection_status"
            echo "compose: exact project $checked_volume_key volume inspection failed" >&2
            exit 69
        }
        checked_volume_contract=$bounded_output
        case "$checked_volume_contract" in
            "$checked_volume_expected_prefix"null"$checked_volume_expected_suffix"|\
            "$checked_volume_expected_prefix"'{}'"$checked_volume_expected_suffix") ;;
            *)
                echo "compose: exact project $checked_volume_key volume contract was refused" >&2
                exit 78
                ;;
        esac
    fi
}

remove_project_volume() {
    removal_volume_key=$1
    removal_volume_name=${project}_$removal_volume_key
    docker_mutation_uncertain=true
    docker_mutation_phase=project-$removal_volume_key-volume-removal
    run_bounded 30 "$docker_bin" volume rm "$removal_volume_name" >/dev/null || {
        echo "compose: exact project $removal_volume_key volume removal failed" >&2
        exit 70
    }
    inspect_project_volume "$removal_volume_key"
    [ "$checked_volume_present" = false ] || {
        echo "compose: exact project $removal_volume_key volume remains after removal" >&2
        exit 78
    }
    docker_mutation_uncertain=false
    docker_mutation_phase=
}

prepare_default_recovery_root() {
    recovery_root=$1
    recovery_root_kind=$2
    recovery_root_default=$3
    if [ -e "$recovery_root" ] || [ -L "$recovery_root" ]; then
        require_private_directory "$recovery_root" "$recovery_root_kind"
        return
    fi
    [ "$recovery_root" = "$recovery_root_default" ] || {
        echo "compose: custom $recovery_root_kind root must already exist" >&2
        exit 73
    }
    recovery_shared_root=$compose_dir/backups
    recovery_kind_root=$recovery_shared_root/$(basename "$(dirname "$recovery_root")")
    for recovery_directory in "$recovery_shared_root" "$recovery_kind_root" "$recovery_root"; do
        if [ -e "$recovery_directory" ] || [ -L "$recovery_directory" ]; then
            require_private_directory "$recovery_directory" "$recovery_root_kind"
        else
            mkdir -m 700 "$recovery_directory" || {
                echo "compose: $recovery_root_kind root could not be created" >&2
                exit 73
            }
            require_private_directory "$recovery_directory" "$recovery_root_kind"
        fi
    done
}

stage_recovery_directories() {
    prepare_default_recovery_root \
        "$database_backup_root" database-backup "$default_database_backup_root"
    prepare_default_recovery_root \
        "$recovery_secrets_root" recovery-secrets "$default_recovery_secrets_root"
    [ ! -e "$database_backup_dir" ] && [ ! -L "$database_backup_dir" ] && \
        [ ! -e "$recovery_secrets_dir" ] && [ ! -L "$recovery_secrets_dir" ] || {
        echo "compose: backup id already exists; recovery sets are never overwritten" >&2
        exit 73
    }
    database_backup_stage=$(mktemp -d "$database_backup_root/.${backup_id}.XXXXXX") || {
        echo "compose: database backup staging directory could not be created" >&2
        exit 73
    }
    recovery_secrets_stage=$(mktemp -d "$recovery_secrets_root/.${backup_id}.XXXXXX") || {
        echo "compose: recovery-secret staging directory could not be created" >&2
        exit 73
    }
    chmod 700 "$database_backup_stage" "$recovery_secrets_stage"
    require_private_directory "$database_backup_stage" database-backup-staging
    require_private_directory "$recovery_secrets_stage" recovery-secret-staging
    SYNVEDA_BACKUP_STAGING_DIR=$database_backup_stage
    export SYNVEDA_BACKUP_STAGING_DIR
}

# One rename publishes the complete set, so a reader never sees part of it.
publish_recovery_directory() {
    publish_stage=$1
    publish_final=$2
    shift 2
    publish_entries=$(IFS=,; printf '%s' "$*")
    run_bounded 30 "$node_runner" "$script_dir/recovery-set.mjs" publish --stage "$publish_stage" \
        --destination "$publish_final" --entries "$publish_entries"
}

# The experimental Apalis worker runs product work over the worker's database
# connection, so it stops and resumes with the other writers.
stop_backup_writers() {
    set -- "$@" stop --timeout 210 gateway worker keycloak-realm-convergence keycloak
    [ "$apalis_profile" = false ] || set -- "$@" apalis-worker
    run_bounded 230 "$docker_bin" "$@"
}

resume_backup_writers() {
    # The gateway and worker load the KEK when they start.
    backup_writer_recreate=--no-recreate
    [ -z "$replacement_kms_key_file" ] || backup_writer_recreate=--force-recreate
    set -- "$@" up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
        "$backup_writer_recreate" keycloak keycloak-realm-convergence worker gateway
    [ "$apalis_profile" = false ] || set -- "$@" apalis-worker
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@"
}

# `up --wait` naming only a one-shot returns while it still runs and refuses it
# once it has exited, so run each to its own exit status.
run_database_authority_convergence() {
    for authority_service in database-bootstrap keycloak-database-bootstrap; do
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            run --rm --no-deps --no-TTY --pull never "$authority_service"
    done
}

run_restore_smoke() {
    prepare_asset_contract "$@"
    # Never replace target credentials until the exact Compose asset inventory
    # has proved that this is a fresh project. The restored database contains
    # keys wrapped by the source KEK and the surviving scoped Keycloak
    # authority's password hash, so install that exact three-file set into the
    # target's normal secret directory before the first Docker mutation.
    for recovered_entry in synveda_kms_key synveda_kms_key_ref keycloak_convergence_admin_password; do
        install_project_secret "$recovered_entry" "$recovery_secrets_dir/$recovered_entry"
    done
    while cmp -s -- "$restore_wrong_key_file" "$secret_dir/synveda_kms_key"; do
        openssl rand -hex 32 > "$restore_wrong_key_file" || {
            echo "compose: wrong-key verification input could not be created" >&2
            exit 70
        }
    done
    require_private_file "$restore_wrong_key_file" wrong_recovery_kms_key
    if [ "$runtime" = development ]; then
        prepare_local_build_boundary
        docker_mutation_phase=compose-restore-build
        docker_mutation_uncertain=true
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" build --builder default
    fi
    docker_mutation_phase=compose-restore-bootstrap
    docker_mutation_uncertain=true
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" postgres
    run_database_authority_convergence "$@"

    docker_mutation_phase=compose-database-restore
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        run --rm --no-deps database-restore

    # The restore recreates both databases and therefore their OIDs. Re-run
    # the existing authority convergence instead of duplicating role or
    # witness SQL in the recovery path.
    docker_mutation_phase=compose-restore-authority
    run_database_authority_convergence "$@"

    # Prove the archived tenant, audit prefix and wrapped tenant key before the
    # normal graph can run tenant convergence or create any new product row.
    docker_mutation_phase=compose-restore-verification
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        run --rm --no-deps recovery-verify
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        run --rm --no-deps recovery-key-refusal

    docker_mutation_phase=compose-restore-start
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
        --no-recreate --scale browser-acceptance=0
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --no-deps --force-recreate browser-acceptance
    wait_for_browser_acceptance "$@"
    prove_assets_converged
    docker_mutation_uncertain=false
    docker_mutation_phase=
}

# Every plaintext stage of a run lives under one private root, which cleanup
# removes whole.
pitr_stage() {
    if [ -z "$pitr_run_stage" ]; then
        pitr_run_stage=$(mktemp -d "$lifecycle_temp_root/synveda-pitr.XXXXXX") || {
            echo "compose: PITR staging could not be created" >&2
            exit 70
        }
        chmod 700 "$pitr_run_stage" || exit 70
        require_private_directory "$pitr_run_stage" pitr-staging
    fi
    pitr_stage_path=$pitr_run_stage/$1
    [ -d "$pitr_stage_path" ] || mkdir -m 700 -- "$pitr_stage_path" || exit 70
    require_private_directory "$pitr_stage_path" "pitr-$1"
}

# pgBackRest runs with the copies staged when PostgreSQL started, not the host files.
require_staged_pitr_config() {
    capture_bounded_output 30 "$docker_bin" "$@" exec -T -u postgres postgres sh -c \
        'for path do sha256sum "$path" 2>/dev/null || echo "absent  $path"; done' sh \
        /var/run/postgresql/pgbackrest.conf /var/run/postgresql/pgbackrest-ca.pem
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" staged-config-check \
        --config "$pitr_config_file" --ca "$pitr_ca_enabled" --ca-file "$pitr_ca_file" \
        --staged "$bounded_output"
}

pitr_owner_query() {
    pitr_query_database=$1
    pitr_query_text=$2
    shift 2
    capture_bounded_output 60 "$docker_bin" "$@" exec -T -u postgres postgres \
        psql -X -qAt -v ON_ERROR_STOP=1 -U synveda_owner -d "$pitr_query_database" \
        -c "$pitr_query_text"
}

# Identifiers only: the repository and cluster facts a restore must match.
pitr_metadata_sql="select 'system_identifier=' || system_identifier from pg_control_system()
union all select 'server_version_num=' || current_setting('server_version_num')
union all select 'wal_segment_size=' || current_setting('wal_segment_size')
union all select 'pgvector=' || coalesce((select extversion from pg_extension where extname = 'vector'), '')
union all select 'schema_head=' || coalesce((select max(version)::text from _sqlx_migrations where success), '')
union all select 'migration_ledger_sha256=' || coalesce((select encode(sha256(convert_to(string_agg(version::text || ':' || encode(checksum, 'hex'), chr(10) order by version), 'UTF8')), 'hex') from _sqlx_migrations where success), '')
union all select 'databases=' || (select string_agg(datname, ',' order by datname) from pg_database where datname in ('synveda', 'keycloak'))
union all select 'kek_refs=' || coalesce((select string_agg(distinct kek_ref, ',' order by kek_ref) from (select kek_ref from deployment_keys union all select kek_ref from tenant_keys) refs), '')
union all select 'deployment_key_generations=' || (select count(*) from deployment_keys)
union all select 'tenant_key_generations=' || (select count(*) from tenant_keys)"

create_pitr_restore_point() {
    pitr_restore_point_name=$1
    shift
    pitr_owner_query postgres \
        "select lsn::text || '|' || pg_walfile_name(lsn) from (select pg_create_restore_point('$pitr_restore_point_name') as lsn) point" "$@"
    pitr_point_lsn=${bounded_output%%|*}
    pitr_point_wal=${bounded_output#*|}
}

capture_pitr_metadata() {
    pitr_stage work
    pitr_work_dir=$pitr_stage_path
    pitr_owner_query synveda "$pitr_metadata_sql" "$@"
    printf '%s\n' "$bounded_output" > "$pitr_work_dir/metadata" || exit 70
}

take_pitr_base_backup() {
    run_pitr_pgbackrest backup "$@"
    run_pitr_pgbackrest info "$@" > "$pitr_work_dir/info.json"
}

seal_pitr_generation() {
    pitr_stage entries
    pitr_entries_stage=$pitr_stage_path
    pitr_stage header
    pitr_header_stage=$pitr_stage_path
    pitr_stage opened
    pitr_opened_stage=$pitr_stage_path
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" seal-header \
        --info "$pitr_work_dir/info.json" --metadata "$pitr_work_dir/metadata" \
        --config "$pitr_config_file" --ca "$pitr_ca_enabled" --secret-dir "$secret_dir" \
        --custody-root "$pitr_custody_root" --project "$project" \
        --generation "$custody_generation" --tenant-id "$bootstrap_tenant_id" \
        --custodian "$custodian" --created-at "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" \
        --ceremony-lsn "$pitr_ceremony_lsn" --output "$pitr_header_stage/header.json"
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" stage-secrets \
        --secret-dir "$secret_dir" --config "$pitr_config_file" --ca "$pitr_ca_enabled" \
        --output-dir "$pitr_entries_stage"
    pitr_custody_stage=$(mktemp -d "$pitr_custody_root/.${custody_generation}.XXXXXX") || {
        echo "compose: PITR custody staging directory could not be created" >&2
        exit 73
    }
    chmod 700 "$pitr_custody_stage"
    require_private_directory "$pitr_custody_stage" pitr-custody-staging
    SYNVEDA_CUSTODY_HEADER_DIR=$pitr_header_stage
    SYNVEDA_CUSTODY_ENTRIES_DIR=$pitr_entries_stage
    SYNVEDA_CUSTODY_OUTPUT_DIR=$pitr_custody_stage
    SYNVEDA_CUSTODY_BUNDLE_DIR=$pitr_custody_stage
    SYNVEDA_CUSTODY_OPENED_DIR=$pitr_opened_stage
    export SYNVEDA_CUSTODY_HEADER_DIR SYNVEDA_CUSTODY_ENTRIES_DIR \
        SYNVEDA_CUSTODY_OUTPUT_DIR SYNVEDA_CUSTODY_BUNDLE_DIR SYNVEDA_CUSTODY_OPENED_DIR
    run_bounded 120 "$docker_bin" "$@" run --rm --no-deps -T recovery-custody-seal >/dev/null
    # Reopen the sealed bundle with the same custodian key before publication.
    run_bounded 120 "$docker_bin" "$@" run --rm --no-deps -T recovery-custody-open >/dev/null
    cmp -s -- "$pitr_header_stage/header.json" "$pitr_opened_stage/header.json" || {
        echo "compose: sealed PITR custody header did not reopen exactly" >&2
        exit 70
    }
    for pitr_entry in "$pitr_entries_stage"/*; do
        cmp -s -- "$pitr_entry" "$pitr_opened_stage/$(basename "$pitr_entry")" || {
            echo "compose: sealed PITR custody entries did not reopen exactly" >&2
            exit 70
        }
    done
    cp -- "$pitr_header_stage/header.json" "$pitr_custody_stage/binding.json" || exit 70
    chmod 600 "$pitr_custody_stage/binding.json" "$pitr_custody_stage/custody.svrc" || exit 70
    publish_recovery_directory "$pitr_custody_stage" "$pitr_custody_dir" \
        binding.json custody.svrc || exit $?
}

# Binds the one backup that started at or after the given position to the
# newest generation, without the custodian key.
bind_pitr_backup() {
    pitr_bind_since=$1
    shift
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" backup-binding \
        --custody-root "$pitr_custody_root" --info "$pitr_work_dir/info.json" \
        --since-lsn "$pitr_bind_since" --metadata "$pitr_work_dir/metadata" \
        --secret-dir "$secret_dir" --config "$pitr_config_file" --ca "$pitr_ca_enabled" \
        --project "$project" --postgres-image "$postgres_image" \
        --product-image "$product_image"
    annotate_pitr_backup "$@"
    pitr_bound_label=$pitr_annotate_label
}

# Annotates the backup the planner's output names: its label, then the
# annotate options.
annotate_pitr_backup() {
    pitr_annotate_label=${bounded_output%% *}
    pitr_annotation_options=${bounded_output#* }
    run_pitr_pgbackrest annotate "$@"
}

# The stanza and WAL archiving on the installed repository, before any write
# depends on them.
ensure_pitr_stanza() {
    docker_mutation_phase=compose-pitr-stanza
    run_pitr_pgbackrest stanza-create "$@"
    docker_mutation_phase=compose-pitr-check
    run_pitr_pgbackrest check "$@"
}

# PostgreSQL alone, so the writers stay stopped; it stages the installed
# configuration only when it is created.
start_pitr_postgres() {
    pitr_postgres_recreate=$1
    shift
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
        --no-deps "$pitr_postgres_recreate" postgres
    require_staged_pitr_config "$@"
}


# The ceremony checks, rewraps with and installs one private copy of the
# operator's replacement pair, so a file changed meanwhile cannot split them.
snapshot_replacement_kek() {
    for replacement_source in "$replacement_kms_key_file" "$replacement_kms_key_ref_file"; do
        paths_overlap "$replacement_source" "$pitr_custody_root" && {
            echo "compose: the replacement KEK must be held apart from the custody root" >&2
            exit 78
        }
        replacement_bytes=$(size_of "$replacement_source") && [ "$replacement_bytes" -le 4096 ] || {
            echo "compose: each replacement KEK file must hold at most 4096 bytes" >&2
            exit 78
        }
    done
    pitr_stage replacement-kek
    cp -- "$replacement_kms_key_file" "$pitr_stage_path/synveda_kms_key" && \
        cp -- "$replacement_kms_key_ref_file" "$pitr_stage_path/synveda_kms_key_ref" && \
        chmod 600 "$pitr_stage_path/synveda_kms_key" "$pitr_stage_path/synveda_kms_key_ref" || {
        echo "compose: the replacement KEK could not be staged" >&2
        exit 70
    }
    replacement_kms_key_file=$pitr_stage_path/synveda_kms_key
    replacement_kms_key_ref_file=$pitr_stage_path/synveda_kms_key_ref
    require_private_file "$replacement_kms_key_file" staged-replacement-kms-key
    require_private_file "$replacement_kms_key_ref_file" staged-replacement-kms-key-ref
    export SYNVEDA_KMS_REPLACEMENT_KEY_FILE=$replacement_kms_key_file
    export SYNVEDA_KMS_REPLACEMENT_KEY_REF_FILE=$replacement_kms_key_ref_file
}

# The pitr-path one-shot reads one private, checked copy of a replacement or
# superseded repository configuration. Sets pitr_path_config_file.
stage_pitr_path_config() {
    pitr_path_role=$2
    pitr_stage "$pitr_path_role-config"
    cp -- "$1" "$pitr_stage_path/pgbackrest.conf" && \
        chmod 600 "$pitr_stage_path/pgbackrest.conf" || {
        echo "compose: the $pitr_path_role repository configuration could not be staged" >&2
        exit 70
    }
    pitr_path_config_file=$pitr_stage_path/pgbackrest.conf
    require_private_file "$pitr_path_config_file" "staged-pgbackrest-$pitr_path_role-configuration"
    run_bounded 30 "$node_runner" "$script_dir/check-pgbackrest-config.mjs" \
        "$pitr_path_config_file" "$pitr_ca_enabled"
    export SYNVEDA_PITR_PATH_CONFIG_FILE=$pitr_path_config_file
}

# The ceremony checks, records and installs one private copy of the
# replacement repository configuration.
snapshot_replacement_config() {
    paths_overlap "$replacement_config_file" "$pitr_custody_root" && {
        echo "compose: the replacement repository configuration must be held apart from the custody root" >&2
        exit 78
    }
    stage_pitr_path_config "$replacement_config_file" replacement
    replacement_config_file=$pitr_path_config_file
    if [ -e "$pitr_restored_marker" ] || [ -L "$pitr_restored_marker" ]; then
        guard_pitr_archive "$replacement_config_file"
    fi
}

# Ceremony planner steps, given the replacement KEK pair and repository
# configuration when there are any.
run_ceremony_planner() {
    if [ -n "$replacement_kms_key_file" ]; then
        set -- "$@" --replacement-key "$replacement_kms_key_file" \
            --replacement-key-ref "$replacement_kms_key_ref_file"
    fi
    [ -z "$replacement_config_file" ] || set -- "$@" --replacement-config "$replacement_config_file"
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" "$@"
}

# Every stored generation is rewrapped before the replacement is installed,
# key before reference, so an installed key means the rewrap finished and the
# installed pair still names the KEK the database used until then.
replace_pitr_kek() {
    if ! cmp -s -- "$replacement_kms_key_file" "$secret_dir/synveda_kms_key"; then
        docker_mutation_phase=compose-pitr-kek-rewrap
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" run --rm --no-deps kms-rewrap
    fi
    docker_mutation_phase=compose-pitr-kek-install
    install_project_secret synveda_kms_key "$replacement_kms_key_file"
    install_project_secret synveda_kms_key_ref "$replacement_kms_key_ref_file"
}

# Inside the writer stop, the superseded path takes the ceremony position and
# a marker naming its successor, and keeps its configuration beside the
# project; the replacement is then installed and staged by a recreate. The
# installed configuration's digest tells a rerun which side of the switch it
# is on.
switch_pitr_repository() {
    pitr_stage work
    pitr_work_dir=$pitr_stage_path
    if [ "$pitr_switch_phase" = switch ]; then
        docker_mutation_phase=compose-pitr-superseded-check
        run_pitr_pgbackrest check "$@"
        # A fresh run read the superseded path before the writer stop; under
        # the project lock no backup has landed there since.
        docker_mutation_phase=compose-pitr-successor-marker
        [ -s "$pitr_work_dir/superseded-info.json" ] || \
            run_pitr_pgbackrest info "$@" > "$pitr_work_dir/superseded-info.json"
        capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" successor-marker \
            --info "$pitr_work_dir/superseded-info.json" --record "$pitr_ceremony_record"
        annotate_pitr_backup "$@"
        run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" superseded-record \
            --record "$pitr_ceremony_record" --config "$pitr_config_file" --ca "$pitr_ca_enabled" \
            --custody-root "$pitr_custody_root" --project "$project" \
            --marker-label "$pitr_annotate_label" --superseded-at "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" \
            --superseded-root "$pitr_superseded_root"
        docker_mutation_phase=compose-pitr-repository-install
        install_private_file "$replacement_config_file" "$pitr_config_file"
        docker_mutation_phase=compose-pitr-repository-switch
        start_pitr_postgres --force-recreate "$@"
    fi
    ensure_pitr_stanza "$@"
}

# The ceremony from its recorded position to its closed record. A rerun
# repeats it: the switch and rewrap resume, and a backup or generation the
# failed run completed is kept.
complete_pitr_ceremony() {
    [ -z "$replacement_config_file" ] || switch_pitr_repository "$@"
    [ -z "$replacement_kms_key_file" ] || replace_pitr_kek "$@"
    capture_pitr_metadata "$@"
    docker_mutation_phase=compose-pitr-base-backup
    bounded_output=absent
    # Under the project lock, only a rerun can find the ceremony's backup taken.
    if [ "$pitr_ceremony_open" = true ]; then
        run_pitr_pgbackrest info "$@" > "$pitr_work_dir/info.json"
        capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" ceremony-backup \
            --info "$pitr_work_dir/info.json" --since-lsn "$pitr_ceremony_lsn"
    fi
    [ "$bounded_output" = taken ] || take_pitr_base_backup "$@"
    docker_mutation_phase=compose-pitr-custody
    [ -d "$pitr_custody_dir" ] || seal_pitr_generation "$@"
    docker_mutation_phase=compose-pitr-binding
    bind_pitr_backup "$pitr_ceremony_lsn" "$@"
    if [ -n "$replacement_config_file" ]; then
        run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" superseded-close \
            --record "$pitr_ceremony_record" --custody-root "$pitr_custody_root" --project "$project" \
            --superseded-root "$pitr_superseded_root" \
            --info "$pitr_work_dir/info.json" --label "$pitr_bound_label"
    fi
    rm -f -- "$pitr_ceremony_record" || exit 70
}

wait_for_pitr_archive() {
    pitr_wait_wal=$1
    shift
    pitr_wait_attempt=0
    while [ "$pitr_wait_attempt" -lt 120 ]; do
        pitr_wait_status=0
        pitr_owner_query postgres \
            "select coalesce(last_archived_wal, '') from pg_stat_archiver" "$@" || \
            pitr_wait_status=$?
        propagate_bounded_failure "$pitr_wait_status"
        if [ "$pitr_wait_status" -eq 0 ] && [ -n "$bounded_output" ] && \
            [ "$(printf '%s\n%s\n' "$pitr_wait_wal" "$bounded_output" | LC_ALL=C sort | tail -n 1)" = "$bounded_output" ]; then
            return 0
        fi
        pitr_wait_attempt=$((pitr_wait_attempt + 1))
        sleep 1
    done
    echo "compose: WAL through the restore mark was not archived within 120 seconds; check pg_stat_archiver and choose a new mark name" >&2
    return 69
}

record_pitr_mark() {
    prepare_default_recovery_root "$pitr_mark_root" pitr-mark "$default_pitr_mark_root"
    pitr_mark_file=$pitr_mark_root/$pitr_mark_name.json
    [ ! -e "$pitr_mark_file" ] && [ ! -L "$pitr_mark_file" ] || {
        echo "compose: restore mark $pitr_mark_name already exists; choose a new name" >&2
        exit 73
    }
    pitr_stage work
    pitr_work_dir=$pitr_stage_path
    require_staged_pitr_config "$@"
    run_pitr_pgbackrest info "$@" > "$pitr_work_dir/info.json"
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" mark-check \
        --custody-root "$pitr_custody_root" --secret-dir "$secret_dir" \
        --config "$pitr_config_file" --ca "$pitr_ca_enabled" --project "$project" \
        --info "$pitr_work_dir/info.json"
    pitr_owner_query postgres "select pg_is_in_recovery()" "$@"
    [ "$bounded_output" = f ] || {
        echo "compose: restore marks require the primary PostgreSQL" >&2
        exit 78
    }
    create_pitr_restore_point "$pitr_mark_name" "$@"
    pitr_mark_created_at=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
    pitr_mark_lsn=$pitr_point_lsn
    pitr_mark_wal=$pitr_point_wal
    pitr_owner_query postgres "select pg_switch_wal()" "$@"
    wait_for_pitr_archive "$pitr_mark_wal" "$@"
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" mark \
        --project "$project" --name "$pitr_mark_name" --lsn "$pitr_mark_lsn" \
        --wal "$pitr_mark_wal" --created-at "$pitr_mark_created_at" \
        --output "$pitr_mark_file"
}

refuse_failed_pitr_verify() {
    propagate_bounded_failure "$1"
    [ "$1" -eq 0 ] || {
        echo "compose: repository verification found corrupt or unreadable backup material" >&2
        exit 78
    }
}

# pgBackRest through the pitr-path one-shot, which reaches the repository its
# staged configuration names; the verbs are run_pitr_pgbackrest's, plus the
# root listing and removal. Arguments are checked tokens: the retention
# options and an archive id.
run_pitr_path() {
    pitr_path_command=$1 pitr_path_bound=$lifecycle_timeout pitr_path_arguments=
    case "$1" in
        info|list) pitr_path_bound=300 ;;
        verify) pitr_path_command=verify-all ;;
        repo-ls) pitr_path_command=archive-list pitr_path_bound=600 pitr_path_arguments=$pitr_archive_id ;;
        expire) pitr_path_arguments=$pitr_retention_options ;;
    esac
    shift
    set -f
    # shellcheck disable=SC2086
    set -- "$docker_bin" "$@" run --rm --no-deps -T pitr-path "$pitr_path_command" $pitr_path_arguments
    set +f
    run_bounded "$pitr_path_bound" "$@"
}

# Every retained backup and the archive on the repository the runner reaches,
# verified and counted; a restore verifies only its own backup, so its time
# does not grow with retention.
verify_whole_repository() {
    pitr_runner=$1
    shift
    "$pitr_runner" info "$@" > "$pitr_work_dir/info.json"
    pitr_verify_status=0
    "$pitr_runner" verify "$@" > "$pitr_work_dir/verify.txt" || pitr_verify_status=$?
    refuse_failed_pitr_verify "$pitr_verify_status"
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" repository-verify \
        --info "$pitr_work_dir/info.json" --verify "$pitr_work_dir/verify.txt"
    pitr_verified_count=$bounded_output
}

verify_pitr_repository() {
    pitr_stage work
    pitr_work_dir=$pitr_stage_path
    require_staged_pitr_config "$@"
    verify_whole_repository run_pitr_pgbackrest "$@"
}

# A superseded path, verified once the generation's custody bundle proves the
# staged configuration names its repository and opens it.
verify_superseded_path() {
    pitr_stage work
    pitr_work_dir=$pitr_stage_path
    open_pitr_generation "$@"
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" generation-repository-check \
        --opened-dir "$pitr_opened_stage" --custody-root "$pitr_custody_root" \
        --project "$pitr_source_project" --generation "$custody_generation" \
        --tenant-id "$bootstrap_tenant_id" --config "$pitr_path_config_file" --ca "$pitr_ca_enabled"
    verify_whole_repository run_pitr_path "$@"
}

# pgBackRest's own repository lock serializes expiry with backups, so a
# failed expiry does not keep the project lock and scheduled backups go on.
expire_pitr_window() {
    require_private_directory "$pitr_drill_root" pitr-drill-results
    pitr_expiry_claim=$pitr_config_dir/pitr-expiry.json
    if [ -e "$pitr_expiry_claim" ] || [ -L "$pitr_expiry_claim" ]; then
        require_private_file "$pitr_expiry_claim" pitr-expiry-claim
    fi
    pitr_stage work
    pitr_work_dir=$pitr_stage_path
    require_staged_pitr_config "$@"
    run_pitr_pgbackrest info "$@" > "$pitr_work_dir/before.json"
    # One instant decides which superseded paths are trimmed or removed, both
    # before their info is taken and when the claim is written.
    pitr_expiry_now=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
    run_superseded_planner superseded-actions --info "$pitr_work_dir/before.json" --now "$pitr_expiry_now"
    pitr_stage superseded-info
    pitr_superseded_info_dir=$pitr_stage_path
    for pitr_superseded_action in $bounded_output; do
        case "$pitr_superseded_action" in
            expire:*)
                pitr_superseded_generation=${pitr_superseded_action#expire:}
                stage_superseded_config "$pitr_superseded_generation"
                run_pitr_path info "$@" > "$pitr_superseded_info_dir/$pitr_superseded_generation.json"
                ;;
        esac
    done
    run_superseded_planner expiry-claim --info "$pitr_work_dir/before.json" --drill-root "$pitr_drill_root" \
        --claim "$pitr_expiry_claim" --superseded-info-dir "$pitr_superseded_info_dir" --now "$pitr_expiry_now"
    pitr_superseded_actions=
    {
        read -r pitr_drill_target pitr_drilled_label pitr_retention_options
        read -r pitr_superseded_actions || :
    } <<PLANNED
$bounded_output
PLANNED
    expire_repository run_pitr_pgbackrest "$pitr_work_dir/before.json" "$pitr_work_dir" "$@"
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" expiry-check \
        --before "$pitr_work_dir/before.json" --after "$pitr_work_dir/after.json" \
        --listing "$pitr_work_dir/listing.json" --claim "$pitr_expiry_claim" --project "$project" \
        --now "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    pitr_expiry_summary=$bounded_output
    # Trims come first, so a removal that stops short leaves none unstarted.
    for pitr_superseded_action in $pitr_superseded_actions; do
        case "$pitr_superseded_action" in
            expire:*) expire_superseded_path "${pitr_superseded_action#expire:}" "$@" ;;
            remove:*) remove_superseded_path "${pitr_superseded_action#remove:}" "$@" ;;
        esac
        pitr_expiry_summary="$pitr_expiry_summary; $bounded_output"
    done
}

# The planner's actions that read the project's repository, custody root and
# superseded paths.
run_superseded_planner() {
    pitr_planner_action=$1
    shift
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" "$pitr_planner_action" \
        --config "$pitr_config_file" --ca "$pitr_ca_enabled" --custody-root "$pitr_custody_root" \
        --superseded-root "$pitr_superseded_root" --project "$project" "$@"
}

# Expires the repository the runner reaches and takes its info and archive
# listing for the window check. Expiry never changes the archive id, and an
# emptied repository must still reach the check.
expire_repository() {
    pitr_expiry_runner=$1 pitr_expiry_before=$2 pitr_expiry_work=$3
    shift 3
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" \
        repository-check --info "$pitr_expiry_before"
    pitr_archive_id=$bounded_output
    "$pitr_expiry_runner" expire "$@"
    "$pitr_expiry_runner" info "$@" > "$pitr_expiry_work/after.json"
    "$pitr_expiry_runner" repo-ls "$@" > "$pitr_expiry_work/listing.json"
}

# The pitr-path one-shot reaches one superseded path through a checked copy
# of the configuration the project keeps for it; a trim reuses the copy whose
# info the claim lists.
stage_superseded_config() {
    pitr_stage "superseded-$1-work"
    pitr_superseded_work=$pitr_stage_path
    if [ -f "$pitr_run_stage/superseded-$1-config/pgbackrest.conf" ]; then
        export SYNVEDA_PITR_PATH_CONFIG_FILE="$pitr_run_stage/superseded-$1-config/pgbackrest.conf"
    else
        stage_pitr_path_config "$pitr_superseded_root/$1/pgbackrest.conf" "superseded-$1"
    fi
}

# Trims a superseded path by the same time retention as the current one. It
# keeps the backup its successor marked and the WAL archived until the move.
expire_superseded_path() {
    pitr_superseded_generation=$1
    shift
    stage_superseded_config "$pitr_superseded_generation"
    expire_repository run_pitr_path "$pitr_superseded_info_dir/$pitr_superseded_generation.json" \
        "$pitr_superseded_work" "$@"
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" superseded-expiry-check \
        --generation "$pitr_superseded_generation" \
        --before "$pitr_superseded_info_dir/$pitr_superseded_generation.json" \
        --after "$pitr_superseded_work/after.json" --listing "$pitr_superseded_work/listing.json" \
        --claim "$pitr_expiry_claim" --superseded-root "$pitr_superseded_root" --project "$project" \
        --now "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
}

# Removes a superseded path once the current path alone covers the window.
# The guard records that removal began, so a run that stops short retries it,
# and the check confirms nothing remains before the record becomes a tombstone.
remove_superseded_path() {
    pitr_superseded_generation=$1
    shift
    stage_superseded_config "$pitr_superseded_generation"
    run_superseded_planner removal-guard --generation "$pitr_superseded_generation" \
        --current-after "$pitr_work_dir/after.json" --claim "$pitr_expiry_claim" \
        --now "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    # What the path still holds decides, whatever stanza-delete returned.
    pitr_removal_status=0
    run_pitr_path remove "$@" || pitr_removal_status=$?
    propagate_bounded_failure "$pitr_removal_status"
    run_pitr_path info "$@" > "$pitr_superseded_work/removed.json"
    run_pitr_path list "$@" > "$pitr_superseded_work/listing.json"
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" removal-check \
        --generation "$pitr_superseded_generation" --info "$pitr_superseded_work/removed.json" \
        --listing "$pitr_superseded_work/listing.json" --superseded-root "$pitr_superseded_root" \
        --project "$project" --now "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
}

wait_for_pitr_promotion() {
    pitr_promotion_attempt=0
    while [ "$pitr_promotion_attempt" -lt 180 ]; do
        pitr_promotion_status=0
        pitr_owner_query postgres "select pg_is_in_recovery()" "$@" || \
            pitr_promotion_status=$?
        propagate_bounded_failure "$pitr_promotion_status"
        if [ "$pitr_promotion_status" -eq 0 ] && [ "$bounded_output" = f ]; then
            return 0
        fi
        pitr_promotion_attempt=$((pitr_promotion_attempt + 1))
        sleep 1
    done
    echo "compose: restored PostgreSQL did not reach its target and promote within 180 seconds" >&2
    return 69
}

run_pitr_restore_planner() {
    pitr_planner_action=$1
    shift
    capture_bounded_output 60 "$node_runner" "$script_dir/pitr-recovery.mjs" "$pitr_planner_action" \
        --opened-dir "$pitr_opened_stage" --custody-root "$pitr_custody_root" \
        --info "$pitr_work_dir/info.json" --target "$pitr_target" \
        --marks-dir "$pitr_mark_root" --project "$pitr_source_project" \
        --generation "$custody_generation" --tenant-id "$bootstrap_tenant_id" \
        --config "$pitr_config_file" --ca "$pitr_ca_enabled" \
        --postgres-image "$postgres_image" --product-image "$product_image" "$@"
}

# Opens the custody generation into a private stage. Sets pitr_opened_stage.
open_pitr_generation() {
    pitr_stage opened
    pitr_opened_stage=$pitr_stage_path
    require_private_directory "$pitr_custody_dir" pitr-custody-generation
    require_private_file "$pitr_custody_dir/custody.svrc" pitr-custody-bundle
    SYNVEDA_CUSTODY_BUNDLE_DIR=$pitr_custody_dir
    SYNVEDA_CUSTODY_OPENED_DIR=$pitr_opened_stage
    export SYNVEDA_CUSTODY_BUNDLE_DIR SYNVEDA_CUSTODY_OPENED_DIR
    run_bounded 120 "$docker_bin" "$@" run --rm --no-deps -T recovery-custody-open >/dev/null
}

plan_pitr_restore() {
    pitr_stage work
    pitr_work_dir=$pitr_stage_path
    open_pitr_generation "$@"
    run_bounded 300 "$docker_bin" "$@" run --rm --no-deps -T pitr-repository info \
        > "$pitr_work_dir/info.json"
    capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" \
        repository-check --info "$pitr_work_dir/info.json"
    pitr_archive_id=$bounded_output
    run_pitr_restore_planner select
    pitr_selected_set=$bounded_output
    # Some corrupt objects fail verify outright; others leave exit status 0
    # and only a non-zero counter. Both refuse before restore.
    pitr_verify_status=0
    run_bounded 1800 "$docker_bin" "$@" run --rm --no-deps -T pitr-repository verify \
        "$pitr_selected_set" > "$pitr_work_dir/verify.txt" || pitr_verify_status=$?
    refuse_failed_pitr_verify "$pitr_verify_status"
    run_bounded 600 "$docker_bin" "$@" run --rm --no-deps -T pitr-repository \
        archive-list "$pitr_archive_id" > "$pitr_work_dir/listing.json"
    run_pitr_restore_planner plan --set "$pitr_selected_set" \
        --verify "$pitr_work_dir/verify.txt" --listing "$pitr_work_dir/listing.json"
    pitr_restore_plan=$bounded_output
    old_ifs=$IFS
    IFS='|'
    set -- $pitr_restore_plan
    IFS=$old_ifs
    pitr_restore_set=$1
    pitr_restore_type=$2
    pitr_restore_target=$3
    pitr_restore_through=$4
}

run_pitr_restore() {
    prepare_asset_contract "$@"
    if [ "$runtime" = development ]; then
        prepare_local_build_boundary
        docker_mutation_phase=compose-pitr-restore-build
        docker_mutation_uncertain=true
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" build --builder default
        docker_mutation_uncertain=false
        docker_mutation_phase=
    fi
    # Every refusal above and inside planning leaves the target without a
    # volume, credential change or restore marker.
    plan_pitr_restore "$@"
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" restored-marker \
        --opened-dir "$pitr_opened_stage" --custody-root "$pitr_custody_root" \
        --project "$pitr_source_project" --backup-label "$pitr_restore_set" \
        --restored-at "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" --output "$pitr_restored_marker"
    for pitr_entry in synveda_kms_key synveda_kms_key_ref \
        keycloak_convergence_admin_password keycloak_database_password \
        postgres_owner_password synveda_migrator_password synveda_gateway_password \
        synveda_worker_password synveda_migrator_database_url \
        synveda_gateway_database_url synveda_worker_database_url; do
        install_project_secret "$pitr_entry" "$pitr_opened_stage/$pitr_entry"
    done
    while cmp -s -- "$restore_wrong_key_file" "$secret_dir/synveda_kms_key"; do
        openssl rand -hex 32 > "$restore_wrong_key_file" || exit 70
    done
    require_private_file "$restore_wrong_key_file" wrong_recovery_kms_key

    docker_mutation_phase=compose-pitr-restore
    docker_mutation_uncertain=true
    if [ "$pitr_restore_type" = name ]; then
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" run --rm --no-deps -T \
            database-pitr-restore restore "$pitr_restore_set" name "$pitr_restore_target"
    else
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" run --rm --no-deps -T \
            database-pitr-restore restore "$pitr_restore_set" default
    fi
    docker_mutation_phase=compose-pitr-restore-recovery
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" postgres
    wait_for_pitr_promotion "$@"
    # A segment that cannot be fetched during replay ends a latest restore
    # there and PostgreSQL promotes; only a named target makes PostgreSQL
    # itself refuse that.
    pitr_owner_query postgres "select coalesce(pg_last_wal_replay_lsn()::text, '0/0')" "$@"
    run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" replay-check \
        --through "$pitr_restore_through" --replay "$bounded_output"

    # The physical copy carries the source roles and both databases. Rerun the
    # ordinary authority convergence, then prove lineage and forced RLS read-only
    # before any service can create product state.
    docker_mutation_phase=compose-pitr-restore-authority
    run_database_authority_convergence "$@"
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        run --rm --no-deps --no-TTY --pull never migrate migration-check
    docker_mutation_phase=compose-pitr-restore-verification
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        run --rm --no-deps recovery-verify
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        run --rm --no-deps recovery-key-refusal

    docker_mutation_phase=compose-pitr-restore-start
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
        --no-recreate --scale browser-acceptance=0
    run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
        up --no-build --detach --no-deps --force-recreate browser-acceptance
    wait_for_browser_acceptance "$@"
    prove_assets_converged
    docker_mutation_uncertain=false
    docker_mutation_phase=
}

case "$action" in
    config)
        if [ -n "$output" ]; then
            run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
                config --format json --output "$output"
        else
            run_bounded "$lifecycle_timeout" "$docker_bin" "$@" config --quiet
        fi
        echo "canonical Compose configuration valid for $project ($postgres_mode PostgreSQL, $oidc_mode OIDC)"
        ;;
    up)
        start_compose_graph "$@"
        echo "canonical Compose services converged for $project"
        print_operator_summary
        ;;
    acceptance)
        start_compose_graph "$@"
        run_product_acceptance seed "$@"

        restart_service_name=postgres
        restart_stop_seconds=60
        restart_health_seconds=300
        restart_recovery_services='postgres keycloak keycloak-realm-convergence otel-collector worker gateway proxy'
        if [ "$apalis_profile" = true ]; then
            restart_recovery_services="$restart_recovery_services apalis-worker"
        fi
        restart_selected_service "$@"

        restart_service_name=keycloak
        restart_stop_seconds=45
        restart_health_seconds=300
        restart_recovery_services='keycloak keycloak-realm-convergence otel-collector worker gateway proxy'
        restart_selected_service "$@"

        restart_service_name=otel-collector
        restart_stop_seconds=15
        restart_health_seconds=120
        restart_recovery_services=otel-collector
        restart_selected_service "$@"

        restart_service_name=worker
        restart_stop_seconds=85
        restart_health_seconds=120
        restart_recovery_services=worker
        restart_selected_service "$@"

        if [ "$apalis_profile" = true ]; then
            restart_service_name=apalis-worker
            restart_stop_seconds=35
            restart_health_seconds=120
            restart_recovery_services=apalis-worker
            restart_selected_service "$@"
        fi

        restart_service_name=gateway
        restart_stop_seconds=30
        restart_health_seconds=120
        restart_recovery_services=gateway
        restart_selected_service "$@"

        restart_service_name=proxy
        restart_stop_seconds=15
        restart_health_seconds=120
        restart_recovery_services=proxy
        restart_selected_service "$@"

        rerun_browser_acceptance "$@"
        run_product_acceptance verify "$@"
        echo "canonical Compose acceptance passed for $project; services remain running"
        print_operator_summary
        ;;
    backup)
        prepare_asset_contract "$@"
        prove_assets_converged
        run_resolver_preflight
        run_runtime_smoke "$@"
        stage_recovery_directories

        backup_status=0
        docker_mutation_uncertain=true
        docker_mutation_phase=compose-backup-writer-stop
        stop_backup_writers "$@" || backup_status=$?

        if [ "$backup_status" -eq 0 ]; then
            docker_mutation_phase=compose-logical-backup
            run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
                run --rm --no-deps database-backup || backup_status=$?
        fi
        if [ "$backup_status" -eq 0 ]; then
            run_bounded 30 "$node_runner" "$script_dir/recovery-set.mjs" snapshot-secrets \
                --key-file "$secret_dir/synveda_kms_key" \
                --key-ref-file "$secret_dir/synveda_kms_key_ref" \
                --keycloak-convergence-password-file \
                "$secret_dir/keycloak_convergence_admin_password" \
                --database-manifest "$database_backup_stage/manifest.json" \
                --output-dir "$recovery_secrets_stage" \
                --project "$project" --backup-id "$backup_id" || backup_status=$?
        fi
        if [ "$backup_status" -eq 0 ]; then
            run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/recovery-set.mjs" verify \
                --database-dir "$database_backup_stage" \
                --secrets-dir "$recovery_secrets_stage" \
                --project "$project" --backup-id "$backup_id" \
                --tenant-id "$bootstrap_tenant_id" \
                --postgres-image "$postgres_image" || backup_status=$?
        fi
        if [ "$backup_status" -eq 0 ]; then
            publish_recovery_directory "$recovery_secrets_stage" \
                "$recovery_secrets_dir" manifest.json synveda_kms_key \
                synveda_kms_key_ref keycloak_convergence_admin_password || \
                backup_status=$?
        fi
        if [ "$backup_status" -eq 0 ]; then
            publish_recovery_directory "$database_backup_stage" \
                "$database_backup_dir" manifest.json synveda.dump keycloak.dump || \
                backup_status=$?
        fi

        docker_mutation_phase=compose-backup-writer-resume
        resume_status=0
        resume_backup_writers "$@" || resume_status=$?
        [ "$resume_status" -eq 0 ] || exit "$resume_status"
        if [ "$backup_status" -ne 0 ]; then
            docker_mutation_uncertain=false
            docker_mutation_phase=
            echo "compose: logical backup publication did not complete; staging or one unpaired final path may remain and restore will refuse it" >&2
            exit "$backup_status"
        fi
        prove_assets_converged
        run_resolver_preflight
        run_runtime_smoke "$@"
        docker_mutation_uncertain=false
        docker_mutation_phase=
        echo "canonical Compose logical backup $backup_id published for $project"
        echo "database: $database_backup_dir"
        echo "recovery secrets: $recovery_secrets_dir"
        ;;
    pitr-seal)
        [ -z "$replacement_kms_key_file" ] || snapshot_replacement_kek
        [ -z "$replacement_config_file" ] || snapshot_replacement_config
        if [ "$pitr_ceremony_open" = true ]; then
            require_private_file "$pitr_ceremony_record" pitr-ceremony-record
            run_ceremony_planner ceremony-resume --record "$pitr_ceremony_record" \
                --secret-dir "$secret_dir" --config "$pitr_config_file" --ca "$pitr_ca_enabled" \
                --custody-root "$pitr_custody_root" --project "$project" \
                --generation "$custody_generation" --postgres-image "$postgres_image" \
                --product-image "$product_image" --custodian "$custodian"
            pitr_ceremony_lsn=${bounded_output%% *}
            pitr_switch_phase=${bounded_output#* }
            docker_mutation_uncertain=true
            # Teardown may have taken the failed ceremony's lock over. A
            # switched configuration reaches PostgreSQL only through a recreate.
            docker_mutation_phase=compose-pitr-ceremony-postgres
            if [ "$pitr_switch_phase" = switched ]; then
                start_pitr_postgres --force-recreate "$@"
            else
                start_pitr_postgres --no-recreate "$@"
            fi
            docker_mutation_phase=compose-pitr-writer-stop
            stop_backup_writers "$@"
        else
            [ ! -e "$pitr_custody_dir" ] && [ ! -L "$pitr_custody_dir" ] || {
                echo "compose: custody generation $custody_generation already exists; generations are never overwritten" >&2
                echo "compose: if its ceremony bound a backup and only the writer restart failed, free the lock and run make compose-up" >&2
                exit 73
            }
            prepare_asset_contract "$@"
            prove_assets_converged
            run_resolver_preflight
            run_runtime_smoke "$@"
            prepare_default_recovery_root \
                "$pitr_custody_root" pitr-custody "$default_pitr_custody_root"
            capture_pitr_metadata "$@"
            require_staged_pitr_config "$@"
            run_ceremony_planner seal-check \
                --metadata "$pitr_work_dir/metadata" --secret-dir "$secret_dir" \
                --config "$pitr_config_file" --ca "$pitr_ca_enabled" \
                --custody-root "$pitr_custody_root" --project "$project" \
                --generation "$custody_generation"
            if [ -n "$replacement_config_file" ]; then
                # A wrong credential or a used path is refused while the
                # writers still run.
                run_pitr_path info "$@" > "$pitr_work_dir/replacement-info.json"
                run_bounded 30 "$node_runner" "$script_dir/pitr-recovery.mjs" replacement-preflight \
                    --info "$pitr_work_dir/replacement-info.json"
            fi
            docker_mutation_uncertain=true
            ensure_pitr_stanza "$@"
            [ -z "$replacement_config_file" ] || \
                run_pitr_pgbackrest info "$@" > "$pitr_work_dir/superseded-info.json"
            # Only the ceremony's own commits may fall between the
            # generation's position and its first bound backup. A failure from
            # here on leaves the writers stopped.
            docker_mutation_phase=compose-pitr-writer-stop
            stop_backup_writers "$@"
            docker_mutation_phase=compose-pitr-ceremony
            # The position holds a WAL record of its own, so ceremonies with
            # no writes between them still order strictly.
            create_pitr_restore_point synveda.ceremony "$@"
            pitr_ceremony_lsn=$pitr_point_lsn
            run_ceremony_planner ceremony-open --record "$pitr_ceremony_record" \
                --config "$pitr_config_file" --ca "$pitr_ca_enabled" \
                --project "$project" --generation "$custody_generation" \
                --ceremony-lsn "$pitr_ceremony_lsn" --postgres-image "$postgres_image" \
                --product-image "$product_image" --custodian "$custodian" \
                --custody-root "$pitr_custody_root" \
                --opened-at "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
            pitr_switch_phase=switch
        fi
        docker_mutation_phase=compose-pitr-ceremony
        complete_pitr_ceremony "$@"
        # A rerun may follow a teardown, so compose-up brings the project
        # back whole.
        if [ "$pitr_ceremony_open" = false ]; then
            docker_mutation_phase=compose-pitr-writer-resume
            resume_backup_writers "$@"
        fi
        docker_mutation_uncertain=false
        docker_mutation_phase=
        if [ "$pitr_ceremony_open" = false ]; then
            prove_assets_converged
            run_resolver_preflight
            run_runtime_smoke "$@"
        fi
        echo "custody generation $custody_generation sealed for $project at $pitr_ceremony_lsn; base backup $pitr_bound_label is bound to it"
        [ -z "$replacement_config_file" ] || \
            echo "the superseded repository path keeps the earlier generations' backups, and its configuration stays in $pitr_superseded_root; keep its passphrase and credentials valid until it is removed"
        [ "$pitr_ceremony_open" = false ] || \
            echo "the ceremony finished on a rerun and leaves the writers stopped; run make compose-up"
        echo "move $pitr_custody_dir/custody.svrc to $custodian apart from the bucket; binding.json stays for scheduled backups and marks, and every restore host needs it"
        ;;
    pitr-backup)
        prepare_asset_contract "$@"
        prove_assets_converged
        run_resolver_preflight
        run_runtime_smoke "$@"
        # Refuses before any repository write when an escrowed entry or the
        # repository changed since the newest seal.
        require_staged_pitr_config "$@"
        capture_bounded_output 30 "$node_runner" "$script_dir/pitr-recovery.mjs" \
            generation-check --custody-root "$pitr_custody_root" --secret-dir "$secret_dir" \
            --config "$pitr_config_file" --ca "$pitr_ca_enabled" --project "$project"
        pitr_bound_generation=$bounded_output
        docker_mutation_uncertain=true
        docker_mutation_phase=compose-pitr-check
        run_pitr_pgbackrest check "$@"
        pitr_owner_query postgres "select pg_current_wal_lsn()::text" "$@"
        pitr_backup_since=$bounded_output
        capture_pitr_metadata "$@"
        docker_mutation_phase=compose-pitr-base-backup
        take_pitr_base_backup "$@"
        docker_mutation_phase=compose-pitr-binding
        bind_pitr_backup "$pitr_backup_since" "$@"
        docker_mutation_uncertain=false
        docker_mutation_phase=
        echo "Compose S3 base backup $pitr_bound_label bound to custody generation $pitr_bound_generation for $project"
        ;;
    pitr-mark)
        prepare_asset_contract "$@"
        prove_assets_converged
        record_pitr_mark "$@"
        echo "restore mark $pitr_mark_name recorded at $pitr_mark_lsn for $project; WAL is archived through $pitr_mark_wal"
        ;;
    kek-rewrap)
        prepare_asset_contract "$@"
        prove_assets_converged
        # Writers cache unwrapped keys; stop them so no new envelope is sealed
        # under a generation whose wrapping is moving.
        docker_mutation_uncertain=true
        docker_mutation_phase=compose-kek-writer-stop
        run_bounded 230 "$docker_bin" "$@" stop --timeout 210 gateway worker
        docker_mutation_phase=compose-kek-rewrap
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" run --rm --no-deps kms-rewrap
        docker_mutation_phase=compose-kek-writer-resume
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
            --force-recreate worker gateway
        docker_mutation_uncertain=false
        docker_mutation_phase=
        prove_assets_converged
        run_resolver_preflight
        run_runtime_smoke "$@"
        echo "KEK replacement completed for $project; keep the previous KEK with the recovery sets taken before it"
        ;;
    tenant)
        prepare_asset_contract "$@"
        prove_assets_converged
        tenant_status=0
        if [ "$tenant_writers_stop" = true ]; then
            # Import refuses connected writers; stop them first and bring them
            # back afterwards, after a refusal too. The restored tenant arrives
            # suspended.
            docker_mutation_uncertain=true
            docker_mutation_phase=compose-tenant-writer-stop
            run_bounded 230 "$docker_bin" "$@" stop --timeout 210 gateway worker || \
                tenant_status=$?
        fi
        if [ "$tenant_status" -eq 0 ]; then
            docker_mutation_phase=compose-tenant-lifecycle
            set -f
            # Validated above to glob-free words without whitespace.
            # shellcheck disable=SC2086
            run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
                run --rm --no-deps "$tenant_service" tenant $tenant_arguments || \
                tenant_status=$?
            set +f
        fi
        # A deadline or an unreaped child leaves the one-shot's outcome
        # unknown; leave the writers as they are and the project lock held.
        propagate_bounded_failure "$tenant_status"
        if [ "$lifecycle_child_uncertain" = true ]; then
            [ "$tenant_status" -ne 0 ] || tenant_status=70
            exit "$tenant_status"
        fi
        if [ "$tenant_writers_stop" = true ]; then
            docker_mutation_phase=compose-tenant-writer-resume
            run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
                up --no-build --detach --wait --wait-timeout "$lifecycle_timeout" \
                --force-recreate worker gateway
            docker_mutation_uncertain=false
            docker_mutation_phase=
            if [ "$tenant_status" -ne 0 ]; then
                echo "compose: tenant archive import did not complete; gateway and worker were resumed" >&2
                exit "$tenant_status"
            fi
            prove_assets_converged
            run_resolver_preflight
            run_runtime_smoke "$@"
        fi
        docker_mutation_phase=
        [ "$tenant_status" -eq 0 ] || exit "$tenant_status"
        ;;
    pitr-verify)
        # The one-shot mounts the run's private copy, never the operator's file.
        [ -z "$pitr_verify_config_file" ] || stage_pitr_path_config "$pitr_verify_config_file" superseded
        prepare_asset_contract "$@"
        prove_assets_converged
        if [ -n "$pitr_verify_config_file" ]; then
            verify_superseded_path "$@"
            verified_repository="the superseded path of $pitr_source_project/$custody_generation"
        else
            verify_pitr_repository "$@"
            verified_repository=$project
        fi
        echo "repository verify passed for $verified_repository: the archive and all $pitr_verified_count full backups are valid"
        ;;
    pitr-expire)
        prepare_asset_contract "$@"
        prove_assets_converged
        expire_pitr_window "$@"
        echo "PITR window expiry for $project, authorised by drill $pitr_drill_target of $pitr_drilled_label: $pitr_expiry_summary"
        ;;
    pitr-restore)
        run_pitr_restore "$@"
        echo "PITR restore passed for $project from $pitr_source_project/$custody_generation at $pitr_target (backup $pitr_restore_set, WAL through $pitr_restore_through)"
        echo "restored services remain private and running; reconcile identity and policy before admitting traffic"
        ;;
    restore-smoke)
        run_restore_smoke "$@"
        echo "canonical Compose restore smoke passed for $project from $recovery_source_project/$backup_id"
        echo "restored services remain private and running for inspection"
        ;;
    upgrade-smoke)
        run_upgrade_smoke "$@"
        echo "canonical Compose same-schema product upgrade smoke passed for $project"
        echo "candidate gateway and worker remain running; providers and volumes were not transitioned"
        ;;
    down)
        run_docker_preflight
        prepare_asset_contract "$@"
        browser_volume_present=false
        if [ "$browser_acceptance_profile" = true ]; then
            inspect_project_volume browser-acceptance-state
            browser_volume_present=$checked_volume_present
        fi
        prometheus_volume_present=false
        if [ "$observability_profile" = true ]; then
            inspect_project_volume prometheus-data
            prometheus_volume_present=$checked_volume_present
        fi
        apalis_volume_present=false
        if [ "$apalis_profile" = true ]; then
            inspect_project_volume apalis-data
            apalis_volume_present=$checked_volume_present
        fi
        docker_mutation_uncertain=true
        docker_mutation_phase=compose-down
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            down --timeout "$lifecycle_timeout"
        prove_assets_stopped
        if [ "$browser_acceptance_profile" = true ]; then
            inspect_project_volume browser-acceptance-state
            [ "$checked_volume_present" = "$browser_volume_present" ] || {
                echo "compose: exact project browser-acceptance-state volume changed during down" >&2
                exit 78
            }
            if [ "$browser_volume_present" = true ]; then
                remove_project_volume browser-acceptance-state
            fi
        fi
        if [ "$observability_profile" = true ]; then
            inspect_project_volume prometheus-data
            [ "$checked_volume_present" = "$prometheus_volume_present" ] || {
                echo "compose: exact project prometheus-data volume changed during down" >&2
                exit 78
            }
        fi
        if [ "$apalis_profile" = true ]; then
            inspect_project_volume apalis-data
            [ "$checked_volume_present" = "$apalis_volume_present" ] || {
                echo "compose: exact project apalis-data volume changed during down" >&2
                exit 78
            }
        fi
        docker_mutation_uncertain=false
        docker_mutation_phase=
        echo "canonical Compose services stopped for $project; product data retained"
        ;;
    smoke)
        prepare_asset_contract "$@"
        prove_assets_converged
        run_resolver_preflight
        run_runtime_smoke "$@"
        echo "canonical Compose smoke passed for $project"
        ;;
    restore-acceptance)
        prepare_asset_contract "$@"
        prove_assets_converged
        run_product_acceptance restored "$@"
        echo "canonical Compose restored-target acceptance passed for $project"
        ;;
    restart-gateway)
        prepare_asset_contract "$@"
        prove_assets_converged
        run_resolver_preflight
        # Refuse to turn a pre-existing degraded graph into restart evidence.
        run_runtime_smoke "$@"
        restart_service_name=gateway
        restart_stop_seconds=30
        restart_health_seconds=120
        restart_recovery_services=gateway
        restart_selected_service "$@"
        ;;
    reset)
        [ "${SYNVEDA_CONFIRM_RESET:-}" = "$project" ] || {
            echo "compose: reset requires SYNVEDA_CONFIRM_RESET=$project" >&2
            exit 64
        }
        run_docker_preflight
        prepare_asset_contract "$@"
        if [ "$oidc_mode" = bundled ]; then
            run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/reset-runtime-state.mjs" \
                --mode check --project "$project" \
                --authority-dir "$database_authority_dir" \
                --gate-dir "$keycloak_public_gate_dir"
        fi
        inspect_project_volume postgres-data
        postgres_volume_present=$checked_volume_present
        browser_volume_present=false
        if [ "$browser_acceptance_profile" = true ]; then
            inspect_project_volume browser-acceptance-state
            browser_volume_present=$checked_volume_present
        fi
        prometheus_volume_present=false
        if [ "$observability_profile" = true ]; then
            inspect_project_volume prometheus-data
            prometheus_volume_present=$checked_volume_present
        fi
        apalis_volume_present=false
        if [ "$apalis_profile" = true ]; then
            inspect_project_volume apalis-data
            apalis_volume_present=$checked_volume_present
        fi
        docker_mutation_uncertain=true
        docker_mutation_phase=compose-down-for-reset
        run_bounded "$lifecycle_timeout" "$docker_bin" "$@" \
            down --timeout "$lifecycle_timeout"
        prove_assets_stopped
        docker_mutation_uncertain=false
        docker_mutation_phase=
        inspect_project_volume postgres-data
        [ "$checked_volume_present" = "$postgres_volume_present" ] || {
            echo "compose: exact project postgres-data volume changed during reset" >&2
            exit 78
        }
        if [ "$browser_acceptance_profile" = true ]; then
            inspect_project_volume browser-acceptance-state
            [ "$checked_volume_present" = "$browser_volume_present" ] || {
                echo "compose: exact project browser-acceptance-state volume changed during reset" >&2
                exit 78
            }
        fi
        if [ "$observability_profile" = true ]; then
            inspect_project_volume prometheus-data
            [ "$checked_volume_present" = "$prometheus_volume_present" ] || {
                echo "compose: exact project prometheus-data volume changed during reset" >&2
                exit 78
            }
        fi
        if [ "$apalis_profile" = true ]; then
            inspect_project_volume apalis-data
            [ "$checked_volume_present" = "$apalis_volume_present" ] || {
                echo "compose: exact project apalis-data volume changed during reset" >&2
                exit 78
            }
        fi
        # Remove the credential-bearing fixture state first. If its removal
        # fails, the product database has not yet been touched.
        if [ "$browser_volume_present" = true ]; then
            remove_project_volume browser-acceptance-state
        fi
        if [ "$prometheus_volume_present" = true ]; then
            remove_project_volume prometheus-data
        fi
        if [ "$apalis_volume_present" = true ]; then
            remove_project_volume apalis-data
        fi
        if [ "$postgres_volume_present" = true ]; then
            remove_project_volume postgres-data
        fi
        # An open ceremony's position was in the cluster just removed.
        rm -f -- "$pitr_ceremony_record" || exit 70
        if [ "$oidc_mode" = bundled ]; then
            run_bounded "$lifecycle_timeout" "$node_runner" "$script_dir/reset-runtime-state.mjs" \
                --mode apply --project "$project" \
                --authority-dir "$database_authority_dir" \
                --gate-dir "$keycloak_public_gate_dir"
        fi
        echo "canonical Compose data reset for $project; secrets, issuer and KMS key retained"
        ;;
esac

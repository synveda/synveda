#!/bin/sh
# One isolated PITR restore drill. It restores a custody generation into
# a disposable target project, then verifies the whole repository from that
# target, and each superseded repository path whose configuration it is given.
# It records result, restore duration, the backup it restored, the verifies'
# results and durations and generation age, then removes only that exact
# target. Schedule it with the host's scheduler.
set -eu
umask 077

script_dir=$(CDPATH= cd "$(dirname "$0")" && pwd)
compose_dir=$(dirname "$script_dir")
lifecycle=$script_dir/compose.sh

refuse() {
    echo "pitr-drill: $1" >&2
    exit "${2:-64}"
}

mode_of() {
    stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1" 2>/dev/null
}

source_project=${SYNVEDA_RESTORE_SOURCE_PROJECT:-}
generation=${SYNVEDA_CUSTODY_GENERATION:-}
suffix=${SYNVEDA_PITR_DRILL_SUFFIX:-}
pool=${SYNVEDA_PITR_DRILL_IPV4_POOL:-}
result_root=${SYNVEDA_PITR_DRILL_RESULT_ROOT:-}
repository_config=${SYNVEDA_PITR_DRILL_REPOSITORY_CONFIG:-}
repository_ca=${SYNVEDA_PITR_DRILL_REPOSITORY_CA:-}
recovery_target=${SYNVEDA_PITR_TARGET:-latest}
custody_root=${SYNVEDA_RECOVERY_SECRETS_ROOT:-$compose_dir/backups/secrets/$source_project}
keep_target=${SYNVEDA_PITR_DRILL_KEEP:-false}
superseded_config_dir=${SYNVEDA_PITR_DRILL_SUPERSEDED_CONFIG_DIR:-}
superseded_generations=

[ -n "$source_project" ] && [ -n "$generation" ] || refuse "set SYNVEDA_RESTORE_SOURCE_PROJECT and SYNVEDA_CUSTODY_GENERATION"
case "$suffix" in
    acceptance-drill-[a-z0-9]*) ;;
    *) refuse "SYNVEDA_PITR_DRILL_SUFFIX must start with acceptance-drill-" ;;
esac
[ -n "$pool" ] || refuse "set SYNVEDA_PITR_DRILL_IPV4_POOL to a private /24 unused by the source"
case "$result_root:$repository_config" in
    /*:/*) ;;
    *) refuse "SYNVEDA_PITR_DRILL_RESULT_ROOT and SYNVEDA_PITR_DRILL_REPOSITORY_CONFIG must be absolute" ;;
esac
case "$keep_target" in true|false) ;; *) refuse "SYNVEDA_PITR_DRILL_KEEP must be true|false" ;; esac
[ -d "$result_root" ] && [ ! -L "$result_root" ] && \
    [ "$(mode_of "$result_root")" = 700 ] || refuse "drill result root must be an existing mode-0700 directory" 78
[ -f "$repository_config" ] && [ ! -L "$repository_config" ] || refuse "drill repository configuration is unavailable" 78
binding=$custody_root/$generation/binding.json
[ -f "$binding" ] && [ ! -L "$binding" ] || refuse "custody generation $generation has no binding record" 78
# Each <generation>.conf is the configuration pitr-superseded/<generation>
# keeps on the source; the generation's custody bundle must open it. The
# record holds one entry per file, so their number stays inside the size
# expiry reads.
max_superseded_configs=64
if [ -n "$superseded_config_dir" ]; then
    # compose.sh accepts one spelling of each path.
    while :; do
        case "$superseded_config_dir" in
            /*/) superseded_config_dir=${superseded_config_dir%/} ;;
            *) break ;;
        esac
    done
    case "$superseded_config_dir" in
        /) refuse "SYNVEDA_PITR_DRILL_SUPERSEDED_CONFIG_DIR path was refused" ;;
        /*) ;;
        *) refuse "SYNVEDA_PITR_DRILL_SUPERSEDED_CONFIG_DIR must be absolute" ;;
    esac
    case "$superseded_config_dir" in
        *//*|*/./*|*/../*|*/.|*/..|*[[:space:]]*) refuse "SYNVEDA_PITR_DRILL_SUPERSEDED_CONFIG_DIR path was refused" ;;
    esac
    [ -d "$superseded_config_dir" ] && [ ! -L "$superseded_config_dir" ] && \
        [ "$(mode_of "$superseded_config_dir")" = 700 ] || \
        refuse "superseded configuration directory must be an existing mode-0700 directory" 78
    for superseded_config in "$superseded_config_dir"/* "$superseded_config_dir"/.[!.]* "$superseded_config_dir"/..?*; do
        [ -e "$superseded_config" ] || [ -L "$superseded_config" ] || continue
        superseded_name=${superseded_config##*/}
        superseded_generation=${superseded_name%.conf}
        # The generation grammar compose.sh and the drill record accept.
        case "$superseded_name:$superseded_generation" in
            *.conf:[a-z0-9]*) ;;
            *) refuse "superseded configuration directory may hold only <generation>.conf files" 78 ;;
        esac
        case "$superseded_generation" in
            *[!a-z0-9-]*|*-|*--*) refuse "superseded configuration directory may hold only <generation>.conf files" 78 ;;
        esac
        [ "${#superseded_generation}" -le 64 ] || \
            refuse "superseded configuration directory may hold only <generation>.conf files" 78
        [ -f "$superseded_config" ] && [ ! -L "$superseded_config" ] || \
            refuse "superseded configuration $superseded_name is not a regular file" 78
        superseded_generations="$superseded_generations $superseded_generation"
    done
    set -- $superseded_generations
    [ "$#" -le "$max_superseded_configs" ] || \
        refuse "superseded configuration directory holds more than $max_superseded_configs configurations" 78
fi

runtime=${SYNVEDA_COMPOSE_RUNTIME:-development}
target_project=synveda-$runtime-$suffix
result_file=$result_root/$generation-$suffix.json
[ ! -e "$result_file" ] || refuse "drill result $result_file already exists; choose a new suffix" 73
target_runtime=$compose_dir/runtime/$target_project
[ ! -e "$target_runtime/pitr-restored.json" ] || \
    refuse "drill target $target_project already holds a restore; choose a new suffix" 73

# The target uses its own default project layout, never the source inputs.
# Only the drill's own superseded verifies set the verify pair; inherited, it
# would turn the full verify of the restored repository into another path's.
unset SYNVEDA_SECRETS_DIR SYNVEDA_DATABASE_AUTHORITY_DIR SYNVEDA_KEYCLOAK_PUBLIC_GATE_DIR \
    SYNVEDA_OIDC_ISSUERS_FILE SYNVEDA_CONFIRM_RESET \
    SYNVEDA_PITR_VERIFY_GENERATION SYNVEDA_PITR_VERIFY_CONFIG_FILE
SYNVEDA_COMPOSE_PROJECT_SUFFIX=$suffix
SYNVEDA_COMPOSE_IPV4_POOL=$pool
SYNVEDA_COMPOSE_PROFILES=demo,browser-acceptance
SYNVEDA_PITR_ENABLED=true
SYNVEDA_PITR_TARGET=$recovery_target
SYNVEDA_CONFIRM_RESTORE=$source_project:$generation:$target_project
export SYNVEDA_COMPOSE_PROJECT_SUFFIX SYNVEDA_COMPOSE_IPV4_POOL SYNVEDA_COMPOSE_PROFILES \
    SYNVEDA_PITR_ENABLED SYNVEDA_PITR_TARGET SYNVEDA_CONFIRM_RESTORE

started_at=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
started=$(date -u '+%s')
"$script_dir/generate-secrets.sh" --if-missing >/dev/null
"$script_dir/generate-issuer.sh" --if-missing >/dev/null
if [ ! -e "$target_runtime/pgbackrest.conf" ]; then
    install -m 0600 "$repository_config" "$target_runtime/pgbackrest.conf"
fi
if [ -n "$repository_ca" ] && [ ! -e "$target_runtime/pgbackrest-ca.pem" ]; then
    install -m 0600 "$repository_ca" "$target_runtime/pgbackrest-ca.pem"
fi

# Staged before the restore so a full result root is refused before a target
# exists, not after one that then cannot be removed.
if [ "$keep_target" = false ]; then
    cleanup_log=$(mktemp "$result_root/.pitr-drill-cleanup.XXXXXX") || \
        refuse "drill cleanup log could not be staged" 73
    trap 'rm -f -- "$cleanup_log"' EXIT
fi

status=0
"$lifecycle" pitr-restore || status=$?
duration=$(($(date -u '+%s') - started))
# The full verify reads every retained backup, so it stays outside the timed
# restore; it runs through the restored target's PostgreSQL.
repository_verify=skipped
verify_seconds=null
if [ "$status" -eq 0 ]; then
    verify_started=$(date -u '+%s')
    "$lifecycle" pitr-verify || status=$?
    verify_seconds=$(($(date -u '+%s') - verify_started))
    repository_verify=passed
    [ "$status" -eq 0 ] || repository_verify=failed
fi
# Superseded paths are verified only after a passing restore and current
# verify. A failure holds expiry on the source; the drill itself still passes.
superseded_verify=
superseded_failed=
superseded_success_metrics=
superseded_duration_metrics=
if [ "$repository_verify" = passed ]; then
    # Validated generation names hold no whitespace.
    for superseded_generation in $superseded_generations; do
        superseded_started=$(date -u '+%s')
        if SYNVEDA_PITR_VERIFY_GENERATION=$superseded_generation \
            SYNVEDA_PITR_VERIFY_CONFIG_FILE=$superseded_config_dir/$superseded_generation.conf \
            "$lifecycle" pitr-verify; then
            superseded_result=passed superseded_success=1
        else
            superseded_result=failed superseded_success=0
            superseded_failed="$superseded_failed $superseded_generation"
        fi
        superseded_seconds=$(($(date -u '+%s') - superseded_started))
        superseded_verify="$superseded_verify${superseded_verify:+,}{\"generation\":\"$superseded_generation\",\"result\":\"$superseded_result\",\"seconds\":$superseded_seconds}"
        superseded_success_metrics="${superseded_success_metrics}synveda_pitr_drill_superseded_verify_success{generation=\"$superseded_generation\"} $superseded_success
"
        superseded_duration_metrics="${superseded_duration_metrics}synveda_pitr_drill_superseded_verify_duration_seconds{generation=\"$superseded_generation\"} $superseded_seconds
"
    done
fi
finished_at=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
# Expiry needs the restored backup's label.
backup_label=$(sed -n 's/.*"backup_label":"\([0-9]\{8\}-[0-9]\{6\}F\)".*/\1/p' \
    "$target_runtime/pitr-restored.json" 2>/dev/null || true)
backup_label_json=null
[ -z "$backup_label" ] || backup_label_json=\"$backup_label\"

# Reset removes the target whether or not down passed; a failed down is
# reported but does not mean the target remains.
cleanup_status=0
target_removed=true
if [ "$keep_target" = false ]; then
    "$lifecycle" down > "$cleanup_log" 2>&1 || cleanup_status=$?
    SYNVEDA_CONFIRM_RESET=$target_project "$lifecycle" reset >> "$cleanup_log" 2>&1 || {
        cleanup_status=$?
        target_removed=false
    }
fi

result=passed
passed_at=\"$finished_at\"
# The full verify runs only after a passing restore.
[ "$repository_verify" = passed ] || { result=failed; passed_at=null; }
created_at=$(sed -n 's/.*"created_at":"\([0-9TZ:-]*\)".*/\1/p' "$binding")
generation_age=
if [ -n "$created_at" ]; then
    generation_age=$(($(date -u '+%s') - $(date -u -d "$created_at" '+%s' 2>/dev/null || echo "$started")))
fi
record_temp=$(mktemp "$result_root/.pitr-drill-record.XXXXXX")
printf '{"format":"synveda-pitr-drill-v4","source_project":"%s","generation":"%s","backup_label":%s,"target_project":"%s","recovery_target":"%s","started_at":"%s","finished_at":"%s","passed_at":%s,"duration_seconds":%s,"repository_verify":"%s","repository_verify_seconds":%s,"result":"%s","exit_status":%s,"cleanup_status":%s,"generation_created_at":"%s","generation_age_seconds":%s,"superseded_verify":[%s]}\n' \
    "$source_project" "$generation" "$backup_label_json" "$target_project" \
    "$recovery_target" "$started_at" "$finished_at" "$passed_at" "$duration" \
    "$repository_verify" "$verify_seconds" "$result" "$status" \
    "$cleanup_status" "$created_at" "${generation_age:-null}" "$superseded_verify" > "$record_temp"
# Expiry reads every visible record, so a record appears only whole.
mv -f "$record_temp" "$result_file"
metrics=$result_root/pitr-drill.prom
success_time=$(sed -n 's/^synveda_pitr_drill_last_success_timestamp_seconds //p' "$metrics" 2>/dev/null || true)
case "$success_time" in *[!0-9]*) success_time= ;; esac
[ "$result" = failed ] || success_time=$(date -u '+%s')
metrics_temp=$(mktemp "$result_root/.pitr-drill.prom.XXXXXX")
{
    echo "# HELP synveda_pitr_drill_success Whether the last isolated PITR restore drill passed its restore and full-repository verify."
    echo "# TYPE synveda_pitr_drill_success gauge"
    echo "synveda_pitr_drill_success $([ "$result" = passed ] && echo 1 || echo 0)"
    echo "# HELP synveda_pitr_drill_duration_seconds Wall time of the last drill's restore, first command to browser login."
    echo "# TYPE synveda_pitr_drill_duration_seconds gauge"
    echo "synveda_pitr_drill_duration_seconds $duration"
    if [ "$repository_verify" != skipped ]; then
        echo "# HELP synveda_pitr_drill_repository_verify_success Whether the last drill's full-repository verify passed."
        echo "# TYPE synveda_pitr_drill_repository_verify_success gauge"
        echo "synveda_pitr_drill_repository_verify_success $([ "$repository_verify" = passed ] && echo 1 || echo 0)"
        echo "# HELP synveda_pitr_drill_repository_verify_duration_seconds Wall time of the last drill's full-repository verify."
        echo "# TYPE synveda_pitr_drill_repository_verify_duration_seconds gauge"
        echo "synveda_pitr_drill_repository_verify_duration_seconds $verify_seconds"
    fi
    if [ -n "$superseded_verify" ]; then
        echo "# HELP synveda_pitr_drill_superseded_verify_success Whether the last drill's verify of each superseded repository path passed."
        echo "# TYPE synveda_pitr_drill_superseded_verify_success gauge"
        printf '%s' "$superseded_success_metrics"
        echo "# HELP synveda_pitr_drill_superseded_verify_duration_seconds Wall time of the last drill's verify of each superseded repository path."
        echo "# TYPE synveda_pitr_drill_superseded_verify_duration_seconds gauge"
        printf '%s' "$superseded_duration_metrics"
    fi
    echo "# HELP synveda_pitr_drill_generation_age_seconds Age of the custody generation the last drill restored."
    echo "# TYPE synveda_pitr_drill_generation_age_seconds gauge"
    echo "synveda_pitr_drill_generation_age_seconds ${generation_age:-0}"
    if [ "$keep_target" = false ]; then
        echo "# HELP synveda_pitr_drill_target_removed Whether the last drill removed its disposable target."
        echo "# TYPE synveda_pitr_drill_target_removed gauge"
        echo "synveda_pitr_drill_target_removed $([ "$target_removed" = true ] && echo 1 || echo 0)"
    fi
    if [ -n "$success_time" ]; then
        echo "# HELP synveda_pitr_drill_last_success_timestamp_seconds When a drill last passed."
        echo "# TYPE synveda_pitr_drill_last_success_timestamp_seconds gauge"
        echo "synveda_pitr_drill_last_success_timestamp_seconds $success_time"
    fi
} > "$metrics_temp"
mv -f "$metrics_temp" "$metrics"
echo "pitr-drill: $result in ${duration}s for $source_project/$generation (backup ${backup_label:-none}, repository verify $repository_verify) into $target_project; record $result_file"
if [ -n "$superseded_failed" ]; then
    echo "pitr-drill: the verify of the superseded repository path of${superseded_failed} failed; expiry on the source waits for a drill that verifies every superseded path" >&2
fi
[ "$cleanup_status" -eq 0 ] || cat -- "$cleanup_log" >&2
if [ "$target_removed" = false ]; then
    echo "pitr-drill: disposable target $target_project was not removed (status $cleanup_status); inspect it" >&2
    [ "$status" -ne 0 ] || status=70
fi
exit "$status"

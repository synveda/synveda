#!/bin/sh
# Shared exact-project exclusion for Compose lifecycle and authority-file writers.
# The caller must set absolute compose_dir and validated project first.

project_lock_owned=false
project_lock_inherited=false
project_lock_taken_over_phase=
project_lock_taken_over_endpoint=
project_lock_takeover_pending=false
project_lock_claim_file=
project_lock_claim_identity=
project_lock_identity=
project_lock_root=/tmp/.synveda-compose-locks-$(id -u)
project_lock_file=$project_lock_root/$project.lock
project_lock_takeover_file=$project_lock_root/.$project.takeover
project_lock_definite_failure=retained-after-definite-docker-failure

project_lock_mode() {
    stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1" 2>/dev/null
}

project_lock_owner_id() {
    stat -c '%u' "$1" 2>/dev/null || stat -f '%u' "$1" 2>/dev/null
}

project_lock_file_identity() {
    stat -c '%d:%i' "$1" 2>/dev/null || stat -f '%d:%i' "$1" 2>/dev/null
}

require_project_lock_root() {
    [ ! -L "$project_lock_root" ] && [ -d "$project_lock_root" ] && \
        [ "$(project_lock_mode "$project_lock_root")" = 700 ] && \
        [ "$(project_lock_owner_id "$project_lock_root")" = "$(id -u)" ] || {
        echo "project-lock: private runtime directory metadata was refused" >&2
        return 73
    }
}

ensure_project_lock_root() {
    if [ -e "$project_lock_root" ] || [ -L "$project_lock_root" ]; then
        require_project_lock_root
        return
    fi
    if ! mkdir -m 700 -- "$project_lock_root" 2>/dev/null; then
        require_project_lock_root
        return
    fi
    chmod 700 "$project_lock_root"
    require_project_lock_root
}

project_lock_file_is_private() {
    [ ! -L "$1" ] && [ -f "$1" ] && [ "$(project_lock_mode "$1")" = 600 ] && \
        [ "$(project_lock_owner_id "$1")" = "$(id -u)" ]
}

project_lock_owner_pid() {
    case "$1" in
        "$project":*) ;;
        *) return 1 ;;
    esac
    case "${1#"$project":}" in
        ''|0*|*[!0-9]*) return 1 ;;
    esac
    printf '%s\n' "${1#"$project":}"
}

require_project_lock_file() {
    required_lock_file=$1
    required_lock_owner=$2
    project_lock_file_is_private "$required_lock_file" || {
        echo "project-lock: lock owner metadata was refused" >&2
        return 73
    }
    recorded_lock_owner=
    IFS= read -r recorded_lock_owner < "$required_lock_file" || recorded_lock_owner=
    [ "$recorded_lock_owner" = "$required_lock_owner" ] || {
        echo "project-lock: lock owner was refused" >&2
        return 73
    }
}

discard_project_lock_claim() {
    [ -n "$project_lock_claim_file" ] || return 0
    if [ -e "$project_lock_claim_file" ] || [ -L "$project_lock_claim_file" ]; then
        require_project_lock_file "$project_lock_claim_file" \
            "${project_lock_owner:-}" || return 73
        if [ -n "$project_lock_claim_identity" ]; then
            [ "$(project_lock_file_identity "$project_lock_claim_file")" = \
                "$project_lock_claim_identity" ] || return 73
        fi
        rm -f -- "$project_lock_claim_file" || return 73
    fi
    project_lock_claim_file=
    project_lock_claim_identity=
}

# The marker is a hard link to this process's claim, so a matching identity
# proves the marker is this process's own and no other takeover's.
discard_own_takeover_marker() {
    [ -n "$project_lock_claim_identity" ] && \
        [ "$(project_lock_file_identity "$project_lock_takeover_file" 2>/dev/null || true)" = \
            "$project_lock_claim_identity" ] && rm -f -- "$project_lock_takeover_file"
}

project_lock_endpoint_is_local() {
    case "$1" in
        unix:///*) ;;
        *) return 1 ;;
    esac
    case "$1" in
        *[[:space:]]*) return 1 ;;
    esac
}

# compose.sh appends this line when a Docker command failed on its own and
# every bounded child was reaped, so only teardown is left to observe state.
# The endpoint binds that teardown to the daemon whose state is uncertain.
record_definite_failure_lock() {
    case "$1" in
        ''|*[!a-z0-9-]*) return 1 ;;
    esac
    project_lock_endpoint_is_local "$2" || return 1
    adopt_published_project_lock && [ "$project_lock_owned" = true ] && \
        require_project_lock_file "$project_lock_file" "$project_lock_owner" && \
        [ "$(project_lock_file_identity "$project_lock_file")" = "$project_lock_identity" ] && \
        printf '%s %s %s\n' "$project_lock_definite_failure" "$1" "$2" >> "$project_lock_file"
}

# Teardown takes over a lock kept after a definite failure once the process
# that kept it has exited. Any other kept lock still needs the operator.
take_over_definite_failure_lock() {
    project_lock_file_is_private "$project_lock_file" || return 1
    kept_identity=$(project_lock_file_identity "$project_lock_file") || return 1
    { IFS= read -r kept_owner && IFS= read -r kept_reason && \
        ! IFS= read -r kept_extra; } < "$project_lock_file" || return 1
    kept_pid=$(project_lock_owner_pid "$kept_owner") || return 1
    kept_failure=${kept_reason#"$project_lock_definite_failure "}
    [ "$kept_failure" != "$kept_reason" ] || return 1
    kept_phase=${kept_failure%% *}
    kept_endpoint=${kept_failure#"$kept_phase "}
    [ "$kept_endpoint" != "$kept_failure" ] || return 1
    case "$kept_phase" in
        ''|*[!a-z0-9-]*) return 1 ;;
    esac
    project_lock_endpoint_is_local "$kept_endpoint" || return 1
    if kill -0 "$kept_pid" 2>/dev/null; then
        echo "project-lock: PID $kept_pid that kept the lock is still running" >&2
        return 1
    fi
    # A second link to the claim serialises takeovers; ordinary acquisition
    # still fails while the lock path exists.
    if ! ln "$project_lock_claim_file" "$project_lock_takeover_file" 2>/dev/null; then
        echo "project-lock: another takeover of $project is running or was interrupted" >&2
        return 1
    fi
    # Published before the swap so a signal from here until the caller
    # records the takeover keeps the lock instead of releasing it.
    project_lock_taken_over_phase=$kept_phase
    project_lock_taken_over_endpoint=$kept_endpoint
    project_lock_takeover_pending=true
    if ! { [ "$(project_lock_file_identity "$project_lock_file" 2>/dev/null || true)" = \
        "$kept_identity" ] && \
        mv -f -- "$project_lock_claim_file" "$project_lock_file"; }; then
        project_lock_taken_over_phase=
        project_lock_taken_over_endpoint=
        project_lock_takeover_pending=false
    fi
    # After the swap the marker serialises nothing; cleanup retries it.
    discard_own_takeover_marker 2>/dev/null || true
    [ "$project_lock_takeover_pending" = true ] || return 1
    echo "project-lock: took over the lock PID $kept_pid kept after a definite Docker failure ($kept_phase)" >&2
}

acquire_project_lock() {
    case "${SYNVEDA_INTERNAL_PROJECT_LOCK_FILE+x}:${SYNVEDA_INTERNAL_PROJECT_LOCK_OWNER+x}" in
        :) ;;
        x:x)
            [ "$SYNVEDA_INTERNAL_PROJECT_LOCK_FILE" = "$project_lock_file" ] || {
                echo "project-lock: inherited lock path was refused" >&2
                return 73
            }
            inherited_lock_pid=$(project_lock_owner_pid \
                "$SYNVEDA_INTERNAL_PROJECT_LOCK_OWNER") || inherited_lock_pid=invalid
            # Bounded lifecycle children sit below the deadline runner, so the
            # lock owner is an ancestor rather than necessarily the immediate
            # parent. The exact marker plus a live owner remains the capability;
            # same-UID processes could unlink the advisory file regardless.
            [ "$inherited_lock_pid" != invalid ] && \
                require_project_lock_file "$project_lock_file" \
                    "$SYNVEDA_INTERNAL_PROJECT_LOCK_OWNER" && \
                kill -0 "$inherited_lock_pid" 2>/dev/null || {
                echo "project-lock: inherited lock owner was refused" >&2
                return 73
            }
            project_lock_inherited=true
            return
            ;;
        *)
            echo "project-lock: partial inherited lock state was refused" >&2
            return 73
            ;;
    esac

    old_umask=$(umask)
    umask 077
    ensure_project_lock_root || {
        umask "$old_umask"
        return 73
    }
    project_lock_owner=$project:$$
    project_lock_claim_file=$(mktemp \
        "$project_lock_root/.$project.claim.XXXXXX") || {
        umask "$old_umask"
        echo "project-lock: lock claim could not be staged" >&2
        return 73
    }
    chmod 600 "$project_lock_claim_file" || {
        umask "$old_umask"
        echo "project-lock: lock claim could not be staged" >&2
        return 73
    }
    if ! printf '%s\n' "$project_lock_owner" > "$project_lock_claim_file" || \
        ! require_project_lock_file "$project_lock_claim_file" "$project_lock_owner"; then
        discard_project_lock_claim 2>/dev/null || true
        umask "$old_umask"
        echo "project-lock: lock owner could not be recorded" >&2
        return 73
    fi
    project_lock_claim_identity=$(project_lock_file_identity \
        "$project_lock_claim_file") || {
        umask "$old_umask"
        echo "project-lock: lock claim identity was unavailable" >&2
        return 73
    }
    if ! ln "$project_lock_claim_file" "$project_lock_file" 2>/dev/null && \
        ! { [ "${1:-}" = teardown ] && take_over_definite_failure_lock; }; then
        discard_project_lock_claim 2>/dev/null || true
        umask "$old_umask"
        echo "project-lock: another lifecycle or authority action owns $project" >&2
        return 75
    fi
    if ! require_project_lock_file "$project_lock_file" "$project_lock_owner" || \
        [ "$(project_lock_file_identity "$project_lock_file" 2>/dev/null || true)" != \
            "$project_lock_claim_identity" ]; then
        umask "$old_umask"
        echo "project-lock: lock publication state was refused" >&2
        return 73
    fi
    project_lock_identity=$project_lock_claim_identity
    project_lock_owned=true
    if ! discard_project_lock_claim; then
        umask "$old_umask"
        echo "project-lock: private lock claim cleanup failed" >&2
        return 73
    fi
    umask "$old_umask"
    SYNVEDA_INTERNAL_PROJECT_LOCK_FILE=$project_lock_file
    SYNVEDA_INTERNAL_PROJECT_LOCK_OWNER=$project_lock_owner
    export SYNVEDA_INTERNAL_PROJECT_LOCK_FILE SYNVEDA_INTERNAL_PROJECT_LOCK_OWNER
}

# A claim that ln or a takeover swap published belongs to this process even
# when a signal arrives before acquire records the ownership.
adopt_published_project_lock() {
    if [ "$project_lock_owned" != true ] && \
        [ -n "$project_lock_claim_identity" ] && \
        [ ! -L "$project_lock_file" ] && [ -f "$project_lock_file" ] && \
        [ "$(project_lock_file_identity "$project_lock_file" 2>/dev/null || true)" = \
            "$project_lock_claim_identity" ]; then
        require_project_lock_file "$project_lock_file" \
            "${project_lock_owner:-}" || return 73
        project_lock_identity=$project_lock_claim_identity
        project_lock_owned=true
    fi
}

release_project_lock() {
    adopt_published_project_lock || return 73
    if [ "$project_lock_owned" = true ]; then
        require_project_lock_file "$project_lock_file" "$project_lock_owner" || return 73
        [ "$(project_lock_file_identity "$project_lock_file")" = \
            "$project_lock_identity" ] || {
            echo "project-lock: lock ownership changed; refusing release" >&2
            return 73
        }
        rm -f -- "$project_lock_file" || return 73
        project_lock_owned=false
    fi
    discard_project_lock_claim || return 73
    unset SYNVEDA_INTERNAL_PROJECT_LOCK_FILE SYNVEDA_INTERNAL_PROJECT_LOCK_OWNER
}

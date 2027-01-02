#!/bin/sh
# Runs a command in the product image's Rust builder. A binary linked on the
# hosted runner needs that runner's glibc, which rises when GitHub moves the label.
set -eu
image=rust:1.96.0-bookworm@sha256:5e2214abe154fe26e39f64488952e5c991eeed1d6d6da7cc8381ae83927f0cfc
version=${image#rust:}
cargo_home="${CARGO_HOME:-$HOME/.cargo}"
mkdir -p "$cargo_home"
# RUSTUP_TOOLCHAIN stops rustup fetching rust-toolchain.toml's extra components on every run.
exec docker run --rm --user "$(id -u):$(id -g)" \
  --volume "$PWD:$PWD" --workdir "$PWD" \
  --volume "$cargo_home:$cargo_home" --env "CARGO_HOME=$cargo_home" \
  --volume "$RUNNER_TEMP:$RUNNER_TEMP" --env "HOME=$RUNNER_TEMP" \
  --env "PATH=$RUNNER_TEMP/synveda-auditable/bin:/usr/local/cargo/bin:/usr/local/bin:/usr/bin:/bin" \
  --env "RUSTUP_TOOLCHAIN=${version%%-*}" --env SQLX_OFFLINE --env CARGO_HTTP_MULTIPLEXING \
  "$image" "$@"

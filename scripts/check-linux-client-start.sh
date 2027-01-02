#!/bin/sh
# Starts the packaged client's two executables on the oldest Linux releases it supports.
set -eu
[ "$#" -eq 1 ] || { echo "usage: check-linux-client-start.sh ARCHIVE" >&2; exit 2; }
scratch="$(mktemp -d "$RUNNER_TEMP/synveda-linux-start.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT
tar -xzf "$1" -C "$scratch"

# glibc 2.34 (the RHEL 9 family), then glibc 2.35 with OpenSSL 3.0.2.
for image in \
  almalinux:9@sha256:02df05719ef287ebd0df0a1eedb9172a00bd70703aed7b25660e426b8e0d6047 \
  ubuntu:22.04@sha256:f8094bc50f643efc04935a4bc01e4050c7e117cfaefc6653c8215aa876f7762f; do
  docker run --rm --network none --volume "$scratch/client:/client:ro" "$image" \
    sh -c '/client/bin/synveda --version && /client/plugin/synveda/runtime/node --version'
  echo "the client starts on ${image%@*}"
done

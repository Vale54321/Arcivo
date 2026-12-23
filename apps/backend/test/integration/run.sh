#!/usr/bin/env bash
# Starts PostgreSQL and Valkey, runs the integration tests against the built
# backend and removes everything again. Arguments are passed on to `node --test`.
set -euo pipefail

cd "$(dirname "$0")"

compose=(docker compose --project-name "arcivo-integration-$$-$RANDOM" --file compose.yml)

cleanup() {
  local status=$?
  trap - EXIT
  "${compose[@]}" down --volumes --timeout 5 || true
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

port() {
  local address
  address=$("${compose[@]}" port "$1" "$2")
  echo "${address##*:}"
}

"${compose[@]}" up --detach --wait

TEST_DB_PORT=$(port database 5432)
TEST_REDIS_PORT=$(port redis 6379)
export TEST_DB_PORT TEST_REDIS_PORT

node --test --test-concurrency=1 "$@" ./*.test.mjs

#!/usr/bin/env bash
# Builds the production image, starts it with all services and runs the
# Playwright tests against it. Arguments are passed on to `playwright test`.
# Everything worth looking at ends up in apps/e2e/artifacts.
set -euo pipefail

cd "$(dirname "$0")/../.."

project="${E2E_PROJECT_NAME:-arcivo-e2e-$$}"
artifacts=apps/e2e/artifacts
staged_client=apps/backend/src/client
compose=(docker compose --project-name "$project" --file compose.test.yml --profile test)

cleanup() {
  local status=$?
  trap - EXIT
  rm -rf "$staged_client"
  mkdir -p "$artifacts"
  "${compose[@]}" logs --no-color --timestamps >"$artifacts/services.log" 2>&1 || true
  "${compose[@]}" down --volumes --remove-orphans --rmi local --timeout 5 || true
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

rm -rf "$artifacts"

# Not through Nx: its cache ignores PUBLIC_API_BASE_URL and could return a
# frontend that was built for another API address.
PUBLIC_API_BASE_URL=/api npm run build --workspace frontend
rm -rf "$staged_client"
cp -R apps/frontend/build "$staged_client"

"${compose[@]}" build
"${compose[@]}" up --detach --wait backend

# The container is kept until its results are copied. A bind mount would not
# work with the remote Docker daemon in CI.
status=0
"${compose[@]}" run --name "$project-tests" playwright "$@" || status=$?
docker cp "$project-tests:/e2e/artifacts/." "$artifacts"
exit "$status"

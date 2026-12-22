#!/usr/bin/env bash
# From the repository root, run with bash tests/coverage.sh (Node 26).
set -eu
cd "$(dirname "$0")/.."
exec node --import ./tests/helpers/coverage.mjs --test --experimental-test-coverage \
  --test-coverage-include='extension/*' --test-coverage-include-all \
  --test-coverage-lines=95 --test-coverage-branches=90 --test-coverage-functions=90 \
  tests/*.mjs

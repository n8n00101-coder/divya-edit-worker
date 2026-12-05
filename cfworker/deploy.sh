#!/bin/sh
# Deploy divya.js through the safe helper only.
# The helper sends the STATE Durable Object + AI bindings on every
# deploy; a raw script PUT with keep_bindings once dropped STATE.
set -eu
cd "$(dirname "$0")"
exec python3 "$HOME/workspace/custom-connectors/custom.cloudflare/bin/deploy_worker.py" deploy-divya --module "$PWD/divya.js"

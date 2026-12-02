#!/bin/sh
# sandlab demo: tests, then the headless ASCII scene. No install step.
set -e
cd "$(dirname "$0")"

echo "== tests =="
node --test tests/sim.test.mjs

echo ""
echo "== headless demo =="
node bin/demo.mjs

echo ""
echo "== web playground =="
echo "node server.js  ->  http://localhost:4198"

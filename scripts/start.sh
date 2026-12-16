#!/bin/sh
# The start of the image, the same on every environment (ADR 0016): the migrations first, and the
# application only when they have succeeded. Until it listens, /health does not answer, so the
# platform keeps the traffic on the previous version; a failed migration ends the container.
set -eu

node_modules/.bin/prisma migrate deploy
# In the background: an index can take longer than a platform waits for a start.
node scripts/db-indexes.mjs &
exec node dist/main.js

#!/bin/sh
# Sync the baked theme into the content volume, then hand over to Ghost's own entrypoint.
set -e
CONTENT="${GHOST_CONTENT:-/var/lib/ghost/content}"
mkdir -p "$CONTENT/themes"
rm -rf "$CONTENT/themes/acuity.next"
cp -R /opt/acuity-theme/acuity "$CONTENT/themes/acuity.next"
rm -rf "$CONTENT/themes/acuity"
mv "$CONTENT/themes/acuity.next" "$CONTENT/themes/acuity"
exec docker-entrypoint.sh "$@"

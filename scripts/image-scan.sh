#!/bin/sh
# Runs inside the gitleaks container of scripts/image-check.sh, with `docker save` on its input:
# unpacks every layer on its own, so that a file a later layer deletes is still read, keeps the
# JSON blobs (the configuration with the environment and the history) and scans all of it.
set -eu

mkdir -p /tmp/save /tmp/scan
tar -xf - -C /tmp/save
for blob in /tmp/save/blobs/sha256/*; do
    name=$(basename "$blob")
    if [ "$(head -c 1 "$blob")" = '{' ]; then
        cp "$blob" "/tmp/scan/$name.json"
    else
        # A layer that cannot be unpacked fails the check: it would pass unread.
        mkdir "/tmp/scan/$name"
        tar -xf "$blob" -C "/tmp/scan/$name"
    fi
done
exec gitleaks dir /tmp/scan --no-banner --redact --verbose

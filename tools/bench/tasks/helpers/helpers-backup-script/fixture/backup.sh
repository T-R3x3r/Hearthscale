#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
mkdir -p backup
for f in notes/*.txt; do
  echo "copying $f"
  sleep 9
  cp "$f" backup/
done
echo "backup finished $(date +%F)" > backup/backup.log
echo done

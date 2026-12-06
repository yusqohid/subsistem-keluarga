#!/usr/bin/env bash
set -euo pipefail

# Backup harian otomatis pukul 02:00 WIB (retensi minimal 30 hari)
BACKUP_DIR="${BACKUP_DIR:-/var/backups/subsistem-keluarga}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"

mkdir -p "$BACKUP_DIR/pg" "$BACKUP_DIR/minio"

pg_dump --format=custom --file="$BACKUP_DIR/pg/subsistem_keluarga_${TIMESTAMP}.dump" "${DATABASE_URL:?DATABASE_URL wajib diset}"

if command -v mc >/dev/null 2>&1; then
  mc mirror --overwrite "local/${MINIO_BUCKET_NAME:-dokumen-keluarga}" "$BACKUP_DIR/minio/${TIMESTAMP}"
fi

find "$BACKUP_DIR/pg" -type f -name "*.dump" -mtime "+${RETENTION_DAYS}" -delete
echo "Backup selesai pada ${TIMESTAMP}"

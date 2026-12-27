#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/../.."
# 어떤 이유로든 실패하면 알린다. 알림이 실패해도 종료 코드는 그대로다.
trap 'status=$?; [ "$status" -eq 0 ] || sh scripts/deploy/alert.sh "DB 백업이 실패했어요. 서버에서 백업 출력을 확인해 주세요." || true; exit "$status"' EXIT
# 신호로 끊겨도 위 trap을 거친다. dash는 신호로 죽을 때 EXIT trap을 돌리지 않는다.
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
test -f infra/deploy/.env || { echo 'Create infra/deploy/.env first.' >&2; exit 1; }
# 지우는 기준은 운영자가 정한다. 비어 있으면 지우지 않는다. 잘못 적은 값으로 백업까지 막지 않도록 지우기만 건너뛴다.
keep_days=$(sed -n 's/^BACKUP_KEEP_DAYS=//p' infra/deploy/.env | tail -n 1 | tr -d ' \r')
backup_dir=infra/deploy/backups
mkdir -p "$backup_dir"
backup_file="$backup_dir/timeflow-$(date -u +%Y%m%dT%H%M%SZ).sql"
if docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml exec -T db \
    sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump -u timeflow --single-transaction --no-tablespaces timeflow' \
    > "$backup_file.partial"; then
    test -s "$backup_file.partial"
    mv "$backup_file.partial" "$backup_file"
    printf 'Database backup saved: %s\n' "$backup_file"
    # 새 백업을 저장한 뒤에만 오래된 덤프를 지운다. 이 스크립트가 만든 이름만 고른다.
    case "$keep_days" in
        '') ;;
        *[!0-9]*|0*|?????*) echo 'BACKUP_KEEP_DAYS must be a whole number of days from 1 to 9999; old dumps kept.' >&2 ;;
        *) find "$backup_dir" -maxdepth 1 -type f -name 'timeflow-*T*Z.sql' -mtime "+$((keep_days - 1))" -exec rm -f {} \; -exec printf 'Old backup removed: %s\n' {} \; ;;
    esac
else
    echo 'Backup failed; do not proceed with deployment.' >&2
    exit 1
fi

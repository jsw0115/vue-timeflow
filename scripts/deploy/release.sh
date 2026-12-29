#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
if [ "$#" -lt 1 ]; then
    echo 'Usage: sh scripts/deploy/release.sh <full-commit-sha> [--https] [--rolling]' >&2
    exit 1
fi
if ! printf '%s' "$1" | grep -Eq '^[0-9a-f]{40}$'; then
    echo 'Use the full 40-character commit SHA from a successful pipeline.' >&2
    exit 1
fi
export IMAGE_TAG="$1"
shift
https_mode=0
rolling=0
for option; do
    case "$option" in
        --https) https_mode=1 ;;
        --rolling) rolling=1 ;;
        *) echo 'Only --https and --rolling are supported.' >&2; exit 1 ;;
    esac
done
test -f infra/deploy/.env || { echo 'Create infra/deploy/.env first.' >&2; exit 1; }
compose() {
    if [ "$https_mode" = 1 ]; then
        docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml -f infra/deploy/compose.https.yml "$@"
    else
        docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml "$@"
    fi
}
compose config --quiet
compose pull
if [ -n "$(compose ps --all -q db)" ]; then
    sh scripts/deploy/backup.sh
fi
# 감시 컨테이너(uid 65534)가 읽어야 한다. umask 077로 받은 파일은 소유자만 읽을 수 있다. 여기에는 비밀값이 없다.
chmod -R go+rX scripts/deploy || echo 'Could not make scripts/deploy readable; check it if the watch service restarts.' >&2
# 감시는 백업의 파일 이름과 수정 시각만 본다. 안의 항목을 소유자만 쓰게 좁힌 것을 확인한 뒤에만 폴더를 연다.
# up보다 앞이어야 한다. 폴더가 없으면 Docker가 다른 소유자로 만든다. 끝의 /는 폴더가 심볼릭 링크여도 안을 보게 한다.
{ mkdir -p infra/deploy/backups \
    && find infra/deploy/backups/ -mindepth 1 ! -type l -exec chmod go-rwx {} + \
    && [ -z "$(find infra/deploy/backups/ -mindepth 1 ! -type l \( -perm -040 -o -perm -004 \))" ] \
    && chmod go+rx infra/deploy/backups; } || echo 'Could not open infra/deploy/backups to the watch service; the missing-backup alert may fire by mistake.' >&2
# 새 API를 옆에 띄워 준비된 뒤 앞의 것을 끈다. 두 판이 잠시 같은 DB를 쓰므로, 앞 판이 새 스키마에서도 돌 때만 --rolling을 준다.
old_api=$(compose ps -q api)
if [ "$rolling" = 1 ] && [ -n "$old_api" ]; then
    if ! compose up -d --wait --wait-timeout 240 --no-deps --no-recreate --scale api=2 api; then
        for id in $(compose ps --all -q api); do
            case "$old_api" in *"$id"*) ;; *) docker rm -f "$id" >/dev/null ;; esac
        done
        echo 'New API did not become healthy; the previous API keeps serving.' >&2
        exit 1
    fi
    # Nginx가 새 API의 주소를 알 때까지 기다린다(nginx.conf의 resolver valid=10s).
    sleep 11
    # shellcheck disable=SC2086
    docker stop --time 30 $old_api >/dev/null
    # shellcheck disable=SC2086
    docker rm $old_api >/dev/null
fi
compose up -d --wait --wait-timeout 240
# Update only after the new release is healthy; a failed release keeps its old state.
umask 077
mkdir -p infra/deploy/backups
next_env=$(mktemp infra/deploy/backups/.env-next.XXXXXX)
awk -v tag="$IMAGE_TAG" '
    /^IMAGE_TAG=/ { print "IMAGE_TAG=" tag; found=1; next }
    { print }
    END { if (!found) print "IMAGE_TAG=" tag }
' infra/deploy/.env > "$next_env"
mv "$next_env" infra/deploy/.env
printf '%s\n' "$IMAGE_TAG" > infra/deploy/.release-state
echo "Healthy release: $IMAGE_TAG"
echo 'IMAGE_TAG persisted in infra/deploy/.env; database volumes retained.'

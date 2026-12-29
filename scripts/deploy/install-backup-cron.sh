#!/bin/sh
# 매일 04:00 DB 백업을 이 계정의 crontab에 한 줄로 등록한다. 다른 줄은 바꾸지 않는다.
set -eu
umask 077
# crontab의 오류 문장을 영어로 받고, 한글이 든 줄도 바이트 그대로 다룬다
export LC_ALL=C
cd "$(dirname "$0")/../.."
script="$(pwd -P)/scripts/deploy/backup.sh"
stop() { printf '%s\n' "$1" >&2; exit 1; }
for name in crontab docker; do command -v "$name" >/dev/null || stop "$name 명령을 찾지 못했어요."; done
test -f infra/deploy/.env || stop 'infra/deploy/.env를 먼저 만들어 주세요.'
docker_dir=$(dirname "$(command -v docker)")
# cron은 %를 줄바꿈으로 읽고, 작은따옴표는 등록하는 줄의 따옴표를 끊는다
case "$script$docker_dir" in *[\'%]*) stop "저장소나 docker 폴더 경로에 ' 또는 %가 있어 등록하지 않았어요." ;; esac
# release.sh와 같은 명령이다. 안의 항목을 좁힌 뒤에만 감시가 볼 수 있게 폴더를 연다
{ mkdir -p infra/deploy/backups \
    && find infra/deploy/backups/ -mindepth 1 ! -type l -exec chmod go-rwx {} + \
    && [ -z "$(find infra/deploy/backups/ -mindepth 1 ! -type l \( -perm -040 -o -perm -004 \))" ] \
    && chmod go+rx infra/deploy/backups; } || stop 'infra/deploy/backups의 권한을 맞추지 못해 등록하지 않았어요.'

# Compose처럼 공백 뒤의 #부터는 설명으로 본다
setting() { sed -n "s/[[:space:]]#.*//; s/^$1=//p" infra/deploy/.env | tail -n 1 | tr -d " \r\"'"; }
finish() {
    case ",$(setting COMPOSE_PROFILES)," in *,watch,*) watching=1 ;; *) watching=0 ;; esac
    if [ "$watching" = 0 ] || [ -z "$(setting ALERT_DISCORD_WEBHOOK_URL)" ]; then
        echo '백업이 빠져도 알림이 오지 않아요. .env의 COMPOSE_PROFILES에 watch를, ALERT_DISCORD_WEBHOOK_URL에 웹훅 주소를 넣어 주세요.' >&2
    fi
    exit 0
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if ! crontab -l > "$work/now" 2> "$work/error"; then
    grep -q 'no crontab for' "$work/error" || { cat "$work/error" >&2; stop '지금 예약을 읽지 못해 아무것도 바꾸지 않았어요.'; }
    : > "$work/now"
fi
grep -v '^[[:space:]]*#' "$work/now" > "$work/active" || true

# 경로 전체가 같은 항목만 등록으로 본다. 시각을 바꾼 줄은 그대로 둔다
if SCRIPT="$script" awk '
    BEGIN { path = ENVIRON["SCRIPT"] }
    index($0, "\047" path "\047") || index($0, "\"" path "\"") { found = 1 }
    { for (i = 1; i <= NF; i++) if ($i == path) found = 1 }
    END { exit !found }' "$work/active"; then
    echo '이미 등록돼 있어요.'
    finish
fi
# 폴더로 옮겨 가서 ./backup.sh나 sh backup.sh로 부르는 줄도 직접 적은 예약이다
if grep 'scripts.*[^[:alnum:]_-]deploy.*[^[:alnum:]_-]backup\.sh' "$work/active" | grep -v '# timeflow-backup$' > "$work/manual"; then
    cat "$work/manual"
    stop '직접 적은 백업 예약이 있어 아무것도 바꾸지 않았어요.'
fi
grep '# timeflow-backup$' "$work/active" > "$work/tagged" || true
while IFS= read -r line; do
    path=$(printf '%s\n' "$line" | sed -n "s/.* sh '\(\/[^']*scripts\/deploy\/backup\.sh\)' .*/\1/p")
    if [ -z "$path" ] || [ -e "$path" ]; then
        printf '%s\n' "$line"
        stop '다른 저장소의 백업 예약일 수 있어 아무것도 바꾸지 않았어요.'
    fi
done < "$work/tagged"

# 남은 태그 줄은 없어진 저장소를 가리킨다. 첫 줄의 시각으로 한 줄만 남기고, 없으면 끝에 더한다
COMMAND="PATH='$docker_dir':/usr/bin:/bin sh '$script' >> \"\$HOME/timeflow-backup.log\" 2>&1 # timeflow-backup" \
awk '
    /# timeflow-backup$/ && !/^[ \t]*#/ {
        if (!added) print (($1 ~ /^@/) ? $1 : $1 " " $2 " " $3 " " $4 " " $5) " " ENVIRON["COMMAND"]
        added = 1
        next
    }
    { print }
    END { if (!added) print "0 4 * * * " ENVIRON["COMMAND"] }' "$work/now" > "$work/next"
crontab "$work/next"
if [ -s "$work/tagged" ]; then echo '없어진 저장소를 가리켜 지운 줄:'; cat "$work/tagged"; fi
echo '등록한 줄:'
grep '# timeflow-backup$' "$work/next" | grep -v '^[[:space:]]*#'
finish

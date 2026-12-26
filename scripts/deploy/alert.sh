#!/bin/sh
# 정해 둔 문장을 Discord 웹훅으로 보낸다. 웹훅 주소는 비밀값이라 출력과 명령 인자에 남기지 않는다.
set -eu
message="${1:?Usage: sh alert.sh <message>}"
url="${ALERT_DISCORD_WEBHOOK_URL:-}"
env_file="$(dirname "$0")/../../infra/deploy/.env"
# .env는 실행하지 않고 그 줄만 읽는다. 감시 컨테이너에는 이 파일이 없다.
if [ -z "$url" ] && [ -f "$env_file" ]; then
    # Compose처럼 줄 끝의 CR과 값을 감싼 따옴표는 벗긴다
    url=$(sed -n 's/^ALERT_DISCORD_WEBHOOK_URL=//p' "$env_file" | tail -n 1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/")
fi
if [ -z "$url" ]; then
    printf '알림이 꺼져 있어요: %s\n' "$message"
    exit 0
fi
case "$url" in
    *[[:space:]\"\'\\]*) valid=0 ;;
    https://*) valid=1 ;;
    *) valid=0 ;;
esac
if [ "$valid" = 0 ]; then
    echo 'ALERT_DISCORD_WEBHOOK_URL은 따옴표·역슬래시·공백이 없는 https:// 주소여야 해요. 알림을 보내지 않았어요.' >&2
    exit 1
fi
# 주소는 표준 입력으로 넘겨 프로세스 목록에 보이지 않게 한다
# 2xx만 전달로 본다. curl의 오류 문장에는 주소의 호스트가 들어가므로 상태 코드만 알린다(연결 실패는 000)
if status=$(printf 'url = "%s"\n' "$url" |
    curl --silent --max-time 10 --globoff --output /dev/null --write-out '%{http_code}' \
        --header 'Content-Type: application/json' \
        --data "{\"content\":\"[Timebar Diary] $message\"}" \
        --config -); then
    case "$status" in 2??) exit 0 ;; esac
fi
printf '알림을 보내지 못했어요(HTTP 상태 %s).\n' "${status:-000}" >&2
exit 1

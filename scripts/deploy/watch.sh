#!/bin/sh
# 60초마다 서비스를 확인해, 3번 연속 실패하면 멈춤을, 다시 정상이면 복구를 한 번씩 알린다.
set -u
url="${WATCH_URL:-http://web/healthz/api}"
alert="$(dirname "$0")/alert.sh"
failures=0
# 멈춤을 알렸는지. 전송에 성공했을 때만 바꿔서, 실패하면 다음 차례에 다시 보낸다
reported=0
while :; do
    # 없는 주소에도 웹은 200과 첫 화면을 주므로 상태 코드가 아니라 본문을 본다
    if curl --silent --max-time 15 "$url" | grep -q '"status":"UP"'; then
        failures=0
        if [ "$reported" = 1 ] && sh "$alert" '서비스가 다시 응답해요.'; then reported=0; fi
    else
        failures=$((failures + 1))
        if [ "$reported" = 0 ] && [ "$failures" -ge 3 ] && sh "$alert" '서비스가 3번 연속 응답하지 않아요. 서버 상태를 확인해 주세요.'; then reported=1; fi
    fi
    sleep 60
done

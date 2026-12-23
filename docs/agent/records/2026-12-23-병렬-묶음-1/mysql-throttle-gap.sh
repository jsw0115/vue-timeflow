#!/bin/sh
# 격리 DB에서 로그인 제한 행의 잠금이 다른 계정의 문장을 막는지 확인하고 모두 되돌린다
DB=timeflow_imp053_20261223
m() { docker exec -i timeflow-chat-mysql-1 mysql -uroot -p"${CHAT_DEV_ROOT_PASSWORD:-local-root-only}" -N $DB 2>&1 | grep -v "Using a password"; }
A=$(echo "SELECT key_val FROM login_throttle WHERE key_type='EMAIL' ORDER BY id LIMIT 1" | m)
B=$(echo "SELECT key_val FROM login_throttle WHERE key_type='EMAIL' ORDER BY id LIMIT 1,1" | m)
odku() { echo "INSERT INTO login_throttle (id,key_type,key_val,fail_cnt,u_at) VALUES ('$1','EMAIL','$2',0,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE key_val=key_val;"; }
locksel() { echo "SELECT fail_cnt FROM login_throttle WHERE key_type='EMAIL' AND key_val='$1' FOR UPDATE;"; }
other() { # 다른 세션: 2초 안에 못 얻으면 ERROR 1205
  r=$( (echo "SET innodb_lock_wait_timeout=2; BEGIN;"; echo "$2"; echo "ROLLBACK;") | m | grep -o "ERROR 1205" || true); echo "  $1: ${r:-바로 성공}"; }
for first in current nocreate; do
  if [ $first = current ]; then stmt="$(odku 01ZZZZZZZZZZZZZZZZZZZZZZZ1 $A) $(locksel $A)"; echo "[지금 방식] 계정 A: INSERT ... ON DUPLICATE KEY UPDATE 뒤 FOR UPDATE, 커밋 전"
  else stmt="$(locksel $A)"; echo "[비교] 계정 A: 있는 행에 FOR UPDATE만, 커밋 전"; fi
  (echo "BEGIN; $stmt"; echo "SELECT SLEEP(8); ROLLBACK;") | m >/dev/null &
  sleep 1
  other "계정 B(행 있음)의 같은 INSERT" "$(odku 01ZZZZZZZZZZZZZZZZZZZZZZZ2 $B)"
  other "새 이메일(행 없음)의 INSERT" "$(odku 01ZZZZZZZZZZZZZZZZZZZZZZZ3 new-$$@example.test)"
  wait
done

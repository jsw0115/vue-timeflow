#!/bin/sh
# 관리자 화면(서버의 127.0.0.1:ADMIN_PORT)으로 SSH 터널을 연다. 서버 주소는 환경변수로만 받는다.
set -eu
if [ -z "${ADMIN_SSH_TARGET:-}" ]; then
    echo 'ADMIN_SSH_TARGET(사용자@서버)을 정하고 다시 실행하세요. 예: ADMIN_SSH_TARGET=<계정>@<서버> sh scripts/admin-tunnel.sh' >&2
    exit 1
fi
port="${ADMIN_PORT:-8089}"
echo "터널이 열려 있는 동안 브라우저에서 http://localhost:${port} 를 여세요. 끝내려면 Ctrl+C."
exec ssh -N -o ExitOnForwardFailure=yes -L "127.0.0.1:${port}:127.0.0.1:${port}" "$ADMIN_SSH_TARGET"

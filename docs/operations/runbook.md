# 운영·사용·장애 대응 매뉴얼

작성일 2026-10-31. 수정일 2027-01-02(비밀번호를 잊은 계정 복구, 발급 전 72시간 확인), 2026-12-29(계정 삭제의 비밀번호 확인, 되살린 계정의 역할), 2026-12-27(사용자 기본 안내, 장애 등급·양식 연결), 2026-12-26(선배 인증 자료·계정 직접 정지, 관리자 2단계 인증, 계정 만들기·역할 바꾸기·관리자 계정 복구·2단계 인증 초기화의 현재 비밀번호 확인, 모니터링과 알림). 실제 운영 서버·도메인·담당자·SLA가 확정된 상태는 아닙니다. 아래를 배포 전 운영 기준으로 사용합니다.

## 목차

- [사용자 기본 안내](#사용자-기본-안내)
- [운영자 점검](#운영자-점검)
- [장애 대응](#장애-대응)
- [모니터링과 알림](#모니터링과-알림)
- [백업·보안·데이터 요청](#백업보안데이터-요청)
- [선배 인증 자료와 계정 직접 정지](#선배-인증-자료와-계정-직접-정지)
- [관리자 화면 접속](#관리자-화면-접속)
- [관리자 2단계 인증](#관리자-2단계-인증)
- [비밀번호를 잊은 계정 복구](#비밀번호를-잊은-계정-복구)
- [운영 인수인계](#운영-인수인계)

## 사용자 기본 안내

화면별 사용 방법은 [사용자 매뉴얼](../dev-docs/13-사용자-매뉴얼.md), 관리자 화면 사용 방법은 [관리자 매뉴얼](../dev-docs/14-관리자-매뉴얼.md)에 있습니다. 이 문서는 서버 운영 절차를 다룹니다.

가입·로그인 후 홈에서 날짜와 요약을 확인합니다. 플래너의 일/주/월/년 보기를 선택하고 일정·할 일·루틴·개인 기록을 유형별로 작성합니다. 업무·WBS·위키·경력은 개인 자료로 관리하고 포트폴리오는 선택한 항목만 공유합니다. 기능별 필수값과 화면은 [기능 명세](../handbook/source/05-기능-명세서.md)·[화면 명세](../product/screen-design.md)를 따릅니다.

로그인하면 일정·할 일·루틴·개인 기록·업무·경력을 계정에 저장합니다. 로그아웃 상태에서 쓴 기록과 일부 시연 화면은 그 브라우저에만 있습니다. 다른 브라우저·기기에서 보이지 않는 경우 서버 장애로 단정하지 말고 로그인 여부와 그 화면의 저장 방식을 먼저 확인합니다. 로컬 데이터 삭제·브라우저 초기화 전에 필요한 자료를 보관합니다. 서버 내보내기는 프로필·feature_record 중심이며 전체 파일·구형 기록·채팅을 포함한 전체 백업이 아닙니다.

AI·음성·외부 캘린더·실결제 등은 제공자 미연결 경계입니다. 해당 기능의 화면·설정값을 실제 분석·승인·발송 성공으로 해석하지 않습니다. 오류 시 날짜·화면·행동·응답 상태·재현 단계를 기록하고 비밀번호·토큰·개인 원문을 문의에 첨부하지 않습니다.

## 운영자 점검

| 주기 | 점검 | 기록·조치 |
| --- | --- | --- |
| 배포 직후 | SHA·웹·내부 API health·로그인·DB·SSE·파일·라우팅 | 실제 환경·시간·성공/실패·담당·증거 |
| 매일 제안 | 가용성·오류·DB 연결/디스크·Redis 메모리·outbox 지연·백업 | 임계값은 부하 측정 후 확정, 이상은 작업 원장 |
| 매주 제안 | 복원 표본·용량 증가·느린 조회·로그 접근·공유/만료 | 운영 정책·보관 기간과 일치하는지 확인 |
| 매월·변경 시 | 의존성·인증서·키·계정·비용·권한·삭제 정책 | 별도 검증 후 변경, 무조건 최신 교체 금지 |

위 주기는 제안이며 자동 스케줄러가 이미 등록된 것은 아닙니다. 알림 채널은 Discord입니다(DEC-59). 담당자·당직·에스컬레이션·실제 임계값을 서비스 출시 전에 확정합니다. `/healthz`는 웹만 확인합니다. API·DB·Redis까지는 `/healthz/api`가 확인합니다([모니터링과 알림](#모니터링과-알림)).

```bash
# 프로젝트 루트, 운영 .env가 준비된 승인 계정에서 조회합니다.
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml ps
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml logs --tail=100 api
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml exec -T api \
  wget -q -O - http://127.0.0.1:8080/actuator/health
curl --fail http://127.0.0.1:8088/healthz
curl --fail http://127.0.0.1:8088/healthz/api
```

HTTPS 환경은 실제 배포 때 사용한 overlay·도메인과 일치시킵니다. 로그를 공유하기 전 사용자 정보·키·요청 내용을 확인합니다. 운영자 API는 프록시 외부 차단과 ADMIN 검사를 모두 고려해 [SSH 터널](#관리자-화면-접속)로 접속합니다.

관리자 화면(`/admin`)은 운영에서는 [SSH 터널](#관리자-화면-접속)로만 엽니다(DEC-251). 사용자 웹에는 관리자 화면이 없고, 공개 Nginx는 `/api/admin` 요청을 404로 막습니다(`infra/deploy/nginx.conf`). 관리자 화면은 열 때 `GET /api/admin/stats`로 서버 권한을 확인하고, ADMIN이 아닌 계정은 403과 함께 권한 없음 안내만 받습니다(PR-10 5단계, UF-117). 권한 판단은 서버 ADMIN 검사가 맡고 프록시 차단은 그 앞의 추가 방어입니다. 관리자 계정 발급 절차는 서비스 출시 전에 정합니다.

## 장애 대응

1. 발생 시각·영향 사용자·영향 기능·배포 SHA·증상을 기록합니다.
2. 데이터 노출·손상·결제 오처리면 해당 기능의 새 쓰기·호출을 먼저 제한합니다. 증거와 원본을 보존합니다.
3. 웹·프록시·API·DB·Redis·외부 제공자를 순서대로 구분해 실제 로그·상태를 확인합니다.
4. 재현 가능한 경우 격리 환경에서 검증하고, 호환 가능한 이전 SHA 복귀나 전진 수정을 선택합니다.
5. 복구 뒤 핵심 시나리오·누락/중복 데이터·공유 권한·원장을 대사합니다.
6. 원인·조치·검증·영향·재발 방지·날짜·버전을 기록합니다. 원인 미확정 상태를 추정과 구분합니다.

| 현상 | 먼저 확인할 항목 |
| --- | --- |
| 웹 502 | API health·서비스 이름·DB 의존·프록시 DNS 재조회 |
| 멈춤 알림("서비스가 3번 연속 응답하지 않아요") | `ps`에서 멈췄거나 unhealthy인 서비스를 보고 `logs --tail=100 api`·`logs --tail=100 web`을 확인합니다. DB·Redis 확인이 실패하면 API 로그에 `DataSource health check failed`·`Redis health check failed` 경고가 남습니다. 모두 정상이면 `watch`가 보는 주소를 직접 확인합니다(`WATCH_URL`, 빈칸이면 서버에서 `curl --fail http://127.0.0.1:8088/healthz/api`) |
| 백업 누락 알림("최근 26시간 안에 만든 DB 백업이 없어요") | 배포 계정의 `crontab -l`에 백업 줄이 있는지, `$HOME/timeflow-backup.log`의 마지막 출력, `ls -ld infra/deploy/backups`가 `drwxr-xr-x`인지 봅니다. 원인을 고친 뒤 `sh scripts/deploy/backup.sh`를 실행하면 1~2분 안에 "새 DB 백업이 확인됐어요"가 옵니다. 새 서버는 첫 백업 전까지 이 알림이 한 번 옵니다 |
| `infra/deploy/backups`를 지우거나 옮김 | `watch`는 옛 폴더를 계속 봅니다. [폴더 여는 명령](#바꾸기와-끄기)을 실행하고 `watch`를 다시 시작합니다(`restart watch`) |
| 로그인 401 | 토큰 만료·refresh·계정 상태·키/issuer 변경·전체 세션 무효화 |
| 데이터 404 | 존재 여부·소유권·차단·공유/파일 만료. 무조건 데이터 삭제로 해석 금지 |
| 409 | 오래된 version·중복·동시 잠금. 사용자 변경 보존 후 재조회 |
| 채팅 누락 | DB 메시지·읽음·outbox·Redis·SSE 재연결·REST 보정 |
| 파일 413 | Nginx 본문 11m·Spring 파일 10MB/요청 11MB 설정 확인. 배포된 nginx.conf가 2026-11-17 이전 값(10m)인지 확인 |
| 연동 503 | capability·제공자 준비 여부. 현재는 예상된 미연결일 수 있음 |
| DB 오류 | 대상 schema·계정·이력·자원. clean·history 삭제·볼륨 삭제 금지 |

등급 판단, 연락 체계, 사용자 안내 문구와 보고서 양식은 [장애 등급과 연락 체계](incident-response.md)에 있습니다. 점검 일지와 데이터 요청 기록은 [운영 기록 양식](templates.md)을 씁니다.

## 모니터링과 알림

알림은 세 가지입니다. 서비스가 멈추거나 돌아왔을 때와 최근 26시간 안에 만든 DB 백업이 없을 때는 `watch`가, DB 백업이 실패했을 때는 `backup.sh`가 `scripts/deploy/alert.sh`로 Discord 웹훅에 보냅니다. **백업 누락 알림은 서버의 `watch`가 켜져 있어야 옵니다.** 한 번 알리고, 새 백업이 생기면 한 번 더 알립니다. 웹훅 주소는 비밀값이라 env 파일에만 둡니다. 비어 있으면 보내지 않고 `알림이 꺼져 있어요`를 출력하며, 감시와 백업은 그대로 동작합니다. 확인한 범위는 07 RUN-372~RUN-374, RUN-419이고 실제 Discord와 도메인에서의 확인은 [backlog IMP-090](../releases/backlog.md)에 남아 있습니다.

| `infra/deploy/.env` | 뜻 |
| --- | --- |
| `ALERT_DISCORD_WEBHOOK_URL` | Discord 웹훅 주소. `https://` 주소를 따옴표 없이 적습니다 |
| `COMPOSE_PROFILES` | 선택 서비스. `watch`, `kuma`, `watch,kuma` 또는 빈칸 |
| `WATCH_URL` | 감시할 주소. 빈칸이면 같은 서버의 `http://web/healthz/api` |

### 새 글 알림

API 서버도 같은 `ALERT_DISCORD_WEBHOOK_URL`을 씁니다. 5분마다 새 커뮤니티 글과 선배 팁·질문의 개수만 보냅니다(예: `새 글 3건(커뮤니티 2, 선배 1)`). 제목·본문·작성자는 보내지 않습니다. 확인과 삭제는 관리자 화면의 `새 글 확인`에서 합니다.

- `watch`를 켜지 않아도 주소가 있으면 보냅니다. 끄려면 주소를 비우고 `api`를 다시 만듭니다. 이때 멈춤·백업 알림도 함께 꺼집니다.
- `https://` 주소만 씁니다. 처음 켠 때는 기준 시각만 저장하고, 전송에 실패하면 다음 차례에 합쳐서 다시 보냅니다. 로그에는 응답 코드만 남습니다.

### 켜는 순서

1. `.env`에 `ALERT_DISCORD_WEBHOOK_URL`을 넣고 `COMPOSE_PROFILES=watch`를 적습니다.
2. `sh scripts/deploy/alert.sh "알림 시험이에요."`를 실행해 채널에 글이 오는지 봅니다. 성공하면 아무것도 출력하지 않습니다. 문장에는 큰따옴표와 역슬래시를 넣지 않습니다.
3. 배포합니다(`sh scripts/deploy/release.sh <전체 40자리 SHA>`, HTTPS 서버는 뒤에 `--https`). DB 구조가 그대로거나 앞 판과 함께 쓸 수 있으면 `--rolling`을 더해 끊김을 줄입니다([조건](../deployment/gitlab-cicd.md)).
4. 배포 뒤 `ps`에서 `watch`가 `Up`인지 보고, 시험 알림을 다시 보냅니다. 서버에서 보낸 것과 `watch` 컨테이너에서 보낸 것 두 건이 오면 컨테이너에도 값이 들어간 것입니다. 로그는 정상이면 비어 있습니다.

   ```bash
   docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml ps
   sh scripts/deploy/alert.sh "알림 시험이에요."
   docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml exec watch sh /deploy/alert.sh "알림 시험이에요."
   docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml logs watch
   ```

`watch`는 60초마다 확인해 3번 연속 실패하면 한 번(대략 2~4분 뒤), 다시 정상이면 한 번 알립니다. 전송에 실패하면 다음 차례에 다시 보냅니다. 감시 컨테이너가 다시 시작되면 상태를 잊으므로, 멈춘 동안이면 한 번 더 알리고 그사이 돌아왔으면 복구 알림이 없습니다.

### 바꾸기와 끄기

- `.env`의 웹훅 주소나 `WATCH_URL`을 바꾸면 컨테이너를 다시 만듭니다. `restart`로는 새 값이 들어가지 않습니다. `--no-deps`를 빼면 `web`·`api` 같은 의존 서비스도 `.env`의 값(`IMAGE_TAG` 등)으로 다시 만들어질 수 있습니다.

  ```bash
  docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml up -d --no-deps watch
  ```

- `watch.sh`를 고쳐 받았으면 `watch`를 다시 시작합니다. 배포는 Compose 설정이 그대로면 이 컨테이너를 다시 만들지 않습니다. `release.sh`를 거치지 않고 `git pull`로 직접 받았고 umask가 좁으면(예: 077) 먼저 읽기 권한을 엽니다(`release.sh`는 배포할 때 이 명령을 실행합니다).

  ```bash
  chmod -R go+rX scripts/deploy
  docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml restart watch
  ```

- `release.sh`를 거치지 않고 백업 누락 알림이 들어간 판을 받았으면 폴더 여는 명령을 실행한 뒤 `watch`를 다시 만듭니다. `restart`로는 새 마운트가 붙지 않습니다. 이 명령은 폴더 안의 파일을 소유자만 읽게 좁힌 것을 확인한 뒤에만 폴더를 엽니다. 감시는 파일 이름과 수정 시각만 보고 백업 내용은 읽지 못합니다. `release.sh`와 예약 설치 스크립트는 같은 명령을 스스로 실행합니다.

  ```bash
  mkdir -p infra/deploy/backups \
      && find infra/deploy/backups/ -mindepth 1 ! -type l -exec chmod go-rwx {} + \
      && [ -z "$(find infra/deploy/backups/ -mindepth 1 ! -type l \( -perm -040 -o -perm -004 \))" ] \
      && chmod go+rx infra/deploy/backups
  docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml up -d --no-deps watch
  ```

- 끌 때는 `.env`의 `COMPOSE_PROFILES`에서 `watch`를 빼고 컨테이너를 지웁니다. 값만 비우고 배포하면 떠 있던 컨테이너는 남습니다.

  ```bash
  docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml --profile watch rm -sf watch
  ```

### 다른 컴퓨터에서 감시하기(권장)

같은 서버에서 돌리는 감시는 서버 전체나 네트워크가 멈추면 함께 멈춥니다. Docker가 있는 다른 컴퓨터에서 돌립니다. 그 컴퓨터에서 열리는 `/healthz/api` 주소(HTTPS 배포)가 필요합니다.

1. 저장소의 `scripts/deploy` 폴더를 같은 경로 모양(`scripts/deploy`)으로 옮깁니다.
2. 값 두 개만 든 `watch.env`를 만들고 `chmod 600 watch.env`를 실행합니다. 따옴표를 넣지 않습니다. `WATCH_URL`을 비우면 Compose 안의 주소를 보므로 반드시 적습니다.

   ```
   ALERT_DISCORD_WEBHOOK_URL=<웹훅 주소>
   WATCH_URL=https://<도메인>/healthz/api
   ```

3. `scripts` 폴더가 있는 곳에서 실행하고, 시험 알림을 보냅니다.

   ```bash
   docker run -d --name timeflow-watch --init --restart unless-stopped --env-file watch.env \
     -v "$PWD/scripts/deploy:/deploy:ro" nginx:1.28-alpine sh /deploy/watch.sh
   docker exec timeflow-watch sh /deploy/alert.sh "알림 시험이에요."
   docker logs timeflow-watch
   ```

4. 서버의 `watch`는 끄지 않습니다. 백업 누락은 서버의 `watch`만 봅니다. 서비스가 멈추면 멈춤 알림이 두 번 올 수 있습니다. 서버 `.env`의 `ALERT_DISCORD_WEBHOOK_URL`도 남깁니다.

값을 바꾸면 `docker rm -f timeflow-watch` 뒤에 다시 실행합니다.

### 상태 확인 주소

| 주소 | 확인하는 것 |
| --- | --- |
| `/healthz` | 웹(Nginx)만 |
| `/healthz/api` | API·DB·Redis. 정상이면 200과 `{"status":"UP"}` |

`/healthz/api`는 상태 코드와 본문의 `UP`을 함께 봅니다. API나 DB에 문제가 있으면 200이 아니고(예: 503, 502, 504), 이 주소가 없는 이전 웹 이미지는 200과 첫 화면을 줍니다. `/actuator/`는 밖에서 404입니다.

서버가 시작된 뒤의 요청 수, 5xx, 응답 시간과 최근 20분쯤의 중간값·95% 응답 시간은 관리자 화면 `/admin/logs`에 있습니다. 배포한 서버에서는 [SSH 터널](#관리자-화면-접속)로 엽니다. 알림은 이 화면과 상관없이 동작합니다.

### 백업 예약

`backup.sh`는 어떤 이유로든 실패하면 알리고 종료 코드는 그대로 둡니다. 예약은 배포 계정으로(`sudo` 없이) 아래를 한 번 실행해 등록합니다.

```bash
sh scripts/deploy/install-backup-cron.sh
```

- 서버 시간 매일 4시에 백업하는 줄 하나를 이 계정의 crontab에 더합니다. 다른 줄은 바꾸지 않고, 다시 실행해도 줄이 늘지 않습니다. 출력은 `$HOME/timeflow-backup.log`에 쌓입니다.
- 시각을 바꾸려면 `crontab -e`에서 그 줄의 시각만 고칩니다. 예약을 없애려면 그 줄을 지웁니다.
- 저장소를 옮겼으면 새 자리에서 다시 실행합니다. 옛 자리를 가리키는 줄을 시각은 그대로 두고 바꿉니다.
- 직접 적은 백업 줄이나 다른 저장소의 백업 줄이 있으면 그 줄을 보여 주고 아무것도 바꾸지 않습니다(종료 코드 1). 직접 적은 예약은 그대로 써도 됩니다.
- `.env`에 `watch`나 웹훅이 없으면 백업이 빠져도 알림이 오지 않는다고 알려 줍니다.

직접 적으려면 `crontab -e`에 아래처럼 넣습니다. cron이 `docker`를 찾지 못하면 줄에 `PATH`를 함께 적습니다.

```
0 4 * * * sh /opt/timeflow/scripts/deploy/backup.sh >> "$HOME/timeflow-backup.log" 2>&1
```

예약이 빠지거나 실행되지 않아 26시간 안에 만든 백업이 없으면 서버의 `watch`가 알립니다. **서버 전체가 꺼지면 이 알림도 오지 않습니다.** 배포할 때 만든 백업도 새 백업으로 보므로 배포한 날은 예약이 빠진 것을 그만큼 늦게 압니다. 하루 한 번보다 드물게 예약하면 주기마다 알림이 옵니다. `infra/deploy/backups`에 손으로 둔 파일은 `chmod 600`으로 둡니다. 백업 파일은 기본으로 지우지 않습니다. 보관 기간을 정했으면 `.env`의 `BACKUP_KEEP_DAYS`에 일수(1~9999)를 적습니다. 새 백업에 성공한 뒤에만 그보다 오래된 파일을 지웁니다. 필요한 파일은 먼저 다른 곳에 복사합니다.

### 요청 번호로 로그 잇기

접근 로그 한 줄은 `연결한 IP [시각] "메서드 경로" 상태 업스트림상태 크기 걸린시간 요청번호`입니다. 쿼리 문자열, Referer, User-Agent는 적지 않고 공개 포트폴리오의 링크 토큰은 `***`로 적습니다. 시각과 경로로 `web` 로그에서 요청을 찾고, 끝의 번호로 `api` 로그를 찾습니다. API 로그는 `[요청번호]` 자리에 같은 값을 찍습니다.

```bash
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml logs web | grep '" 50[0-9] '
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml logs api | grep '<요청 번호>'
```

정상 요청은 API 로그에 줄이 없을 수 있고, 채팅 전송과 예약 작업의 로그에는 번호가 없습니다. 로그는 컨테이너마다 10MB 파일 5개까지이며 **배포로 컨테이너를 새로 만들면 이전 로그가 사라집니다.** 조사할 것이 있으면 배포 전에 저장합니다. 접근 로그의 IP는 사용자의 IP가 아니라 앞단 프록시(HTTPS 배포의 Caddy)나 Docker의 주소입니다. 저장한 로그는 개인정보가 있을 수 있는 자료로 다룹니다.

### Uptime Kuma(선택)

가동 이력을 화면으로 보고 싶을 때 켭니다. **서버의 `watch`는 켜 둡니다**(백업 누락은 `watch`만 봅니다). Uptime Kuma에는 알림을 설정하지 않으면 멈춤 알림이 겹치지 않습니다.

1. `.env`의 `COMPOSE_PROFILES`에 `kuma`를 적고 `docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml up -d kuma`를 실행합니다.
2. `ssh -L 3001:127.0.0.1:3001 <계정>@<서버>`로 잇고 `http://localhost:3001`을 열어 **바로** 관리자 계정을 만듭니다. 처음 연 사람이 계정을 만듭니다.
3. 감시를 더합니다. 종류는 HTTP(s) 키워드, URL은 `http://web/healthz/api`, 키워드는 `"status":"UP"`, 간격 60초, 재시도 3입니다.

설정은 이 도구의 화면에서만 하며 `kuma_data` 볼륨에 저장됩니다(알림을 설정했다면 웹훅 주소 포함). 끄는 방법은 `watch`와 같고 이름만 `kuma`로 바꿉니다.

## 백업·보안·데이터 요청

백업·코드 롤백·DB 복원은 [Linux 절차](../deployment/gitlab-cicd.md)와 [DB 운영](../database/environment.md)에 단일 관리합니다. 백업 보관·복원 가능성·복원 시점·허용 데이터 손실량과 복구 시간을 실제로 측정하기 전 RPO/RTO를 보장하지 않습니다.

`ADMIN_2FA_KEY` 교체는 [관리자 2단계 인증](#관리자-2단계-인증)을 따릅니다. 키 회전은 JWT·DB·Redis·Registry 각각 영향과 재인증·실제 계정 변경을 함께 검토합니다. 초기화한 DB의 비밀번호는 .env만 바꿔도 변하지 않습니다. 운영 사용자 계정·역할·접근 기록을 최소 범위로 관리합니다.

계정 내보내기·삭제·공유 철회는 요청자 확인, 범위·법정 보존 의무, 실제 데이터·파일·캐시·링크와 향후 AI 파생자료를 구분합니다. 삭제 처리 완료를 실제 전파 확인 없이 알리지 않습니다. AI 보관 기간 제안은 확정된 운영 정책과 구분합니다.

본인이 탈퇴를 신청하면 30일 동안 그대로 쓰면서 취소할 수 있고, 지나면 서버가 로그인·토큰·공개 링크를 막습니다(2026-12-23, `users.wd_req_utc`). 서버는 날마다 04:40(서버 시간대)에 닫힌 계정과 관리자가 삭제한 지 30일이 지난 계정의 자료를 지웁니다(2026-12-27, `AccountPurge`). **지운 자료는 되돌릴 수 없습니다.** 지운 계정은 감사 로그의 `ACCOUNT_PURGE`와 `users.purged_utc`로 확인합니다. 지우기 전에는 닫힌 계정의 이메일로 다시 가입할 수 없습니다.

- 실패한 계정은 API 로그에 "탈퇴 계정 자료 삭제 실패"로 남고 다음 날 다시 시도합니다. 표준 개인정보 보호지침의 5일을 넘기지 않게 원인을 고칩니다.
- `ACCOUNT_PURGE_CRON`으로 시각을 바꾸고, `-`로 두면 멈춥니다. 멈춘 동안은 처리방침과 어긋납니다.
- **채팅을 끈 채(`CHAT_ENABLED=false`) 이 작업이 돌면 그 계정의 채팅 자료는 지우지 못하고, 이미 지운 계정으로 표시해 다시 시도하지도 않습니다.** 채팅을 쓰던 서버에서 채팅을 잠시 끌 때는 `ACCOUNT_PURGE_CRON=-`로 함께 멈추고, 채팅을 다시 켠 뒤 되돌립니다.
- **백업을 복원하면** 지운 자료가 되살아납니다. 복원하기 전에 `users`에서 `wd_req_utc`나 `purged_utc`가 있는 계정 번호를 따로 적어 두고, 복원한 뒤 백업보다 나중에 탈퇴한 계정에 같은 `wd_req_utc`를 다시 넣습니다. 백업 전에 이미 신청한 계정은 다음 04:40에 저절로 지웁니다.
- **백업을 복원하면** 재설정 코드와 임시 비밀번호의 해시도 비웁니다([비밀번호를 잊은 계정 복구](#비밀번호를-잊은-계정-복구)의 '해시 칸 비우기').
- 지운 자료도 백업 덤프와 바이너리 로그에는 보관 기간 동안 남습니다.

## 선배 인증 자료와 계정 직접 정지

**배포 조건.** 선배 인증은 선배 2편, 관리자 심사 접속 경로, 개인정보처리방침의 증빙 항목(수집·파기, 백업과 바이너리 로그 보관 기간)이 모두 들어 있는 커밋에서만 배포합니다.

선배 인증의 증빙 파일은 `mentor_evidence` 표에만 있습니다. 승인·반려·취소·탈퇴 신청·계정 정지·삭제 때 같은 트랜잭션에서 지웁니다. 30일 동안 심사하지 않은 신청은 하루 한 번(기본 04:20, 서버 시간대) 만료시키며 지웁니다.

DB에서 지운 파일도 MySQL 바이너리 로그와 백업 덤프에는 남을 수 있습니다. 이 저장소의 Compose는 바이너리 로그 설정을 바꾸지 않아 MySQL 8.4 기본값(켜짐, 30일 보관)을 따릅니다. 실제 값은 `SELECT @@log_bin, @@binlog_expire_logs_seconds;`로 확인합니다. `backup.sh`가 만든 덤프는 자동으로 지우지 않으므로 그 시점의 대기 증빙이 덤프를 지울 때까지 남습니다. "파기했다"고 안내할 때 이 범위를 구분합니다.

심사자가 내려받은 증빙 사본은 서버의 삭제 범위 밖입니다. 내려받은 파일은 결정한 뒤 기기에서 지워요. 앱(iOS·Android)은 임시 내보내기 캐시에 사본이 남을 수 있으며, 다음 저장 전·앱을 켤 때·계정이 바뀔 때 지웁니다.

**계정 직접 정지**

계정 정지는 관리자 화면·API(`PUT /api/admin/users/{id}`)로 합니다. 그 길이 닫혀 있을 때만 DB에서 아래를 **한 접속의 한 트랜잭션**으로 실행합니다. `users.st`만 바꾸면 선배 정리가 빠집니다. 아래 문장은 로그인을 끊고, 남은 임시 비밀번호를 비우고(바뀐 행이 0개여도 됩니다), 대기 신청을 취소해 증빙을 지우고, 승인과 `MENTOR` 역할을 없앱니다. 다시 ACTIVE로 바꿔도 선배 자격은 돌아오지 않습니다. `<계정 ID>` 일곱 곳을 모두 바꿉니다. 감사 로그에 남지 않으므로 누가·언제·왜 했는지 작업 원장에 적습니다.

- 먼저 `SELECT ... FOR UPDATE`까지만 실행해 **정확히 1행**인지 확인한 뒤 나머지를 실행합니다. 1행이 아니거나 어느 문장이든 오류가 나면 `COMMIT`하지 말고 `ROLLBACK;`합니다.
- 대상이 최고 관리자(`SUPER_ADMIN` 역할이 있거나, 관리자 역할 행 없이 `users.role`이 `ADMIN`)면 활성 상태이고(정지·삭제 아님) 탈퇴를 신청하지 않은 다른 최고 관리자가 있는지 먼저 확인합니다. API는 마지막 최고 관리자의 정지를 거절하지만 이 SQL은 막지 않아, 관리자 화면에 들어올 최고 관리자가 없어질 수 있습니다.

```sql
SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;
SELECT id FROM users WHERE id = '<계정 ID>' FOR UPDATE;
UPDATE users SET st = 'SUSPENDED', auth_version = auth_version + 1 WHERE id = '<계정 ID>';
UPDATE account_recovery SET temp_hash = NULL, temp_expires_utc = NULL WHERE user_id = '<계정 ID>';
DELETE FROM mentor_evidence WHERE application_id IN (SELECT id FROM mentor_application WHERE user_id = '<계정 ID>' AND status = 'PENDING');
UPDATE mentor_application SET status = 'CANCELLED', purged_at = UTC_TIMESTAMP(6), version = version + 1 WHERE user_id = '<계정 ID>' AND status = 'PENDING';
UPDATE mentor_application SET status = 'REVOKED', revoked_at = UTC_TIMESTAMP(6), version = version + 1 WHERE user_id = '<계정 ID>' AND status = 'APPROVED';
DELETE FROM user_role WHERE user_id = '<계정 ID>' AND role = 'MENTOR';
COMMIT;
```

## 관리자 화면 접속

관리자 화면은 사용자 웹과 따로 빌드하며, 웹 컨테이너의 81번이 내줍니다. 81번은 서버의 `127.0.0.1:${ADMIN_PORT:-8089}`에만 열리고 Caddy는 넘기지 않으므로 SSH 터널로만 들어갑니다. 공개 입구(80번)는 `/api/admin`을 404로 막습니다. 실제 서버에서의 터널 접속은 아직 확인하지 않았습니다.

서버의 Docker Engine은 28.0.0 이상이어야 합니다(`docker version`의 Server 항목). 그보다 낮은 판은 `127.0.0.1`에 연 포트도 같은 네트워크 구간(L2)의 다른 컴퓨터에서 닿을 수 있습니다([Docker 문서](https://docs.docker.com/engine/network/port-publishing/)). 배포 전에 확인합니다.

1. 서버 `infra/deploy/.env`의 `ADMIN_PORT`와 맥북의 `ADMIN_PORT`를 같게 둡니다. 둘 다 비우면 8089입니다. 서버는 이 번호의 `localhost`·`127.0.0.1` 주소만 로그인 출처로 허용하므로 번호가 다르면 연결이 안 되거나 로그인이 403입니다.
2. 맥북의 저장소 폴더에서 터널을 엽니다. 창을 닫거나 Ctrl+C를 누르면 끊깁니다.

   ```bash
   ADMIN_SSH_TARGET=<계정>@<서버> sh scripts/admin-tunnel.sh
   ```

3. 브라우저에서 `http://localhost:8089`를 열고 관리자 계정으로 로그인합니다. 맥북에서 그 번호를 이미 쓰고 있어 터널이 끝나거나 다른 화면이 보이면, 그 프로그램을 끄거나 서버와 맥북의 `ADMIN_PORT`를 함께 바꿉니다.

아래 '관리자 2단계 인증'에서 **관리자 길**은 이 터널입니다. 터널로 관리자 화면을 열 수 있으면 열려 있고, SSH·웹·API 장애나 81번이 없는 예전 판이라 열 수 없으면 닫혀 있습니다.

서버 로그는 서버에 SSH로 들어가 저장소 폴더에서 봅니다. 웹 접근 로그에는 80번과 81번 요청이 함께 남습니다.

```bash
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml logs --since 1h api
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml logs --since 1h web
```

## 관리자 2단계 인증

관리자(`users.role`이 `ADMIN`)는 로그인할 때 인증 앱의 코드를 넣습니다. 설정은 `infra/deploy/.env`의 `ADMIN_2FA_KEY`와 `ADMIN_2FA_ENABLED`(기본 true)입니다. MySQL 8.4에서는 2026-12-26에 로컬로 확인했습니다(V17 적용, 동시 요청, 운영 SQL). 실제 인증 앱과 배포 구성은 아직 확인하지 않았습니다.

**켜는 순서**

1. `.env`에 `ADMIN_2FA_KEY`를 넣습니다(`openssl rand -hex 32`, `JWT_SECRET`과 다른 값). 키가 없으면 Compose 명령과 backup.sh·release.sh가 모두 멈춥니다.
2. 이미 운영 중인 서버는 DB를 백업합니다(`sh scripts/deploy/backup.sh`). 새 서버는 DB 컨테이너가 아직 없어 이 명령이 실패하므로 건너뜁니다.
3. 이미 쓰는 서버는 배포 전에 관리자에게 알립니다. 2단계 인증이 없던 판의 화면(설치한 옛 앱, 열어 둔 옛 탭)에서는 관리자가 로그인해도 오류 없이 로그인되지 않습니다. 설치한 앱은 새 판으로 업데이트하고, 열어 둔 탭은 배포 뒤 새로 고칩니다. 그다음 배포합니다. `sh scripts/deploy/release.sh <전체 40자리 SHA>`이며 HTTPS를 쓰던 서버는 뒤에 `--https`를 붙입니다. 시작할 때 V17이 표 두 개를 만듭니다. 새 서버는 `APP_ORIGIN=http://localhost:8088`을 그대로 두고 `--https` 없이 배포합니다. 웹이 서버의 127.0.0.1:8088에만 열려 아직 공개되지 않습니다.
4. 서비스를 공개하기 전에 관리자 모두가 등록합니다. 첫 등록은 비밀번호만으로 되기 때문입니다. 이미 공개한 서버라면 켠 날 공개 주소에서 로그인해 바로 등록합니다. 새 서버는 다음 순서를 따릅니다.
   - 내 컴퓨터에서 `ssh -L 8088:127.0.0.1:8088 <계정>@<서버>`로 잇고 브라우저에서 정확히 `http://localhost:8088`을 엽니다. 사용자 웹의 허용 출처는 `APP_ORIGIN`뿐이라(그 밖에는 [관리자 화면](#관리자-화면-접속)의 `localhost`·`127.0.0.1` 주소와 앱의 출처 `timebar://app`·`capacitor://localhost`·`https://localhost`만 허용) `127.0.0.1:8088`이나 다른 주소로 열면 로그인이 403입니다. `WEB_PORT`를 바꿨다면 8088을 모두 함께 바꿉니다.
   - 계정이 없으면 `/auth/signup`에서 가입한 뒤 아래 DB 접속으로 ADMIN을 지정합니다. 이렇게 지정한 계정은 최고 관리자이며, 두 명을 둡니다. 마지막 문장은 그 계정의 재설정 코드와 임시 비밀번호를 비워 역할 관리 화면과 같은 결과가 되게 합니다. 바뀐 행이 0개여도 됩니다.

     ```sql
     SELECT id FROM users WHERE email = '<관리자 이메일>';
     UPDATE users SET role = 'ADMIN' WHERE id = '<계정 ID>';
     UPDATE account_recovery
     SET code_changed_utc = IF(code_hash IS NULL, code_changed_utc, UTC_TIMESTAMP(6)),
         code_hash = NULL, temp_hash = NULL, temp_expires_utc = NULL
     WHERE user_id = '<계정 ID>';
     ```

   - 다시 로그인하면 인증 앱 등록 화면이 나옵니다. 등록하고 복구 코드를 보관합니다.

   아직 등록하지 않은 관리자는 DB에서 확인합니다.

   ```sql
   SELECT u.id, u.email FROM users u
   LEFT JOIN admin_totp t ON t.user_id COLLATE utf8mb4_unicode_ci = u.id AND t.secret_enc IS NOT NULL
   WHERE u.role = 'ADMIN' AND u.st = 'ACTIVE' AND t.user_id IS NULL;
   ```

5. 공개합니다. 새 서버는 `.env`의 `APP_DOMAIN`과 `APP_ORIGIN`을 실제 도메인(`https://도메인`)으로 바꾸고 `sh scripts/deploy/release.sh <같은 SHA> --https`를 실행합니다.

DB에는 다음 명령으로 접속합니다.

```bash
docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml exec db \
  sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -u root timeflow'
```

**끄는 순서**

1. 끄면 관리자가 비밀번호만으로 로그인됩니다. [관리자 화면](#관리자-화면-접속)의 81번은 서버에 SSH로 들어올 수 있는 사람에게만 닿습니다. 관리자 API로 가는 다른 길을 따로 열었다면 먼저 닫습니다. 2단계 인증이 없는 예전 서버로 되돌릴 때도 같습니다. 예전 서버가 V17을 적용한 DB에서 시작하는 것은 Flyway가 더 높은 번호의 이력을 무시하는 기본값에 기대며, 실행해 확인하지 않았으므로 되돌리기 전에 확인합니다.
2. `.env`에 `ADMIN_2FA_ENABLED=false`를 적습니다. `ADMIN_2FA_KEY`는 그대로 둡니다.
3. API를 다시 만들고(`docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml up -d --wait api`) 로그의 "관리자 2단계 인증이 꺼져 있습니다" 경고를 확인합니다. 표는 남아, 다시 켜면 등록한 앱을 그대로 씁니다. 스스로 2단계 인증을 켠 일반 사용자에게는 끈 뒤에도 코드를 묻습니다.

**분실과 잠김**

- 휴대폰을 잃었으면 로그인의 코드 단계에서 복구 코드를 씁니다. 한 번씩만 통합니다.
- 인증 앱 바꾸기, 복구 코드 새로 받기, 다른 관리자 초기화(최고 관리자만, 자기 것은 불가)는 [관리자 길](#관리자-화면-접속)이 있어야 합니다. 공개 입구에서는 `/api/admin`이 404입니다. 길이 열려 있으면 복구 코드로 들어와 앱을 바꾸고, 복구 코드도 없으면 다른 최고 관리자가 초기화합니다. 둘 다 그 계정의 다른 로그인을 끊습니다. 비밀번호가 새었을 수 있으면 초기화하지 않고 아래 '비밀번호가 샌 것 같을 때'를 따릅니다.
- 5번 틀려 잠기면 15분 동안 앱 코드가 막힙니다. 맞는 복구 코드는 잠긴 동안에도 통합니다. 이미 로그인한 창은 끊기지 않습니다. 15분이 지나도 틀린 횟수는 남아, 맞는 코드를 넣기 전에 한 번만 틀려도 다시 잠깁니다. 본인이 틀리지 않았는데 되풀이해 잠기면 비밀번호가 새었을 수 있습니다. 아래 '비밀번호가 샌 것 같을 때'를 따릅니다.

**일반 사용자의 2단계 인증**

- 일반 사용자는 `환경설정 > 보안 · 계정`에서 스스로 켭니다. `ADMIN_2FA_ENABLED`와 상관없이 `ADMIN_2FA_KEY`만 있으면 됩니다. 스위치를 꺼 둔 서버도 키를 넣어 둡니다. 키가 없으면 켤 수 없고, 이미 켠 사용자는 복구 코드로만 로그인합니다.
- 처음 배포하기 전에 다음을 확인합니다.
  1. 빌드에 `VITE_OPERATOR_NAME`과 `VITE_OPERATOR_EMAIL`이 있습니다. 로그인하지 못하는 사용자가 볼 연락처이므로 없으면 운영에 넣지 않습니다.
  2. `infra/deploy/.env`에 `ADMIN_2FA_KEY`가 있습니다.
  3. 관리자가 아닌데 등록이 남은 계정을 조회합니다. 본인 것이 아니면 아래 '행 삭제'의 `DELETE` 두 문장으로 지웁니다. 지운 시각을 작업 원장에 적고, 72시간 안에는 그 계정에 임시 비밀번호를 발급하지 않습니다. 남겨 두면 배포 뒤 그 계정에 코드를 묻습니다.

     ```sql
     SELECT u.id, u.email, u.st FROM users u
     JOIN admin_totp t ON t.user_id COLLATE utf8mb4_unicode_ci = u.id
     WHERE u.role <> 'ADMIN' AND t.secret_enc IS NOT NULL;
     ```

  4. 개인정보처리방침의 새 문구를 확정했습니다.
- DB를 백업하고 V23, 서버, 웹을 함께 배포합니다. 이번에는 `release.sh --rolling`을 쓰지 않습니다. 데스크톱·모바일 앱도 다시 만들어 배포합니다. 2단계 인증을 켠 계정은 비밀번호 변경과 탈퇴 신청에 코드도 필요해 옛 앱에서는 할 수 없습니다.
- 등록한 사용자가 생긴 뒤에는 앞 판으로 되돌리지 않습니다. 되돌린 적이 있으면 다시 배포하기 전에 등록한 사용자의 로그인을 끊습니다. `login_session` 표는 남겨 둡니다.

  ```sql
  UPDATE users u JOIN admin_totp t ON t.user_id COLLATE utf8mb4_unicode_ci = u.id
  SET u.auth_version = u.auth_version + 1
  WHERE u.role <> 'ADMIN' AND t.secret_enc IS NOT NULL;
  ```

- 인증 앱과 복구 코드를 모두 잃은 사용자는 이 순서로 초기화합니다.
  1. 가입한 이메일 주소에서 온 요청인지 봅니다. 다른 주소의 요청은 받지 않습니다.
  2. 감사 로그에서 그 계정의 '2단계 인증 잠김'을 봅니다.
  3. 비밀번호가 새었을 수 있으면 초기화하지 않고 계정을 정지합니다.
  4. 최고 관리자가 사용자 관리에서 **2단계 인증 초기화**를 누르고 자기 비밀번호를 넣습니다. 그 계정의 모든 로그인이 끊깁니다.
  5. 비밀번호만으로 로그인되므로, 비밀번호를 바꾸고 2단계 인증을 다시 켜도록 안내합니다.
  6. 초기화한 뒤 72시간은 임시 비밀번호를 발급할 수 없고, 발급한 뒤 72시간은 초기화할 수 없습니다.
- 2단계 인증을 켠 일반 사용자는 `ADMIN_2FA_ENABLED`가 켜진 서버에서만 관리자로 바꿀 수 있습니다.

**계정 관리 작업의 비밀번호 확인**

- 계정 만들기(`POST /api/admin/users`, 화면 없음)와 역할 바꾸기(`PUT /api/admin/users/{id}/roles`, 사용자 관리의 역할 관리)는 요청하는 최고 관리자의 현재 비밀번호를 받습니다. 2단계 인증을 켜고 끈 것과 상관없고, 역할을 더하든 빼든 같습니다(DEC-191). API를 직접 부르면 본문에 `currentPassword`를 넣습니다. 명령 기록·문서·작업 원장에 값을 남기지 않습니다.
- 계정을 삭제할 때(`PUT /api/admin/users/{id}`의 `status`를 `DELETED`로, 화면 없음, DEC-420), 관리자 역할이 있는 계정을 다시 ACTIVE로 바꿀 때(같은 주소, DEC-194)와 다른 관리자의 2단계 인증을 초기화할 때(`POST /api/admin/users/{id}/2fa-reset`, DEC-195)도 같은 방식으로 `currentPassword`를 받습니다. 임시 비밀번호를 발급할 때(`POST /api/admin/users/{id}/temporary-password`, DEC-344)와 본인이 재설정 코드를 받을 때(`POST /api/user/password-reset-code`, DEC-346)도 같습니다.
- 5번 틀리면 15분 동안 계정 만들기·역할 바꾸기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급·재설정 코드 받기·비밀번호 변경·탈퇴 신청·인증 앱 등록과 바꾸기·복구 코드 재발급·2단계 인증 끄기가 함께 막힙니다. 로그인은 막히지 않습니다. 15분이 지나도 틀린 횟수는 5로 남아, 맞는 비밀번호를 넣기 전에 한 번만 틀려도 다시 잠깁니다. 급히 회수해야 하는데 잠겼으면 다른 최고 관리자가 하거나 아래 1번의 DB 명령을 씁니다.

**비밀번호가 샌 것 같을 때**

**초기화도 행 삭제도 하지 않습니다.** 둘 다 다음 등록을 비밀번호만으로 받으므로 먼저 등록한 사람이 관리자 계정을 갖습니다. 삭제한 관리자는 되살리면 일반 계정이 되고 역할은 다시 줍니다(DEC-420).

- 본인이 로그인해 둔 사용자 화면(웹·앱)이 있으면 거기 설정에서 비밀번호를 바꿉니다. 다른 로그인이 모두 끊기며 이것으로 끝납니다.
- 창이 없으면 관리자 역할을 뺀 채로 비밀번호를 바꿉니다. 역할을 빼도 인증 앱 등록은 남아 로그인과 비밀번호 변경에 코드를 묻습니다. 등록이 없는 계정은 비밀번호만으로 로그인되므로, 본인이 바로 로그인할 수 있을 때 시작합니다. 삭제한 계정은 되살리면 역할이 빠지므로 되살린 뒤 2번부터 합니다.

1. 관리자 역할을 모두 뺍니다. 관리자 길이 열려 있으면 다른 최고 관리자가 사용자 관리의 역할 관리에서 모두 해제하고 자기 비밀번호를 넣어 저장합니다. 인증 앱 등록과 복구 코드는 남습니다. 길이 닫혀 있거나 다른 최고 관리자가 없으면 DB에서 실행합니다. 로그인이 모두 끊기고, 역할 표와 인증 앱 등록은 남습니다. 재설정 코드와 임시 비밀번호를 먼저 비우는 것은 역할 관리 화면과 같은 결과가 되게 하기 위해서이며, 바뀐 행이 0개여도 됩니다. 적힌 순서대로 실행합니다.

   ```sql
   SELECT id FROM users WHERE email = '<관리자 이메일>';
   UPDATE account_recovery
   SET code_changed_utc = IF(code_hash IS NULL, code_changed_utc, UTC_TIMESTAMP(6)),
       code_hash = NULL, temp_hash = NULL, temp_expires_utc = NULL
   WHERE user_id = '<계정 ID>';
   UPDATE users SET role = 'USER', auth_version = auth_version + 1 WHERE id = '<계정 ID>';
   ```

2. 본인이 일반 계정으로 로그인해 설정에서 비밀번호를 바꿉니다. 두 번 다 인증 앱 코드나 복구 코드를 넣습니다. 둘 다 잃었으면 본인인지 확인한 뒤 4번을 먼저 합니다.
3. 본인이 바꿨는지 다른 연락 방법으로 확인합니다. 본인의 비밀번호가 맞지 않는다고 나오면 남이 먼저 바꾼 것입니다. 잠겼다는 안내 때문에 바로 바꾸지 못할 때도 같이 봅니다(남이 일부러 틀려 잠글 수 있습니다). 역할을 돌려주지 말고 계정을 정지합니다.

   관리자 길이 열려 있으면 다른 최고 관리자가 사용자 관리에서 정지합니다. 선배 자격과 대기 중인 증빙도 함께 정리됩니다. 길이 닫혀 있으면 위 [계정 직접 정지](#선배-인증-자료와-계정-직접-정지)의 SQL을 씁니다.

4. 휴대폰을 잃었거나 등록한 앱·복구 코드가 본인 것인지 확실하지 않으면, 아래 '행 삭제'의 첫 SQL 묶음을 지금 실행합니다.
5. 역할을 다시 줍니다. 되살린 계정의 역할은 역할 관리에서만 다시 주고 아래 SQL은 쓰지 않습니다. 화면에서 뺐으면 역할 관리에서 다시 고르고 자기 비밀번호를 넣어 저장합니다(등록이 남아 있으면 `ADMIN_2FA_ENABLED`가 켜진 서버에서만 됩니다). DB로 뺐으면 다음을 실행합니다. 등록이 남아 있으면 쓰던 인증 앱으로 로그인하고, 지웠으면 새 비밀번호로 로그인해 등록합니다. 둘째 문장은 1번과 같은 까닭으로 함께 실행합니다.

   ```sql
   UPDATE users SET role = 'ADMIN', auth_version = auth_version + 1 WHERE id = '<계정 ID>';
   UPDATE account_recovery
   SET code_changed_utc = IF(code_hash IS NULL, code_changed_utc, UTC_TIMESTAMP(6)),
       code_hash = NULL, temp_hash = NULL, temp_expires_utc = NULL
   WHERE user_id = '<계정 ID>';
   ```

끝날 때까지 다른 최고 관리자의 역할과 상태를 바꾸지 않습니다. DB로 뺀 계정은 역할 표에 남아 "남은 최고 관리자"로 세어집니다. 5번 전에 이 계정의 역할을 화면에서 저장하면 관리자로 돌아갑니다. 틀린 코드 횟수와 잠금은 남으므로, 잠겨 있었다면 잠금이 풀린 뒤에 코드를 넣습니다.

**행 삭제**

비밀번호가 새었을 수 있으면 지우지 말고 먼저 위의 '비밀번호가 샌 것 같을 때'를 따릅니다. 다음 가운데 하나일 때 씁니다.

- 관리자 길이 닫혀 있고 휴대폰을 잃었을 때. 복구 코드가 남아 있어도 앱을 바꿀 방법이 이것뿐입니다.
- 휴대폰과 복구 코드를 모두 잃었고 초기화해 줄 다른 최고 관리자가 없을 때.

```sql
SELECT id FROM users WHERE email = '<관리자 이메일>';
DELETE FROM admin_totp WHERE user_id = '<계정 ID>';
DELETE FROM admin_recovery_code WHERE user_id = '<계정 ID>';
INSERT INTO account_recovery (user_id, two_factor_reset_utc) VALUES ('<계정 ID>', UTC_TIMESTAMP(6))
ON DUPLICATE KEY UPDATE two_factor_reset_utc = UTC_TIMESTAMP(6);
```

마지막 문장은 지운 시각을 남깁니다. 서버는 그때부터 72시간 동안 그 계정의 임시 비밀번호 발급을 409로 막습니다. 이 문장을 실행하지 못했으면 작업 원장에 지운 시각을 적고 72시간이 지난 뒤에 발급합니다.

휴대폰을 도난당했거나 남의 손에 있을 수 있으면 **반드시** 그 계정의 로그인도 모두 끊습니다. 행 삭제만으로는 이미 있는 로그인이 끊기지 않습니다. 본인이 새로 로그인하기 **전에** 실행합니다(뒤에 실행하면 새 로그인도 끊깁니다).

```sql
UPDATE users SET auth_version = auth_version + 1 WHERE id = '<계정 ID>';
```

- 지운 계정은 다음 로그인에서 비밀번호만으로 새로 등록합니다. 본인이 바로 로그인할 수 있을 때 지웁니다.
- 틀린 코드 횟수와 잠금은 지워지지 않습니다. 잠겨 있었다면 15분 뒤에 등록하고, 등록 코드를 한 번만 틀려도 다시 잠깁니다.
- 감사 로그에 남지 않으므로 누가·언제·왜 지웠는지 작업 원장에 적습니다.

**키 교체**

키를 바꾸면 저장한 비밀 값이 풀리지 않아 앱 코드 확인이 503이 됩니다. 복구 코드는 키를 쓰지 않아 그대로 통합니다. 옛 키를 함께 받는 기능은 없습니다.

- 관리자 길이 열려 있으면: `.env`의 키를 바꾸고 `docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml up -d --wait api`로 API를 다시 만든 뒤, 각자 복구 코드로 로그인해 인증 앱을 바꿉니다.
- 길이 닫혀 있으면 아래 순서로 하고, 끝나면 관리자 모두가 바로 로그인해 등록합니다. 비밀번호가 새었을 수 있는 관리자는 지우기 전에 위 '비밀번호가 샌 것 같을 때'의 1번으로 역할을 빼고, 비밀번호를 바꾼 것을 확인한 뒤 돌려줍니다.

  ```bash
  docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml stop api
  sh scripts/deploy/backup.sh
  # 위의 DB 접속 명령으로 들어가 아래 두 문장을 실행한 뒤, .env의 ADMIN_2FA_KEY를 새 값으로 바꿉니다.
  docker compose --env-file infra/deploy/.env -f infra/deploy/compose.yml up -d --wait api
  ```

  ```sql
  DELETE t FROM admin_totp t JOIN users u ON t.user_id COLLATE utf8mb4_unicode_ci = u.id WHERE u.role = 'ADMIN';
  DELETE c FROM admin_recovery_code c JOIN users u ON c.user_id COLLATE utf8mb4_unicode_ci = u.id WHERE u.role = 'ADMIN';
  ```

  지운 시각을 작업 원장에 적고, 72시간 안에는 이 계정들에 임시 비밀번호를 발급하지 않습니다.

- 2단계 인증을 켠 일반 사용자의 행은 지우지 않습니다. 복구 코드로 로그인해 `보안 · 계정`에서 인증 앱을 바꾸도록 알립니다. 복구 코드도 없으면 위의 초기화 순서를 따릅니다.

**키 보관**: 키가 든 `.env`를 DB 덤프와 같은 곳에 두지 않습니다. 둘이 함께 새면 관리자와 사용자의 인증 앱 비밀 값이 풀립니다. 덤프를 다른 곳으로 옮길 때는 `infra/deploy/backups`의 `*.sql` 파일만 옮깁니다. release.sh가 중간에 끊기면 키가 든 `.env` 사본(`.env-next.*`)이 같은 폴더에 남을 수 있으므로 지웁니다.

## 비밀번호를 잊은 계정 복구

사용자는 미리 받아 둔 재설정 코드로 로그인 화면의 **비밀번호를 잊으셨나요?**에서 스스로 바꿉니다(DEC-346). 코드가 없는 사람만 운영자에게 메일을 보내고, 최고 관리자가 임시 비밀번호를 발급합니다(DEC-344·345). 아래 SQL과 관리자 계정 복구 순서는 2027-01-02에 일회용 MySQL 8.4와 실제 서버에서 API와 SQL로 실행해 확인했습니다(07 RUN-456). 인증 앱과 복구 코드도 모두 잃은 경우는 72시간 안의 발급이 막히는 것까지만 확인했고, 72시간 뒤의 순서는 실행하지 않았습니다. 관리자 화면과 운영 서버에서도 확인하지 않았습니다. 이 문서에서 DB로 관리자 역할을 바꾸는 문장 네 묶음은 일회용 MySQL 8.4에서 따로 실행해 확인했습니다(07 RUN-459).

**배포할 때**

1. 처리방침 v2.7을 시행할 준비가 됐고 V24·V25가 먼저 적용돼 있어야 합니다. 빌드에 `VITE_OPERATOR_NAME`과 `VITE_OPERATOR_EMAIL`이 있어야 코드가 없는 사람이 연락할 곳이 보입니다.
2. 서버를 먼저, 웹을 함께 또는 바로 뒤에 올립니다. 모바일·데스크톱 앱도 새 판으로 배포합니다. 임시 비밀번호 발급은 웹·앱·데스크톱이 모두 새 판이 된 뒤에 시작합니다.
3. **배포 뒤 72시간은 임시 비밀번호를 발급하기 전에 감사 로그에서 그 계정을 찾아** '2단계 인증 초기화'(`TWO_FACTOR_RESET`)와 '계정 역할·상태 변경'(`USER_UPDATE`)의 계정 삭제를 확인합니다. 72시간 안의 기록이 있으면 그 기록에서 72시간이 지난 뒤에 발급합니다. 앞 판으로 되돌렸다가 다시 올린 때도 같습니다.

**요청을 받으면**

1. 가입한 이메일 주소에서 온 요청인지 봅니다. 다른 주소의 요청은 받지 않습니다.
2. 마지막으로 로그인한 때와 쓰던 기기·브라우저를 물어봅니다. 비밀번호, 재설정 코드, 2단계 인증 코드는 묻지 않습니다.
3. 감사 로그에서 그 계정의 본인 확인 자료 열람과 임시 비밀번호 발급을 함께 봅니다. 다른 관리자가 이미 처리하고 있으면 멈춥니다.
4. 최고 관리자가 사용자 관리에서 그 계정의 **임시 비밀번호**를 누르고, 창의 본인 확인 자료(마지막 로그인, 남아 있는 로그인의 기기·브라우저와 시각)와 답을 견줍니다. 창을 열 때마다 감사 로그에 열람이 남습니다. 확신할 수 없으면 발급하지 않습니다.
5. 비밀번호가 새었을 수 있으면 **기존 비밀번호 폐기**를 켭니다. 정지한 계정은 유출 때문에 막은 것만 **정지 해제하고 임시 비밀번호**로 발급합니다. 이용 규칙 위반으로 정지한 계정에는 발급하지 않습니다.
6. 자기 비밀번호를 넣고 발급합니다. 그 계정의 모든 로그인이 끊깁니다.
7. 보이는 값을 복사해 **가입한 이메일 주소로만** 보냅니다. 창을 닫으면 다시 볼 수 없습니다. 작업 원장·채팅·문의 답변에 값을 적지 않고, 보낸 뒤 클립보드를 비웁니다.
8. 메일에는 24시간 안에 로그인 화면의 비밀번호 칸에 이 값을 넣고, 이어지는 화면에서 새 비밀번호를 정하라고 적습니다. 2단계 인증을 켠 계정은 인증 앱 코드나 복구 코드도 필요합니다. 받은 본인 확인 메일은 복구를 마친 뒤 30일이 지나면 메일함과 휴지통에서 지웁니다(DEC-482).
9. 작업 원장에 요청 시각, 확인한 내용, 발급한 관리자, 결과를 적습니다. 값은 적지 않습니다.

- 24시간이 지났거나 값을 잃었으면 1번부터 다시 합니다. 다시 발급하면 앞의 값은 통하지 않습니다.
- 사용자가 원래 비밀번호로 로그인을 마치면 임시 비밀번호는 없어집니다.
- 탈퇴로 닫혔거나 삭제한 계정, 관리자 역할이 있는 계정, 자기 계정에는 발급할 수 없습니다.
- 2단계 인증 초기화와 임시 비밀번호 발급 사이에는 72시간을 둡니다. 서버가 409와 할 수 있는 시각을 알려 줍니다.

**관리자가 비밀번호를 잊었을 때**

관리자 계정은 재설정 코드를 쓰지 않습니다. 관리자 역할을 뺀 동안 임시 비밀번호로 바꾸고 역할을 돌려줍니다. 비밀번호가 새었을 수 있으면 [관리자 2단계 인증](#관리자-2단계-인증)의 '비밀번호가 샌 것 같을 때'를 먼저 봅니다.

1. 본인인지 다른 연락 방법으로 확인합니다.
2. 다른 최고 관리자가 사용자 관리의 역할 관리에서 관리자 역할을 모두 해제합니다. 인증 앱 등록과 복구 코드는 남습니다.
3. 위 '요청을 받으면'의 3~9번대로 임시 비밀번호를 발급해 보냅니다.
4. 본인이 그 값으로 로그인해 새 비밀번호를 정합니다. 인증 앱 코드나 복구 코드도 넣습니다.
5. 본인이 바꿨는지 다른 연락 방법으로 확인하고 역할을 다시 줍니다. 그 사람이 새 비밀번호를 정하기 전에는 서버가 409로 막습니다. 인증 앱 등록이 남아 있으면 `ADMIN_2FA_ENABLED`가 켜진 서버에서만 되고, 꺼진 서버에서는 이때도 409입니다. 꺼 둔 서버면 `.env`에서 `ADMIN_2FA_ENABLED=true`로 바꾸고 '끄는 순서' 3번의 명령으로 API를 다시 만든 뒤 역할을 줍니다. 켜져 있는 동안 관리자는 모두 로그인할 때 인증 앱 코드를 넣고, 등록하지 않은 관리자는 등록부터 합니다. 다시 끄려면 '끄는 순서'를 따릅니다.

최고 관리자가 혼자면 먼저 두 번째 최고 관리자를 만듭니다.

1. 다른 이메일로 `/auth/signup`에서 가입합니다.
2. [관리자 2단계 인증](#관리자-2단계-인증)의 명령으로 DB에 접속해 그 계정을 최고 관리자로 지정합니다. 마지막 문장은 그 계정의 재설정 코드와 임시 비밀번호를 비워 역할 관리 화면과 같은 결과가 되게 합니다. 바뀐 행이 0개여도 됩니다.

   ```sql
   SELECT id FROM users WHERE email = '<두 번째 관리자 이메일>';
   UPDATE users SET role = 'ADMIN' WHERE id = '<계정 ID>';
   UPDATE account_recovery
   SET code_changed_utc = IF(code_hash IS NULL, code_changed_utc, UTC_TIMESTAMP(6)),
       code_hash = NULL, temp_hash = NULL, temp_expires_utc = NULL
   WHERE user_id = '<계정 ID>';
   ```

3. 새 계정으로 로그인해 인증 앱을 등록하고, 위 1~5번을 합니다. DB에서 지정한 것은 감사 로그에 남지 않으므로 작업 원장에 적습니다.
4. 두 번째 계정은 그대로 두어 최고 관리자를 두 명으로 유지합니다.

인증 앱과 복구 코드도 모두 잃었으면 역할을 뺀 뒤 [관리자 2단계 인증](#관리자-2단계-인증)의 '행 삭제'에 있는 첫 SQL 묶음을 모두 실행하고, **72시간이 지난 뒤에** 임시 비밀번호를 발급합니다.

**해시 칸 비우기**

백업을 복원했을 때, 앞 판 서버로 되돌릴 때, 되돌렸다가 새 판을 다시 올릴 때 API를 멈춘 채 실행합니다. 남아 있던 재설정 코드와 임시 비밀번호가 모두 통하지 않게 됩니다. 로그인과 원래 비밀번호는 그대로입니다.

```sql
UPDATE account_recovery
SET code_changed_utc = IF(code_hash IS NULL, code_changed_utc, UTC_TIMESTAMP(6)),
    code_hash = NULL, temp_hash = NULL, temp_expires_utc = NULL
WHERE code_hash IS NOT NULL OR temp_hash IS NOT NULL;
SELECT COUNT(*) FROM account_recovery WHERE code_hash IS NOT NULL OR temp_hash IS NOT NULL;
```

결과가 0이면 끝입니다. 코드를 받아 두었던 사용자에게는 홈에서 다시 받으라는 안내가 보입니다. 발급한 값을 아직 쓰지 못한 사람에게는 다시 발급합니다.

## 운영 인수인계

환경·도메인·전체 SHA·이미지·DB 이력·백업과 복구 증거·비밀값 위치·권한·알림·담당·최근 장애·남은 과제를 전달합니다. 실제 비밀값은 문서에 쓰지 않습니다. 설치는 [환경 준비](../development/environments.md), 검수는 [배포 계획](../deployment/release-plan.md), 변경은 [릴리스 원장](../releases/README.md)으로 연결합니다.

# 모니터링 1차 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 관리자 화면에서 요청 수·오류·응답 시간을 보고, 서비스가 멈추거나 백업이 실패하면 Discord로 알 수 있게 준비한다. 서버 주소와 웹훅은 나중에 `.env`에 적는다.

**Spec:** [설계](../specs/2026-12-26-monitoring-design.md)(이하 설계). 결정 DEC-220~227과 한계는 설계를 따른다.

**순서:** Task 1 → 2. Task 3 → 4(둘 다 `nginx.conf`와 `compose.yml`을 고친다). 1·2와 3·4는 서로 기다리지 않는다. Task 5는 마지막.

## Global Constraints

- 브랜치 `feat/monitoring`. 푸시·PR·병합·배포와 운영 DB 변경은 하지 않는다.
- 새 실행 의존성과 Flyway 마이그레이션은 없다.
- 새 설정은 모두 환경변수이고 `infra/deploy/.env.example`에는 빈칸만 둔다. 실제 주소·웹훅·도메인을 저장소, 시험, 기록에 적지 않는다.
- `compose.yml`의 새 변수에는 `${이름:?}`를 쓰지 않는다. 꺼 둔 프로필의 변수도 읽으므로 `backup.sh`와 `release.sh`가 멈춘다. `${이름:-}`를 쓴다.
- `/actuator`에 여는 것은 `health,info` 그대로, health의 상세는 `never` 그대로다.
- 로그·알림에 본문, 토큰, 쿼리 문자열, 예외 메시지, 웹훅 주소를 넣지 않는다.
- `docs/`는 공개된다. 로그와 보안 규칙은 "이렇게 한다"로만 적고, 고치기 전 상태나 남은 약점을 적지 않는다. 그런 내용은 보고에만 쓴다.
- 시험을 먼저 쓰고 실패를 확인한 뒤 구현한다. 새 소스 파일 첫 줄은 한국어 한 줄 주석(스크립트는 `#!/bin/sh` 다음 줄).
- **선배 기능 브랜치(`feat/mentor`)와 함께 고치는 파일**: `operations/AdminService.java`, `feature/FeatureTestConfig.java`, `frontend/scripts/frontend-api-contract.mjs`, `docs/api/frontend-backend-2026-10-10/*`, `docs/design/17-admin-console.md`. 필요한 줄만 고치고 정렬이나 정리를 하지 않는다. 생성 문서가 충돌하면 손으로 합치지 말고 병합한 뒤 생성기를 다시 돌린다.
- 기록 번호: DEC-220부터, RUN-370부터, IMP-090부터.

Java 경로는 `backend/src/main/java/kr/timebar/diary/`, 시험은 `backend/src/test/java/kr/timebar/diary/` 아래다. `gradlew`는 `backend/`, `node --test`는 `frontend/`에서 돌린다.

---

## Task 1: 요청 수치를 관리자 API에 더한다 (RUN-370)

**Files**
- Create: `operations/RequestMetrics.java`, 시험 `operations/RequestMetricsTest.java`
- Modify: `operations/AdminService.java`(생성자 맨 뒤 인자 `MeterRegistry meters`, 필드, `monitoring()`의 `requests` 한 항목), `backend/src/main/resources/application.yml`
- Modify(시험): `feature/FeatureTestConfig.java`와 `operations/AccountRowConcurrencyTest.java`(생성자에 `new SimpleMeterRegistry()`), `operations/AuditLogTest.java`, `config/ApplicationStartupTest.java`
- Modify(계약): `frontend/scripts/frontend-api-contract.mjs`의 `responseOverrides` 한 줄, 다시 만든 `docs/api/`

**Interface**
- `RequestMetrics.read(MeterRegistry registry)` → `Map<String, Object>`. 정적 함수 하나이고 빈이 아니다.
- 응답: `data.requests = { count, serverErrors, unavailable, averageMs, maxMs }`. 모두 0 이상의 정수. 요청이 없으면 모두 0. 기존 네 값과 권한(`require(SYSTEM)`)은 그대로.
- 계약: `'GET /api/admin/monitoring': flexible({ requests: filled({ … integer(0) }) })`

**정확한 값**
- 읽는 타이머 `http.server.requests`. 빼는 `uri` 태그: `/actuator`로 시작하는 것, `/api/chat/events`. 나머지는 `UNKNOWN`까지 모두 더한다.
- `serverErrors`는 `status` 태그가 `5`로 시작, `unavailable`은 `503`. `averageMs`는 전체 시간 합 ÷ 전체 수, `maxMs`는 타이머별 최댓값 가운데 가장 큰 값. 둘 다 반올림.
- `application.yml`의 `management.metrics`: `web.server.max-uri-tags: 1000`, `distribution.expiry.http.server.requests: 20m`. 버퍼가 3개라 최댓값은 40~60분 남는다.

**먼저 쓰는 시험**
- `RequestMetricsTest`(`SimpleMeterRegistry`): `sumsEveryRouteAndStatus`, `countsFailuresBeforeRouting`(`uri=UNKNOWN`, 500), `leavesOutHealthChecksAndTheChatStream`, `reports503Separately`, `allZeroWithoutRequests`
- `AuditLogTest.monitoringIsAdminOnlyAndReportsMeasuredValues`: 항목 수 4 → 5, `requests.count`가 숫자, 일반 계정은 403 그대로
- `ApplicationStartupTest`: 이 시험은 `application.yml`을 읽지 않는다. 실제 파일에서 `management.metrics.`, `management.endpoints.`, `management.endpoint.`로 시작하는 값만 읽어(`YamlPropertySourceLoader`) `start(...)`에 넘기는 도우미를 두고 아래를 더한다. `management.health.`는 `start()`가 이미 넘기므로 뺀다(같은 인자가 둘이면 쉼표로 합쳐진다).
  - `realRequestsAreCounted`: 토큰 없는 API 요청 2번(401)이면 `count`가 2 늘고 `/actuator/health`는 늘지 않는다. 기록이 응답보다 조금 늦을 수 있어 최대 5초 기다린다.
  - `onlyHealthAndInfoAreExposed`: `WebEndpointsSupplier`의 ID가 `health`, `info`뿐이다.
  - `everyRouteFitsTheUriTagLimit`: `RequestMappingHandlerMapping`의 경로 수가 설정한 상한보다 작다.

**확인**
- `./gradlew test --tests '*RequestMetricsTest' --tests '*AuditLogTest' --tests '*AdminRolesTest' --tests '*AccountRowConcurrencyTest' --tests '*ApplicationStartupTest' --console=plain`
- 루트에서 `node frontend/scripts/frontend-api-contract.mjs` 뒤 `--check`, `node frontend/scripts/api-inventory.mjs --check`
- `node --test tests/frontend-api-contract.test.mjs`

---

## Task 2: 로그/모니터링 화면에 '요청' 묶음을 더한다 (RUN-371)

`DESIGN.md`를 처음부터 끝까지 읽고 시작한다.

**Files**
- Modify: `frontend/src/views/admin/AdminMonitoringView.vue`, `frontend/src/features/admin/monitoring.mjs`(머리 주석도), `frontend/src/features/i18n/dictionary.mjs`(모니터링 항목 옆)
- Test: `frontend/tests/admin-monitoring.test.mjs`

**Interface**
- `requestFigures(requests)` → `{ count, serverErrors, unavailable, average, max }` 문자열. 값이 없거나 숫자가 아니면 "—"(예전 서버의 응답). `count`가 0이면 `average`와 `max`는 "—".

**모양**
- 기존 카드 묶음 위에 `h3` "서버", 새 묶음 위에 `h3` "요청". 새 묶음도 `.metrics`에 카드 세 장이고, 열 수는 인라인 스타일이 아니라 scoped 클래스의 `--metric-cols: 3`으로 정한다.
- 색은 잉크와 muted만 쓴다. 오류가 있어도 색을 바꾸지 않는다. 불러오는 중·오류·다시 시도는 지금 화면의 것을 그대로 쓴다.

| 자리 | 한국어 | 영어 |
| --- | --- | --- |
| 제목 | 서버 / 요청 | Server / Requests |
| 묶음 설명 | 서버가 시작된 뒤의 값이에요. 서버를 다시 시작하면 0부터 다시 세요. | Counted since the server started. Restarting the server resets these to 0. |
| 카드 1 | 요청 수 | Requests |
| 카드 1 설명 | 상태 확인과 채팅 실시간 연결은 빼고 세요 | Health checks and live chat connections aren't counted |
| 카드 2 | 서버 오류(5xx) | Server errors (5xx) |
| 카드 2 설명 | 그중 503 {n}건. 아직 연결하지 않은 기능의 응답도 들어 있어요 | {n} of these are 503, including features that aren't connected yet |
| 카드 3 | 평균 응답 시간 | Average response time |
| 카드 3 설명 | 최근 1시간쯤의 최댓값 {n} ms | Highest in about the last hour: {n} ms |
| 아래 안내 | 장애 기록과 알림 규칙은 이 화면에 없어요. 여러 서버를 운영하면 각 서버의 값이 다를 수 있어요. | Incident records and alert rules aren't on this screen. With several servers, each may show different values. |

아래 안내는 "API 성공률·응답 시간·오류 수…"로 시작하는 지금 문장을 바꾸는 것이다. 사전의 옛 항목은 지운다.

**먼저 쓰는 시험**
- `요청 수치를 사람이 읽는 값으로 바꾼다`: 보통 값, 1,000 이상의 쉼표, `count` 0, `requests` 없음
- `모니터링 화면은 서버 값만 쓰고…`: 새 안내 문장으로 단언을 바꾸고, `requestFigures`를 쓰는지와 화면이 `--c-signal`·`--c-danger`를 쓰지 않는지를 더한다. `store/adminOps`와 `role="switch"`가 없다는 단언은 그대로

**확인**
- `node --test tests/admin-monitoring.test.mjs tests/i18n-dictionary.test.mjs`, `npm run build:web`
- 브라우저: 1440·1024·768·390·320px과 200% 확대, 네 모드, 한국어·영어, 요청 0건·오류 상태. 실행하지 못한 것은 `NOT_RUN`으로 적는다.

---

## Task 3: 요청 번호, 가린 접근 로그, 로그 용량 (RUN-372)

**Files**
- Create: `config/RequestIdFilter.java`, 시험 `config/RequestIdFilterTest.java`, `frontend/tests/deploy-monitoring.test.mjs`
- Modify: `backend/src/main/resources/log4j2.xml`, `log4j2-deploy.xml`, `log4j2-chat-local.xml`, `infra/deploy/nginx.conf`, `compose.yml`, `compose.https.yml`, `Caddyfile`
- Test: `frontend/tests/nginx-config.test.mjs`

**`RequestIdFilter`**
- `OncePerRequestFilter`, `@Component`, `@Order(Ordered.HIGHEST_PRECEDENCE)`. ASYNC와 ERROR 재전송에서도 돈다.
- 머리글 `X-Request-ID`가 `[0-9a-f]{32}`에 정확히 맞으면 쓰고, 아니면 하이픈을 뺀 새 UUID. 요청 속성에 두어 재전송에서 같은 번호를 쓴다. MDC 키는 `requestId`, `finally`에서 지운다. 응답 머리글에는 넣지 않는다.

**로그 설정**
- log4j2 세 파일의 패턴에서 `[%t]` 바로 뒤에 `[%X{requestId}]`.
- `log4j2-deploy.xml`에 `org.hibernate.engine.jdbc.spi.SqlExceptionHelper` 로거를 `OFF`로 둔다. DB 오류도 `ApiExceptionHandler`의 규칙(종류와 위치만)을 따른다.

**`nginx.conf`**(Nginx 1.28 컨테이너에서 확인한 값)

```nginx
map $request_uri $log_path {
    "~*^(?<public_prefix>/api/public/portfolios/|/p/)[^/?]+(?<public_rest>[^?]*)" "$public_prefix***$public_rest";
    "~^(?<plain_path>[^?]*)" "$plain_path";
}
log_format timebar '$remote_addr [$time_iso8601] "$request_method $log_path" $status $upstream_status $body_bytes_sent $request_time $request_id';
```

- `server` 안: `access_log /var/log/nginx/access.log timebar;`, `error_log /var/log/nginx/error.log crit;`
- `location /api/`: `proxy_set_header X-Request-ID $request_id;`

**`Caddyfile`**: 전역 블록의 `log`에 `format filter`를 두고 `request>uri delete`, `request>headers delete`(Caddy 2.10에서 확인). 접근 로그는 켜지 않는다.

**Compose**: 모든 서비스에 `logging`: `driver: json-file`, `max-size: "10m"`, `max-file: "5"`. `compose.yml`은 `x-logging` 앵커 하나를 함께 쓴다. 앵커는 파일을 넘지 못하므로 `compose.https.yml`의 `edge`에는 직접 적는다.

**먼저 쓰는 시험**
- `RequestIdFilterTest`: `keepsTheProxyId`, `replacesAnyOtherValue`(없음, 31자, 대문자, 줄바꿈 포함), `asyncAndErrorDispatchesKeepTheSameId`, `clearsTheIdEvenWhenTheRequestFails`
- `nginx-config.test.mjs`: `접근 로그 형식은 가린 경로와 요청 번호만 쓴다`(형식의 변수가 위 목록과 같다), `공개 링크의 토큰은 ***로 적힌다`(`map`의 정규식을 꺼내 `/p/abc?x=1`, `/P/abc`(웹 라우터가 대소문자를 가리지 않는다), `/api/public/portfolios/abc/attachments/7`, `/planner?date=1`로 확인), `API에 요청 번호를 넘긴다`
- `deploy-monitoring.test.mjs`: `모든 서비스에 로그 용량 한도가 있다`(두 Compose 파일), `로그 설정 세 개가 모두 요청 번호를 찍는다`

**확인**
- `./gradlew test --tests '*RequestIdFilterTest' --tests '*ApplicationStartupTest' --console=plain`
- `node --test tests/nginx-config.test.mjs tests/deploy-monitoring.test.mjs tests/upload-limits.test.mjs`
- 루트에서 `docker run --rm -v "$PWD/infra/deploy/nginx.conf:/etc/nginx/conf.d/default.conf:ro" nginx:1.28-alpine nginx -t`
- `docker run --rm -e APP_DOMAIN=example.test -v "$PWD/infra/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2.10-alpine caddy validate --config /etc/caddy/Caddyfile`
- 값을 가짜로 채운 임시 env 파일로 `docker compose … config --quiet`(기본, HTTPS 겹침 둘 다)

---

## Task 4: 상태 주소, 감시, 백업 실패 알림 (RUN-373)

**Files**
- Create: `scripts/deploy/alert.sh`, `scripts/deploy/watch.sh`
- Modify: `scripts/deploy/backup.sh`, `infra/deploy/nginx.conf`, `infra/deploy/compose.yml`, `infra/deploy/.env.example`
- Test: `frontend/tests/deploy-monitoring.test.mjs`(Task 3의 파일), `nginx-config.test.mjs`
- `release.sh`는 고치지 않는다. Compose가 `.env`의 `COMPOSE_PROFILES`를 읽는다.

**환경변수**(`.env.example`에 영어 설명과 함께)

| 이름 | 예시 파일 | 비었을 때 |
| --- | --- | --- |
| `COMPOSE_PROFILES` | 빈칸(`watch`, `kuma`, `watch,kuma`) | 감시 컨테이너가 뜨지 않는다 |
| `ALERT_DISCORD_WEBHOOK_URL` | 빈칸 | 보내지 않고 로그에만 적는다. 종료 코드 0 |
| `WATCH_URL` | 빈칸 | 같은 서버의 `http://web/healthz/api`. 도메인이 생기면 `https://<도메인>/healthz/api` |

**`location = /healthz/api`**: `access_log off`, `resolver 127.0.0.11 valid=10s ipv6=off`, `proxy_connect_timeout 3s`, `proxy_read_timeout 10s`, `proxy_pass http://$api_upstream/actuator/health`(업스트림 변수는 `/api/`와 같은 `api:8080`).

**`alert.sh "<문장>"`**
- 주소는 환경변수에서, 없으면 `infra/deploy/.env`의 그 줄에서 읽는다. 파일도 없으면(감시 컨테이너 안) 빈 것으로 본다. `.env`를 실행(`.`, `source`)하지 않는다.
- 비었으면 "알림이 꺼져 있어요"와 문장을 찍고 0. `https://`로 시작하지 않거나 따옴표·역슬래시·공백이 있으면 주소를 찍지 않고 1.
- `curl --silent --show-error --fail --max-time 10 --config -`. 주소는 표준 입력으로 넘긴다(명령 인자에 나오지 않게). 본문은 `{"content":"[Timebar Diary] <문장>"}`.

**`watch.sh`**
- 60초마다 `WATCH_URL`을 최대 15초 기다려 받고, 본문에 `"status":"UP"`이 있어야 정상이다. 상태 코드만 보면 없는 주소의 첫 화면(200)을 정상으로 읽는다.
- 3번 연속 실패하면 멈춤, 다시 정상이면 복구를 한 번씩 알린다. 전송에 성공했을 때만 알린 것으로 적고, 실패하면 다음 차례에 다시 보낸다. 상태는 메모리에만 둔다.

**`backup.sh`**: `cd` 바로 뒤에 `EXIT` trap. 종료 코드가 0이 아니면 `alert.sh`를 부르고, 알림이 실패해도 원래 종료 코드로 끝난다.

| 때 | 문장 |
| --- | --- |
| 멈춤 | 서비스가 3번 연속 응답하지 않아요. 서버 상태를 확인해 주세요. |
| 복구 | 서비스가 다시 응답해요. |
| 백업 실패 | DB 백업이 실패했어요. 서버에서 백업 출력을 확인해 주세요. |

**Compose 프로필**
- `watch`: 프로필 `watch`, `nginx:1.28-alpine`(curl이 들어 있고 이미 쓰는 이미지), `entrypoint: [sh, /deploy/watch.sh]`, `../../scripts/deploy:/deploy:ro`, `init: true`, `read_only: true`, `user: "65534:65534"`, `mem_limit: 64m`, `restart: unless-stopped`, 로그 한도. `depends_on: web: condition: service_healthy`(첫 배포에서 DB와 API가 준비되는 동안을 멈춤으로 세지 않게). 환경변수는 `ALERT_DISCORD_WEBHOOK_URL`과 `WATCH_URL`만 넘긴다.
- `kuma`: 프로필 `kuma`, `louislam/uptime-kuma:2.5.13`(MIT), `127.0.0.1:3001:3001`, 볼륨 `kuma_data:/app/data`, `restart: unless-stopped`, 로그 한도, `healthcheck: disable: true`(이 도구의 상태 때문에 `release.sh`의 `--wait`가 실패하지 않게).

**먼저 쓰는 시험**(임시 폴더에 스크립트를 복사하고 `PATH` 앞에 가짜 `curl`·`docker`·`sleep`을 둔다. Windows에서는 건너뛴다)
- `웹훅이 비면 보내지 않고 0으로 끝난다`, `웹훅 주소는 명령 인자와 출력에 나오지 않는다`, `https가 아닌 웹훅은 보내지 않는다`
- `두 번 실패로는 알리지 않고 세 번째에 한 번만 알린다`, `복구는 한 번 알린다`, `전송이 실패하면 다음 차례에 다시 보낸다`, `200이어도 UP이 아니면 실패로 센다`
- `백업이 실패하면 알리고 종료 코드 1을 지킨다`(덤프 실패, 빈 덤프 각각), `알림이 실패해도 종료 코드는 같다`, `백업이 성공하면 알리지 않는다`
- `새 변수는 비어 있어도 Compose가 멈추지 않는다`(`:?`가 없다), `예시 파일의 새 값은 빈칸이다`
- `nginx-config.test.mjs`: `상태 주소는 정확히 하나만 열고 actuator는 계속 막는다`

**확인**
- `node --test tests/deploy-monitoring.test.mjs tests/nginx-config.test.mjs`
- Task 3의 `nginx -t`와 `compose config` 다시. `config --services`를 `COMPOSE_PROFILES`가 빈칸·`watch`·`kuma`일 때 각각
- 격리한 로컬 Compose에서: API를 멈추면 `/healthz/api`가 200이 아니고, 웹훅이 빈 `watch` 로그에 멈춤과 복구가 한 번씩 찍힌다. 실제 Discord 전송은 `NOT_RUN`(IMP-090)

---

## Task 5: 기록과 운영 문서

**Files**
- `docs/operations/runbook.md`: 새 절 '모니터링과 알림'과 목차, '운영자 점검'의 healthz 설명. 넣을 것:
  1. 켜는 순서: 값 적기 → `sh scripts/deploy/alert.sh "알림 시험이에요."` → 배포 → `logs watch`
  2. 끄기: `COMPOSE_PROFILES`를 비워도 떠 있던 컨테이너는 남으므로 `--profile watch rm -sf watch`
  3. **다른 컴퓨터에서 돌리기(권장)**: 값 두 개만 든 env 파일과 `scripts/deploy`를 옮기고 `docker run -d --name timeflow-watch --init --restart unless-stopped --env-file <파일> -v "$PWD/scripts/deploy:/deploy:ro" nginx:1.28-alpine sh /deploy/watch.sh`. 이때 서버의 `watch`는 끈다
  4. 백업 cron 예시 한 줄과, 백업이 실행되지 않은 날은 알림이 없다는 것
  5. 요청 번호로 접근 로그와 API 로그 잇기, 배포하면 이전 로그가 사라진다는 것
  6. Uptime Kuma(선택): SSH 터널로 `localhost:3001`을 열어 바로 관리자 계정 만들기, HTTP(s) 키워드 감시(`http://web/healthz/api`, `"status":"UP"`, 60초, 재시도 3). 화면에서만 설정된다. 알림은 `watch`와 둘 중 하나만 켠다
- `docs/deployment/gitlab-cicd.md`: 환경변수 표에 새 이름 세 개, `/healthz/api`
- `docs/design/12-decisions-and-open-issues.md`: DEC-220~227. 결정자를 설계의 표대로 나눠 적는다(사용자, 작업 총괄, 설계 제안과 그 확인 결과)
- `docs/design/17-admin-console.md`: 2절 '로그/모니터링' 행, 4절, 5절의 요청·상태 행, 8절. 한 일과 남은 일을 나눈다
- `docs/dev-docs/07-테스트-시나리오-및-결과서.md`: RUN-370~373을 실제 결과로
- `docs/releases/backlog.md`: **IMP-090** 서버가 생긴 뒤 확인할 것(설계의 목록), **IMP-091** 백업이 실행되지 않은 날 알림과 백업 예약, **IMP-092** 중간값·95% 응답 시간과 그래프 도구, 모니터링 전용 계정(DEC-33)

**확인**
- `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py`
- 전체: `./gradlew test --console=plain`, `node --test --test-concurrency=1 tests/*.test.mjs`, `npm run build:web`
- `feat/mentor`가 먼저 병합됐으면 main을 합친 뒤 계약 생성기를 다시 돌리고 `--check`

# 백업 예약·누락 알림과 응답 시간 수치 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 백업 cron을 스크립트 한 번으로 등록하고, 26시간 안에 새 백업이 없으면 Discord로 알리고, 관리자 화면에서 최근 응답 시간의 중간값과 95% 값을 본다.

**Architecture:** 셸 스크립트 하나를 더하고, 이미 있는 `watch` 서비스가 백업 폴더의 파일 이름과 수정 시각을 읽기 전용으로 본다. 응답 시간은 actuator의 `http.server.requests` 타이머에 구간 경계(SLO)를 두고 `RequestMetrics`가 구간별 건수를 더한다. 새 표, 새 의존성, 새 환경변수, 새 API 경로는 없다.

**Tech Stack:** POSIX sh, Docker Compose, Spring Boot 4.2.1(micrometer 1.18.1), Vue 3, `node:test`, JUnit 5.

**Spec:** [설계](../specs/2026-12-29-ops-backup-metrics-design.md)(이하 설계). 결정 DEC-323~325. 다시 설계하지 않는다.

**순서:** Task 1 → 2, Task 3 → 4(둘 다 `deploy-monitoring.test.mjs`를 고친다), Task 5는 마지막. 1·2와 3·4는 서로 기다리지 않지만 워크트리가 하나이므로 차례로 커밋한다.

## Global Constraints

- 브랜치 `feat/ops-backup-metrics`, 이 묶음의 워크트리에서만 일한다. 모든 셸 명령은 `set -e`와 워크트리로 가는 `cd`로 시작한다. 원본 저장소 폴더와 다른 워크트리에는 쓰지도 실행하지도 않는다.
- 배포, 운영 DB, 실제 웹훅 전송은 하지 않는다. 커밋은 Task마다 하나, 푸시와 PR은 총괄이 한다. 병합하지 않는다.
- **설치 스크립트를 시험용 임시 폴더 밖에서 실행하지 않는다.** 개발 컴퓨터에는 진짜 `crontab`이 있다. 가짜 `crontab`은 공용 `FAKES`에 넣어 모든 sandbox에 있게 한다.
- `scripts/deploy/backup.sh`는 고치지 않는다(보관 일수, 실패 알림, 종료 코드 유지). 덤프 파일 권한(600)을 넓히지 않는다. 설치 스크립트는 다른 crontab 줄을 바꾸지 않는다.
- 저장소는 공개다. 문서·커밋·PR에는 목표 동작만 적는다. 실제 주소, 웹훅, 도메인, 계정 이름, 개인 폴더 경로를 적지 않는다.
- 관리자 코드는 사용자 앱 번들에 들어가지 않는다. `features/admin/`과 `views/admin/`만 고치고 `frontend/tests/user-build-no-admin.test.mjs`로 확인한다. `dictionary.mjs`는 두 앱이 함께 쓰는 사전이라 번역 문구만 더한다.
- 새 색·간격·컴포넌트를 만들지 않는다(`DESIGN.md`). `--c-signal`, `--c-danger`를 쓰지 않는다.
- Flyway: 해당 없음. `AdminService.java`와 `AdminController.java`도 고치지 않는다(`monitoring()`이 `RequestMetrics.read`의 결과를 그대로 내준다).
- 다른 묶음과 함께 고치는 파일은 필요한 줄만 고치고 정렬하지 않는다: `dictionary.mjs`, `frontend-api-contract.mjs`, `docs/api/frontend-backend-2026-10-10/*`, `docs/operations/runbook.md`, `docs/design/12`·`17`, `docs/dev-docs/*`, `docs/releases/backlog.md`. 생성 문서가 충돌하면 손으로 합치지 않고 생성기를 다시 돌린다.
- 새 RUN 번호는 병합할 때의 다음 빈 번호를 쓴다(계획 시점의 마지막은 RUN-417).
- 시험을 먼저 실패로 확인하고 구현한다. 실행하지 않은 확인은 `NOT_RUN`으로 적는다.
- 셸 시험은 `sh`, `dash`, `node:22-alpine`(CI와 같은 이미지, BusyBox) 세 곳에서 돌린다. `shellcheck`가 없으면 `NOT_RUN`.
- 준비: `frontend/`에서 `npm ci`. 원본 폴더의 `node_modules`를 잇지 않는다.

Java 경로는 `backend/src/main/java/kr/timebar/diary/`, 시험은 `backend/src/test/java/kr/timebar/diary/` 아래다. `gradlew`는 `backend/`, `node --test`는 `frontend/`에서 돌린다.

## 설계와 코드의 차이(이 계획에서 맞춘 것)

| 설계 | 확인한 사실 | 맞춘 것 |
| --- | --- | --- |
| micrometer 1.17.2로 확인 | 지금 해석되는 판은 1.18.1 | 가짜 시계로 다시 확인했다. 구간 건수는 15분 뒤 남고 20분 뒤 0, 최댓값은 55분 뒤 남고 60분 뒤 0. 설계의 "최근 20분쯤"을 그대로 쓴다 |
| `find … -exec chmod … {} +`가 성공한 뒤에만 폴더를 연다 | BusyBox `find`는 `chmod`가 실패해도 0을 돌려준다. CI가 이 이미지로 시험한다 | 좁힌 결과를 한 번 더 확인하는 줄을 더한다(Task 3의 "폴더 여는 명령"). 심볼릭 링크는 건너뛴다 |
| §9 "깨질 기존 시험" 넷 | `deploy-monitoring.test.mjs`의 `assert.equal(files.length, 4)`도 깨진다 | sandbox에 스크립트가 하나 늘어 5가 된다(Task 4) |
| 값 `median`·`p95` | 화면 문장에 최근 요청 수도 필요하다 | `requestFigures`가 `recent`도 돌려준다 |
| `LC_ALL=C crontab -l` | 한글 주석이 있는 crontab을 `grep`·`awk`도 읽는다 | 스크립트 전체에 `LC_ALL=C`를 준다 |
| §10 BusyBox `find`의 `-mmin` 확인 안 함 | `nginx:1.28-alpine`에서 확인했다. 새 파일은 찾고, 옛 파일·`.partial`·`.env-next.*`는 찾지 않는다 | 남은 확인에서 뺀다 |
| §8 고칠 문서 | 같은 내용을 적은 문서가 더 있다 | Task 5의 목록 |

---

### Task 1: 서버의 최근 응답 시간 수치(DEC-325)

**Files:**
- Modify: `backend/src/main/resources/application.yml`, `operations/RequestMetrics.java`
- Modify(시험): `operations/RequestMetricsTest.java`, `config/ApplicationStartupTest.java`
- Modify(계약): `frontend/scripts/frontend-api-contract.mjs:378`, 다시 만든 `docs/api/frontend-backend-2026-10-10/`

**Interfaces:**
- Produces: `GET /api/admin/monitoring`의 `requests`에 정수 `recentCount`, `medianMs`, `p95Ms`. 기존 다섯 값과 권한(`SYSTEM`)은 그대로다.

- [ ] **Step 1: 실패하는 시험.** `RequestMetricsTest`

  - `figures(...)`의 기대 맵에 `recentCount`·`medianMs`·`p95Ms`를 `0L`로 더한다(값이 `Long`이라 `0`은 같지 않다). 기존 다섯 시험은 구간 없는 타이머라 0이 맞다("구간 없으면 0").
  - 구간이 있는 타이머용 도우미와 시험을 더한다. 구간은 `application.yml`과 같은 11개다.

```java
private static final Duration[] EDGES = Stream.of(10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 3_600_000).map(Duration::ofMillis).toArray(Duration[]::new);

private void timed(String uri, Duration time, int times) {
    var timer = Timer.builder("http.server.requests").tag("uri", uri).tag("status", "200").serviceLevelObjectives(EDGES).register(registry);
    for (int i = 0; i < times; i++) timer.record(time);
}

private void assertRecent(long count, long median, long p95) {
    var figures = RequestMetrics.read(registry);
    assertEquals(List.of(count, median, p95), List.of(figures.get("recentCount"), figures.get("medianMs"), figures.get("p95Ms")));
}
```

  | 시험 | 넣는 값 | `recentCount`·`medianMs`·`p95Ms` |
  | --- | --- | --- |
  | 여러 경로를 더한다 | `/api/a` 20ms 10번, `/api/b` 80ms 9번·400ms 1번 | 20, 25, 100 |
  | 순위가 다음 구간으로 넘어간다 | 위에 400ms 1번 더 | 21, 100, 400(경계 500보다 최댓값이 작다) |
  | 1ms보다 짧아도 0이 아니다 | 0.4ms 1번 | 1, 1, 1 |
  | 마지막 경계가 화면에 나오지 않는다 | 12초 1번 | 1, 12000, 12000 |
  | 경계와 같은 값은 그 구간이다 | 10ms 1번 | 1, 10, 10 |
  | 제외 규칙이 같다 | `/actuator/health`·`/api/chat/events` 900ms 여러 번, `/api/a` 20ms 1번 | 1, 20, 20 |

  `ApplicationStartupTest.realRequestsAreCounted`: `/actuator/health` 타이머가 생긴 것을 확인하는 줄 다음에 `assertEquals(11, registry.find("http.server.requests").tag("uri", "/actuator/health").timer().takeSnapshot().histogramCounts().length)`. 설정 키가 잘못 묶이면 구간이 조용히 0개가 되기 때문이다.

- [ ] **Step 2: 실패 확인.** `./gradlew test --tests '*RequestMetricsTest' --tests '*ApplicationStartupTest' --console=plain` → 새 시험이 실패한다.

- [ ] **Step 3: 구현.** `application.yml`의 `management.metrics` 아래, `distribution.expiry` 다음

```yaml
    # 마지막 1h는 화면에 쓰는 구간이 아니라 최근 창의 전체 건수를 얻는 칸이다
    distribution.slo:
      "[http.server.requests]": 10ms,25ms,50ms,100ms,250ms,500ms,1s,2500ms,5s,10s,1h
```

`RequestMetrics.read`는 제외 규칙을 통과한 타이머에서만 아래를 더한다. 기존 다섯 값의 계산은 바꾸지 않는다.

```java
var buckets = new TreeMap<Double, Double>();
// 반복문 안, maxMs 다음 줄
for (var bucket : timer.takeSnapshot().histogramCounts()) buckets.merge(bucket.bucket(TimeUnit.MILLISECONDS), bucket.count(), Double::sum);
// 반복문 뒤. Map.of에 recentCount·medianMs·p95Ms 세 값을 더한다
long recent = buckets.isEmpty() ? 0 : Math.round(buckets.lastEntry().getValue());

/** 요청의 percent%가 든 구간의 위 끝(ms). 구간 건수는 그 경계 이하의 누적이고, 값은 최댓값을 넘지 않는다. */
private static long upperEdge(SortedMap<Double, Double> buckets, long recent, int percent, double maxMs) {
    if (recent == 0) return 0;
    long rank = (recent * percent + 99) / 100;
    for (var bucket : buckets.entrySet()) if (bucket.getValue() >= rank) return (long) Math.min(bucket.getKey(), Math.ceil(maxMs));
    return 0;
}
```

- [ ] **Step 4: 계약.** `frontend-api-contract.mjs:378`의 `requests`에 `recentCount: integer(0), medianMs: integer(0), p95Ms: integer(0)`을 더하고 저장소 루트에서 실행한다.

  - `node frontend/scripts/frontend-api-contract.mjs` → `node frontend/scripts/frontend-api-contract.mjs --check` → `node frontend/scripts/api-inventory.mjs --check`(경로가 늘지 않아 그대로여야 한다)
  - `git diff --stat docs/api`가 이 응답에 관한 변경뿐인지 본다.

- [ ] **Step 5: 통과 확인.** `./gradlew test --tests '*RequestMetricsTest' --tests '*ApplicationStartupTest' --tests '*AuditLogTest' --tests '*AdminRolesTest' --console=plain`, `node --test tests/frontend-api-contract.test.mjs`
- [ ] **Step 6: 커밋.** `feat(monitoring): 최근 응답 시간의 중간값과 95% 값을 관리자 API에 더함`

---

### Task 2: 관리자 화면의 "최근 응답 시간"(DEC-325)

**Files:**
- Modify: `frontend/src/features/admin/monitoring.mjs`(`requestFigures`), `frontend/src/views/admin/AdminMonitoringView.vue`, `frontend/src/features/i18n/dictionary.mjs`
- Modify(시험): `frontend/tests/admin-monitoring.test.mjs`

**Interfaces:**
- Consumes: Task 1의 `recentCount`·`medianMs`·`p95Ms`.
- Produces: `requestFigures(requests)` → `{ count, serverErrors, unavailable, average, max, recent, median, p95 }`, 모두 글자. `recentCount`가 0 이하이거나 없으면 `recent`·`median`·`p95`가 "—"다. `count`가 0인지와는 상관없다.

- [ ] **Step 1: 실패하는 시험.** `admin-monitoring.test.mjs`

  - 기존 `requestFigures` 비교의 기대값에 `recent`·`median`·`p95`를 더한다. 새 필드를 안 준 입력(이전 서버)은 셋 다 "—"다.
  - `{ count: 1500, serverErrors: 0, unavailable: 0, averageMs: 35, maxMs: 2600, recentCount: 1280, medianMs: 50, p95Ms: 2500 }` → `recent: '1,280'`, `median: '50'`, `p95: '2,500'`
  - `count: 5, recentCount: 0, medianMs: 0, p95Ms: 0` → 셋 다 "—", `count`는 '5', `average`는 숫자 그대로
  - 화면 소스에 `최근 응답 시간`, `requests.median`, `requests.p95`가 있다. 기존 `--c-signal|--c-danger` 금지 확인은 그대로 통과해야 한다.

- [ ] **Step 2: 실패 확인.** `node --test tests/admin-monitoring.test.mjs tests/i18n-dictionary.test.mjs`

- [ ] **Step 3: 구현.** `requestFigures`에 한 줄과 반환값 셋

```js
const recent = requests?.recentCount > 0 ? requests : {}
// 반환값에 더한다
recent: text(recent.recentCount), median: text(recent.medianMs), p95: text(recent.p95Ms)
```

`AdminMonitoringView.vue`: `요청` 카드 묶음 다음, "확인했어요" 문장 앞. 기존 `.metrics.monitor-metrics`와 `.monitor-note`를 그대로 쓰고 스타일은 고치지 않는다(위 묶음과 칸 폭을 맞춰 넓은 화면에서는 셋째 칸이 빈다). 화면 순서는 `서버` → `요청` → `최근 응답 시간`이다.

```html
<h3>{{ tr('최근 응답 시간') }}</h3>
<p class="input-field-help monitor-note">{{ requests.recent === '—' ? tr('최근 20분쯤 요청이 없어요.') : tr('최근 20분쯤의 요청 {n}건으로 셌어요. 값은 구간의 위 끝이에요.', { n: requests.recent }) }}</p>
<div class="metrics monitor-metrics">
  <article><span>{{ tr('중간값 응답 시간') }}</span><b class="figure">{{ requests.median }}<small v-if="requests.median !== '—'">{{ tr('ms 이하') }}</small></b><small>{{ tr('요청의 절반이 이 시간 안에 끝났어요') }}</small></article>
  <article><span>{{ tr('95% 응답 시간') }}</span><b class="figure">{{ requests.p95 }}<small v-if="requests.p95 !== '—'">{{ tr('ms 이하') }}</small></b><small>{{ tr('요청 100건 중 95건이 이 시간 안에 끝났어요') }}</small></article>
</div>
```

`dictionary.mjs`: `"최근 1시간쯤의 최댓값 {n} ms"` 줄 다음에 설계 5절 표의 문구 여덟 개를 그대로 넣는다.

- [ ] **Step 4: 통과 확인.** `node --test tests/admin-monitoring.test.mjs tests/i18n-dictionary.test.mjs tests/user-build-no-admin.test.mjs`, `npm run build:web`, `npm run build:admin`

- [ ] **Step 5: 화면 확인.** `npm run dev:admin`과 가짜 API 응답(또는 격리 서버의 관리자 계정)으로 `/admin/logs`를 연다. 실행하지 못한 칸은 `NOT_RUN`.

  - 폭 1440·1024·768·600·599·390·320px: 가로 스크롤이 없고, 600px 미만에서 카드가 한 줄에 하나씩 쌓인다. 200% 확대도 본다.
  - 상태: 값 있음, 최근 요청 없음, 새 필드 없는 이전 서버, 불러오는 중, 오류, 권한 없음
  - 라이트·다크·고대비·파스텔, 한국어·영어(영어 "ms or less"가 카드를 넘지 않는지)
  - 키보드: 새 조작 요소가 없어 Tab 순서가 전과 같다.

- [ ] **Step 6: 커밋.** `feat(admin): 모니터링 화면에 최근 응답 시간의 중간값과 95% 값을 보임`

---

### Task 3: 백업 누락 알림(DEC-324)

**Files:**
- Modify: `scripts/deploy/watch.sh`, `scripts/deploy/release.sh`, `infra/deploy/compose.yml`(`watch.volumes` 한 줄), `infra/deploy/.env.example`(주석 한 줄)
- Modify(시험): `frontend/tests/deploy-monitoring.test.mjs`

**Interfaces:**
- Produces: 아래 "폴더 여는 명령". Task 4의 스크립트와 Task 5의 런북이 같은 명령을 쓴다.
- 알림 문장(고정, 한국어만): `최근 26시간 안에 만든 DB 백업이 없어요. 백업 예약과 출력을 확인해 주세요.`, `새 DB 백업이 확인됐어요.`

**폴더 여는 명령.** 감시는 파일 이름과 수정 시각만 본다. 안의 항목을 소유자만 쓰는 권한으로 좁힌 뒤에만 폴더를 열고, 좁히지 못했으면 열지 않는다.

```sh
mkdir -p infra/deploy/backups \
    && find infra/deploy/backups -mindepth 1 ! -type l -exec chmod go-rwx {} + \
    && [ -z "$(find infra/deploy/backups -mindepth 1 ! -type l \( -perm -040 -o -perm -004 \))" ] \
    && chmod go+rx infra/deploy/backups
```

- [ ] **Step 1: 시험 도구를 넓힌다**(기존 시험의 기대값은 그대로).

  - `FAKES.sleep`: `slept`를 적은 다음 줄에 `[ "$(wc -l < "$FAKE/slept" | tr -d ' ')" != "\${FRESH_AFTER:-}" ] || : > "$BACKUP_DIR/timeflow-20260103T000000Z.sql"`. n번째 대기 때 새 덤프가 생긴 것을 흉내 낸다.
  - `FAKES.docker`의 `up` 가지: `modes-at-up`은 그대로 두고 `ls -ld infra/deploy/backups infra/deploy/backups/* infra/deploy/backups/.[!.]* > "$FAKE/backups-at-up" 2>/dev/null`을 더한다.
  - `watch(t, checks, env, backups)`: 넷째 인자 함수를 주면 `box.root` 아래 `backups` 폴더를 만들어 함수에 넘기고 `BACKUP_DIR`로 준다.
  - `release(t, fakes, prepare)`: 셋째 인자 함수에 `box.root`를 넘겨 배포 전에 폴더와 파일을 만든다.

- [ ] **Step 2: 실패하는 시험.** `MISSING`과 `FRESH`는 위 두 문장이다.

  | 시험 | 준비 | 기대 |
  | --- | --- | --- |
  | 오래되면 한 번, 새 덤프면 한 번 | 27시간 전 덤프, 방금 만든 `….sql.partial`과 `.env-next.abc`, 확인 4번 정상, `FRESH_AFTER=2` | `[[1, MISSING], [3, FRESH]]` |
  | 26시간 안이면 조용하다 | 25시간 전 덤프 | `[]` |
  | 폴더가 비어 있으면 알린다 | 빈 폴더, 확인 3번 | `[[1, MISSING]]` |
  | 폴더가 없으면 확인하지 않는다 | `BACKUP_DIR`이 없는 경로 | `[]` |
  | 전송이 실패하면 다음 차례에 다시 | 빈 폴더, `FAIL_SENDS=1` | `[[1, MISSING], [2, MISSING]]` |
  | 멈춤 알림과 따로 센다 | 빈 폴더, 3번 실패 | `[[1, MISSING], [3, STOPPED]]` |
  | `up` 전에 좁히고 연다 | 폴더 700, 0644인 덤프와 `.env-next.abc` | `backups-at-up`의 폴더는 `drwxr-xr-x`, 파일은 모두 `-rw-------` |
  | 폴더가 없던 서버 | 폴더 없음 | `up` 전에 폴더가 생겨 있다 |
  | 좁히지 못하면 열지 않는다 | 위와 같고 가짜 `chmod`가 `go-rwx`만 실패(`case "$1" in go-rwx) exit 1 ;; esac` 다음 `exec /bin/chmod "$@"`) | 폴더는 `drwx------`, 배포는 0으로 끝나고 stderr에 `infra/deploy/backups` 안내 |
  | compose | `watch` 구역 | `      - ./backups:/backups:ro`가 있고 환경변수 비교는 전과 같다 |

- [ ] **Step 3: 실패 확인.** `node --test tests/deploy-monitoring.test.mjs`

- [ ] **Step 4: 구현.**

  - `watch.sh`: 설계 DEC-324의 코드를 그대로 넣는다. `backups`와 `stale` 두 줄은 `while` 앞, 확인 묶음은 `sleep 60` 바로 앞이다. 파일 첫 설명에 "26시간 안에 새 백업이 없으면 알린다"를 더한다. `BACKUP_DIR`은 시험용 자리라고 한 줄로 적는다.
  - `release.sh`: `chmod -R go+rX scripts/deploy` 줄 다음, `old_api=` 앞. "폴더 여는 명령"을 `{ …; } || echo 'Could not open infra/deploy/backups to the watch service; the missing-backup alert may fire by mistake.' >&2`로 감싼다. 두 `compose up`보다 앞이어야 한다(폴더 없이 `up`하면 Docker가 다른 소유자로 만든다).
  - `compose.yml`: `watch.volumes`에 `- ./backups:/backups:ro`
  - `.env.example`: 웹훅 주석을 "outage, backup-failure and missing-backup alerts"로 바꾼다. 새 변수는 없다.

- [ ] **Step 5: 통과 확인.** 세 셸에서 돌린다.

```sh
node --test tests/deploy-monitoring.test.mjs                 # 기본 sh
# 임시 폴더에 dash를 sh라는 이름으로 이어 PATH 맨 앞에 두고 같은 명령
docker run --rm --network none -v "$(git rev-parse --show-toplevel):/w:ro" -w /w/frontend node:22-alpine node --test tests/deploy-monitoring.test.mjs
docker compose --env-file <임시 .env> -f infra/deploy/compose.yml --profile watch config   # 마운트 경로가 infra/deploy/backups인지
```

- [ ] **Step 6: 컨테이너에서 수용 기준 2·3.** macOS 폴더 마운트는 소유자를 바꿔 보여 줄 수 있으므로 이름 있는 볼륨에서 확인한다. 웹훅은 비워 둔다(`alert.sh`가 문장을 로그에 남긴다).

```sh
docker volume create obm-check
docker run --rm --network none -v obm-check:/b nginx:1.28-alpine sh -c 'umask 077; echo x > /b/timeflow-20260101T000000Z.sql; touch -d "2026-01-01 00:00" /b/*.sql; chown -R 1000:1000 /b; chmod 755 /b'
docker run --rm --network none --read-only --user 65534:65534 -v obm-check:/backups:ro nginx:1.28-alpine sh -c 'ls -l /backups && ! cat /backups/*.sql'   # 목록은 보이고 cat은 Permission denied, 종료 코드 0
docker run -d --name obm-watch --init --network none --read-only --user 65534:65534 -v "$PWD/scripts/deploy:/deploy:ro" -v obm-check:/backups:ro nginx:1.28-alpine sh /deploy/watch.sh
# 누락 문장이 한 번 → 새 덤프를 uid 1000·600으로 넣음 → 2분 안에 복구 문장이 한 번
docker logs obm-watch
docker rm -f obm-watch && docker volume rm obm-check
```

- [ ] **Step 7: 커밋.** `feat(deploy): 26시간 안에 새 DB 백업이 없으면 알림`

---

### Task 4: 백업 예약 설치 스크립트(DEC-323)

**Files:**
- Create: `scripts/deploy/install-backup-cron.sh`
- Modify(시험): `frontend/tests/deploy-monitoring.test.mjs`

**Interfaces:**
- Consumes: Task 3의 "폴더 여는 명령".
- Produces: `sh scripts/deploy/install-backup-cron.sh`(인자 없음, 배포 계정, `sudo` 없이). 0은 등록했거나 이미 등록됨, 1은 아무것도 바꾸지 않음.

**판정 순서.** 주석이 아닌 **모든 줄**에 앞 규칙을 적용한 뒤 다음 규칙으로 간다. 한 줄씩 규칙 전체를 돌리지 않는다.

1. 항목 하나가 이 저장소의 `backup.sh` 절대 경로와 전체가 같은 줄이 있음 → "이미 등록돼 있어요", 쓰지 않고 0
2. 태그(`# timeflow-backup`)로 끝나지 않는데 `scripts/deploy/backup.sh`가 든 줄이 있음 → 그 줄을 보이고 1
3. 태그 줄의 `backup.sh`가 실제로 있거나 경로를 읽을 수 없음 → 그 줄을 보이고 1
4. 남은 태그 줄(파일이 없는 옛 저장소)은 한 줄로 합쳐 교체한다. 첫 줄의 시각을 쓴다. 태그 줄이 없으면 끝에 04:00 줄을 더한다.

- [ ] **Step 1: 시험 도구.** `FAKES.crontab`: `-l`이면 `CRON_ERROR`가 있을 때 그 문장을 stderr에 쓰고 1, `$FAKE/crontab`이 없으면 `no crontab for fake`를 쓰고 1, 있으면 출력한다. 그 밖에는 인자 파일을 `$FAKE/crontab`에 복사하고 `$FAKE/cron-writes`에 한 줄을 더한다. sandbox의 복사 목록에 `install-backup-cron.sh`를 더하고, `files.length` 기대값을 5로 바꾼다. 시험에서 비교하는 저장소 경로는 `realpathSync(root)`로 만든다(스크립트가 `pwd -P`를 쓴다). `PATH=`에 적히는 docker 폴더는 풀지 않은 `join(root, 'bin')` 그대로다. macOS의 임시 폴더는 심볼릭 링크라 둘이 다르다.

- [ ] **Step 2: 실패하는 시험.** "쓰기"는 `cron-writes`의 줄 수다. 등록되는 줄은 설계 DEC-323의 한 줄이며 `$HOME`은 글자 그대로 남는다.

  | 시험 | 준비 | 기대 |
  | --- | --- | --- |
  | crontab이 없음 | 파일 없음 | 0, 쓰기 1, 한 줄. 폴더는 755 |
  | 두 번 실행 | 위 결과에서 다시 | 0, 쓰기 0, 내용이 글자까지 같음 |
  | 다른 줄 보존 | 탭·이중 공백·`\%`·한글 주석, **마지막 줄에 줄바꿈 없음** | 다른 줄은 글자까지 같고 백업 줄은 새 줄에 하나 |
  | 시각을 바꾼 줄 | `30 2 * * 1 sh "<경로>"` | 0, 쓰기 0 |
  | 손으로 적은 상대 경로 | `cd /opt/x && sh scripts/deploy/backup.sh` | 1, 쓰기 0, 그 줄을 출력 |
  | 경로 앞부분만 같음 | `sh '<경로>.old'` | "이미 등록"이 아님. 1, 쓰기 0 |
  | 옛 태그 줄 둘(`15 3 * * 0`, `@daily`)과 다른 줄 | 두 경로 모두 없음 | 0, 태그 줄 하나, 시각 `15 3 * * 0`, 지운 두 줄 출력, 다른 줄 그대로 |
  | 옛 태그 줄 `@daily` 하나 | 경로 없음 | `@daily`를 유지 |
  | 다른 저장소의 태그 줄 | 그 `backup.sh`가 있음 | 1, 쓰기 0 |
  | 경로를 못 읽는 태그 줄 | `0 4 * * * true # timeflow-backup` | 1, 쓰기 0 |
  | 주석 처리한 백업 줄 | `#0 4 …` | 주석은 그대로, 새 줄을 더함 |
  | `crontab -l` 오류 | `CRON_ERROR='not allowed'` | 1, 쓰기 0, 오류 문장을 보임 |
  | 알림 경고 | 이미 등록 + `COMPOSE_PROFILES=watchdog`, 또는 웹훅 빈칸 | 0, "백업이 빠져도 알림이 오지 않아요" |
  | 경고 없음 | `COMPOSE_PROFILES="kuma,watch"`(따옴표·CR 포함)와 웹훅 | 경고가 없음 |
  | 경로의 `%`, `'` | 그런 이름의 폴더에 복사 | 1, 쓰기 0 |
  | 공백·한글 경로 | `한글 저장소` 폴더에 복사 | 두 번 실행해도 한 줄 |
  | `.env` 없음 | 파일 없음 | 1, 쓰기 0 |
  | 폴더를 좁히지 못함 | Task 3의 가짜 `chmod`와 0644 파일 | 1, 쓰기 0, 폴더를 열지 않음 |

- [ ] **Step 3: 실패 확인.** `node --test tests/deploy-monitoring.test.mjs`

- [ ] **Step 4: 구현.** 아래는 가짜 `crontab`으로 macOS `sh`, `dash`, BusyBox에서 판정 규칙을 돌려 본 참고 코드다.

```sh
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
    && find infra/deploy/backups -mindepth 1 ! -type l -exec chmod go-rwx {} + \
    && [ -z "$(find infra/deploy/backups -mindepth 1 ! -type l \( -perm -040 -o -perm -004 \))" ] \
    && chmod go+rx infra/deploy/backups; } || stop 'infra/deploy/backups의 권한을 맞추지 못해 등록하지 않았어요.'

setting() { sed -n "s/^$1=//p" infra/deploy/.env | tail -n 1 | tr -d " \r\"'"; }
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

if SCRIPT="$script" awk '
    BEGIN { path = ENVIRON["SCRIPT"] }
    index($0, "\047" path "\047") || index($0, "\"" path "\"") { found = 1 }
    { for (i = 1; i <= NF; i++) if ($i == path) found = 1 }
    END { exit !found }' "$work/active"; then
    echo '이미 등록돼 있어요.'
    finish
fi
if grep -F 'scripts/deploy/backup.sh' "$work/active" | grep -v '# timeflow-backup$' > "$work/manual"; then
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
```

  cron 줄은 따옴표 없이 펼치지 않는다(`*`가 파일 이름으로 바뀐다). 경로는 `awk -v`가 아니라 `ENVIRON`으로 넘긴다(역슬래시가 바뀌지 않는다). 해제 옵션은 만들지 않는다.

- [ ] **Step 5: 통과 확인.** Task 3 Step 5의 세 셸에서 `deploy-monitoring.test.mjs`를 다시 돌린다. 시험 뒤 `crontab -l`이 시험 전과 같은지 본다(읽기만).
- [ ] **Step 6: 커밋.** `feat(deploy): DB 백업 예약을 등록하는 스크립트를 더함`

---

### Task 5: 문서와 전체 확인

**Files:**
- Modify: `docs/operations/runbook.md`(설계 8절의 일곱 곳)

  | 자리 | 내용 |
  | --- | --- |
  | 장애 대응 표 | 누락 알림 행(`crontab -l`의 백업 줄, `$HOME/timeflow-backup.log`, 백업 폴더 권한)과, 백업 폴더를 지우거나 옮겼을 때의 행(폴더 여는 명령 → `watch` 재시작) |
  | 모니터링과 알림 | 알림이 세 가지. 누락 알림은 서버의 `watch`가 켜져 있어야 온다. 한 번 알리고, 새 백업이 생기면 한 번 더 알린다 |
  | 바꾸기와 끄기 | `release.sh` 없이 이번 변경을 받았으면 폴더 여는 명령 뒤 `up -d --no-deps watch`. `restart`로는 새 마운트가 붙지 않는다 |
  | 다른 컴퓨터에서 감시하기 4번 | 서버의 `watch`를 끄지 않는다. 멈춤 알림이 두 번 올 수 있다 |
  | 상태 확인 주소 | `/admin/logs`에 최근 응답 시간의 중간값과 95% 값 |
  | 백업 예약 | 설치 스크립트를 먼저 안내하고 직접 적는 방법은 뒤에 둔다. 26시간 알림. 서버 전체가 꺼지면 이 알림도 오지 않는다. 폴더에 손으로 둔 파일은 600 |
  | Uptime Kuma | 이력 화면으로 쓴다. Kuma에 알림을 설정하지 않으면 겹치지 않는다. 서버의 `watch`는 켜 둔다 |

- Modify(같은 내용을 적은 곳): `docs/deployment/gitlab-cicd.md:29`·`:117`, `docs/development/environments.md:166`, `docs/operations/incident-response.md:35`, `docs/policy/admin-standards-draft.md:58`, `docs/design/17-admin-console.md:35`·`:135`·`:138`·`:169`·`:204`, `docs/dev-docs/03-기능개발-목록서.md:126`·`:210`, `docs/dev-docs/10-개발-우선순위-통합표.md:415`, `docs/dev-docs/14-관리자-매뉴얼.md:163`, `docs/dev-docs/15-외부-기능-목록서.md:37`. 줄 번호는 계획 시점 값이라 내용으로 찾는다.
- Modify(기록): `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(TS-53의 응답 필드와 새 RUN), `docs/design/12-decisions-and-open-issues.md`(DEC-323~325의 상태), `docs/releases/backlog.md`(IMP-091 완료. IMP-092는 중간값·95%만 완료이고 그래프 도구와 전용 계정은 남음. IMP-090에 실제 서버 cron 확인을 더함), 설계 문서의 상태 줄
- Create: `python3 scripts/start_task.py --task 백업-예약과-응답-시간`이 만드는 작업 기록

- [ ] **Step 1: 문서.** 확인한 사실만 적는다. "설계와 코드의 차이" 표의 내용은 작업 기록의 context-notes에도 남긴다.
- [ ] **Step 2: 전체 확인.**

  - `backend/`: `./gradlew cleanTest test --console=plain`
  - `frontend/`: `npm run build:web`, `npm run build:admin`, `node --test --test-concurrency=1 tests/*.test.mjs`
  - 루트: `node frontend/scripts/api-inventory.mjs --check`, `node frontend/scripts/frontend-api-contract.mjs --check`, `python3 -B scripts/verify_agent_kit.py`, `python3 scripts/docs/verify_documentation.py`, `git diff --check`
  - `git diff origin/main...HEAD --stat -- scripts/deploy/backup.sh backend/src/main/java/kr/timebar/diary/operations/AdminService.java`가 비어 있다.

- [ ] **Step 3: 수용 기준(설계 9절) 여섯 개**를 하나씩 결과와 증거로 적는다. 1은 Task 4, 2·3은 Task 3 Step 6, 4는 기존 백업 시험과 빈 diff, 5는 Task 2 Step 5, 6은 `user-build-no-admin.test.mjs`.
- [ ] **Step 4: 보안 점검.** `security/SECURITY_POLICY.md`와 `.github/PULL_REQUEST_TEMPLATE.md`의 해당 항목: 새 입력 없음, 관리자 권한 그대로, 알림은 고정 문장, 로그·출력에 `.env` 값이 나오지 않음, 파일 권한.
- [ ] **Step 5: 커밋.** `docs: 백업 예약·누락 알림과 응답 시간 수치의 문서와 시험 기록을 갱신`

## 실행하지 않는 것(`NOT_RUN`으로 적는다)

- 실제 Discord 수신, 실제 Linux 서버의 cron에서 `docker` 실행(rootless Docker 포함), 실제 서버의 배포와 되돌리기 → IMP-090
- 실제 사용량에서 구간 경계가 맞는지와 메모리 사용
- `shellcheck`(설치돼 있지 않으면)

## 이번에 하지 않는 것

그래프 도구, 모니터링 전용 계정, 수치의 DB 저장, 예약 해제 옵션, 예약 시각 인자, 알림 기준(26시간)을 바꾸는 설정, `backup.sh` 변경.

# 백업 예약·누락 알림과 응답 시간 수치 설계

- 작성일: 2026-12-29
- 상태: 구현함(2026-12-29, 브랜치 `feat/ops-backup-metrics`, 07 RUN-418~RUN-420). 작업자 판단은 사용자 검토 전, 실제 서버 확인은 IMP-090. 구현하며 맞춘 것은 [계획](../plans/2026-12-29-ops-backup-metrics.md)의 "설계와 코드의 차이"에 있다
- 기준 커밋: `8ee9cd46`
- 대상: IMP-091(백업 예약), IMP-092 가운데 중간값·95% 응답 시간
- 번호: DEC-323~DEC-325. Flyway는 쓰지 않는다.
- 앞 설계와의 의존: [모니터링 1차](2026-12-26-monitoring-design.md)(DEC-220~227) 위에 얹는다. [관리자 보안](2026-12-29-admin-security-design.md)의 DEC-309가 같은 `/admin/logs` 화면에 "접속 이상" 구역을 더한다. 화면 순서는 `서버` → `요청` → `최근 응답 시간` → `접속 이상`이고, 나중에 병합하는 쪽이 맞춘다.

## 1. 의도·목표·제외 범위

- 백업 예약을 손으로 적지 않고 명령 한 번으로 등록한다.
- 예약이 빠지거나 실행되지 않아 새 백업이 없으면 Discord로 알게 한다.
- 평균·최댓값만으로는 안 보이는 "보통 얼마나 걸리는지"를 관리자 화면에서 본다.

**제외**: 그래프 도구, 모니터링 전용 계정, 새 의존성, 경로별 수치, 값의 저장·이력, 백업 보관 방식 변경, 예약 시각 설정 옵션.

**하지 말 것**: `backup.sh`를 고치지 않는다(보관 일수·실패 알림·종료 코드 유지). 설치 스크립트는 다른 crontab 줄을 바꾸지 않는다. 덤프 파일 권한(600)을 넓히지 않는다.

## 2. 지금 상태

- `scripts/deploy/backup.sh:3`은 `umask 077`이다. `:14-16`이 `infra/deploy/backups/timeflow-<UTC>.sql`을 만든다. 실패 알림은 `:6`, 보관 일수 삭제는 `:23-28`이다.
- **감시는 지금 백업 폴더를 볼 수 없다.** `infra/deploy/compose.yml:95`의 `watch` 마운트는 `../../scripts/deploy:/deploy:ro` 하나다. 컨테이너는 읽기 전용이고 사용자는 65534다(`compose.yml:98`). 마운트만 더해도 부족하다. `umask 077`로 만든 폴더는 배포 계정만 열 수 있다.
- 백업 예약은 운영자가 `crontab -e`에 직접 적는다(`docs/operations/runbook.md:158-166`).
- `scripts/deploy/watch.sh`는 60초마다 `/healthz/api`만 확인한다.
- 요청 수치는 `RequestMetrics.java:13-28`이 `http.server.requests` 타이머를 더한다. 상태 확인과 채팅 실시간 연결은 뺀다. `AdminService.java:237-238`이 `SYSTEM` 권한으로 내준다.
- `application.yml:78-79`의 분포 만료는 20분이다.
- 화면은 `frontend/src/views/admin/AdminMonitoringView.vue`, 값 변환은 `frontend/src/features/admin/monitoring.mjs:22-26`이다.

## 3. 검토한 방식

### 누락 확인

| 방식 | 내용 | 판단 |
| --- | --- | --- |
| **가. 백업 폴더를 감시에 읽기 전용 마운트(고름)** | 덤프 파일의 수정 시각을 본다 | "최근 백업 파일"이라는 결정 그대로다. `backup.sh`를 안 고친다. 폴더의 파일 이름이 감시 컨테이너와 서버의 다른 계정에 보인다 |
| 나. 별도 폴더에 성공 표시 파일 | `backup.sh`가 성공할 때 표시를 남긴다 | 백업 폴더를 열지 않아도 된다. 파일이 아니라 대리 표시를 보고, 덤프가 지워져도 모른다. 폴더 노출이 문제가 되면 이 방식으로 바꾼다 |
| 다. cron으로 호스트에서 확인 | 예약 작업이 검사한다 | cron이 멈추면 함께 멈춘다. 결정과도 다르다 |

### 응답 시간

| 방식 | 판단 |
| --- | --- |
| **가. 타이머에 구간 경계(SLO)를 두고 모든 경로의 구간별 건수를 더함(고름)** | 설정 한 곳과 합산 코드면 된다. DEC-223(actuator가 재는 값, 메모리만)을 지킨다. 값은 구간의 위 끝이다 |
| 나. 타이머별 백분위 | 경로마다의 중간값은 전체 중간값으로 합칠 수 없다 |
| 다. 최근 N건을 직접 저장해 정확히 계산 | 정확하지만 기록 코드와 제외 규칙이 한 벌 더 생긴다 |

## 4. 결정

### 사용자 결정(2026-12-29)

- cron을 등록해 주는 설치 스크립트를 둔다.
- 이미 도는 감시(`watch.sh`)가 최근 백업 파일이 오래되면 기존 Discord 웹훅으로 알린다.
- 중간값·95% 응답 시간 수치만 관리자 화면에 더한다. 그래프 도구·전용 계정·새 의존성은 없다.

### 작업자 판단(사용자 검토 전)

#### DEC-323 설치 스크립트 `scripts/deploy/install-backup-cron.sh`

배포 계정으로 실행한다(`sudo` 없이). 인자는 없다. 순서는 다음과 같다.

1. `crontab`·`docker` 명령과 `infra/deploy/.env`가 있는지 확인한다. 저장소 절대 경로와 `docker` 폴더 경로에 `'`나 `%`가 있으면 멈춘다(cron은 `%`를 줄바꿈으로 읽는다).
2. `infra/deploy/backups`를 만들고, `find infra/deploy/backups -mindepth 1 -exec chmod go-rwx {} +`가 **성공한 뒤에만** `chmod go+rx infra/deploy/backups`로 폴더를 연다. 안의 파일 권한은 넓히지 않고 좁히기만 한다(`chmod -R` 금지).
3. `LC_ALL=C crontab -l`을 임시 파일에 받는다. 실패했는데 오류에 `no crontab for`가 없으면 **아무것도 쓰지 않고** 멈춘다.
4. 주석이 아닌 줄을 이 순서로 본다. 주석 줄은 그대로 둔다.
   - 따옴표를 벗긴 항목 하나가 `<절대 경로>/scripts/deploy/backup.sh`와 **전체가 같은** 줄이 있으면 "이미 등록돼 있어요"를 출력하고 쓰지 않은 채 0으로 끝낸다(6의 경고는 출력). 부분 문자열로 판정하지 않는다. 운영자가 바꾼 시각이 그대로 남는다.
   - 끝이 `# timeflow-backup`이 아닌 줄에 `scripts/deploy/backup.sh`가 있으면 그 줄을 보여 주고 1로 끝낸다. 손으로 적은 줄일 수 있어 중복 등록도 삭제도 하지 않는다.
   - 태그 줄이 가리키는 `backup.sh` 파일이 있으면(다른 곳의 저장소) 그 줄을 보여 주고 아무것도 쓰지 않은 채 1로 끝낸다. 경로를 읽어 낼 수 없는 태그 줄도 같다.
5. 태그 줄의 `backup.sh` 파일이 없는 줄(저장소를 옮긴 경우)만 교체한다. 시각 다섯 칸(`@daily` 같은 표기는 그 한 칸)은 옮겨 쓰고 지운 줄을 출력한다. 여러 줄이면 한 줄로 합치고 첫 줄의 시각을 쓴다. 교체할 줄이 없으면 아래 한 줄을 끝에 붙인다. 다른 줄은 그대로 두고 `crontab <파일>`로 넣는다.

```
0 4 * * * PATH='<docker 폴더>':/usr/bin:/bin sh '<저장소>/scripts/deploy/backup.sh' >> "$HOME/timeflow-backup.log" 2>&1 # timeflow-backup
```

6. 등록한 줄을 출력한다. `.env`의 `COMPOSE_PROFILES`에 `watch`가 없거나 `ALERT_DISCORD_WEBHOOK_URL`이 비었으면 "백업이 빠져도 알림이 오지 않아요"를 경고로 출력한다. "이미 등록" 경로에서도 출력한다.

- 새로 등록하는 시각은 런북 예시와 같은 서버 시간 04:00이다. 바꾸려면 `crontab -e`로 그 줄의 시각을 고친다.
- `PATH`를 적는 이유는 cron의 `PATH`가 좁아 `docker`를 못 찾을 수 있어서다.
- 해제 옵션은 만들지 않는다. `crontab -e`에서 그 줄을 지운다.

#### DEC-324 오래된 백업 알림(DEC-225의 알림 조건에 하나를 더한다)

`compose.yml`의 `watch.volumes`에 `./backups:/backups:ro`를 더한다. 환경변수는 더하지 않는다.

`release.sh`는 `:37`의 `chmod` 옆에서 아래를 실행한다. 두 `compose up`(`:41`, `:55`)보다 앞이어야 한다. 폴더가 없는 채 `up`하면 Docker가 root 소유로 만들어 배포 계정이 백업을 못 쓴다.

```sh
{ mkdir -p infra/deploy/backups \
    && find infra/deploy/backups -mindepth 1 -exec chmod go-rwx {} + \
    && chmod go+rx infra/deploy/backups; } || echo 'Could not open infra/deploy/backups to the watch service; the missing-backup alert may fire by mistake.' >&2
```

요구 동작: 감시는 파일 이름과 수정 시각만 본다. 폴더 안의 항목은 소유자만 쓰는 권한으로 좁힌 뒤에만 폴더를 연다. 좁히기가 실패하면 폴더를 열지 않는다. 안의 파일 권한은 넓히지 않는다.

`watch.sh`에 더한다. 첫 두 줄은 `while` 앞에 둔다(`set -u`라 `stale`을 먼저 정하지 않으면 감시가 죽는다). `BACKUP_DIR`은 시험용 자리이고 compose에는 넣지 않는다.

```sh
backups="${BACKUP_DIR:-/backups}"
stale=0
# 아래는 while 안
if [ -d "$backups" ]; then
    if [ -n "$(find "$backups" -maxdepth 1 -type f -name 'timeflow-*T*Z.sql' -mmin -1560 2>/dev/null)" ]; then
        if [ "$stale" = 1 ] && sh "$alert" '새 DB 백업이 확인됐어요.'; then stale=0; fi
    elif [ "$stale" = 0 ] && sh "$alert" '최근 26시간 안에 만든 DB 백업이 없어요. 백업 예약과 출력을 확인해 주세요.'; then
        stale=1
    fi
fi
```

- 폴더는 있는데 읽지 못해도 같은 알림이 온다.
- 기준은 26시간이다. 하루 한 번 예약에 2시간 여유를 둔다. 하루 한 번보다 드문 예약은 주기마다 누락 알림(과 복구 알림)이 온다.
- 알림은 한 번, 새 백업이 생기면 복구 알림 한 번이다. 전송에 실패하면 다음 차례에 다시 보낸다(멈춤 알림과 같은 규칙).
- `/backups`가 없으면 확인하지 않는다. 다른 컴퓨터의 감시는 잘못 알리지 않는다.
- 새 서버는 첫 백업 전까지 "백업이 없어요"가 한 번 온다. 사실이므로 유예를 두지 않는다.
- 백업이 한 번 실패하면 실패 알림이 바로 오고, 26시간이 지나면 누락 알림도 온다.
- 배포할 때 도는 백업도 새 파일이라, 배포 직후에는 cron 누락을 그만큼 늦게 안다.
- 감시를 다시 시작하면 상태를 잊어 오래된 상태면 한 번 더 알린다.
- **서버의 `watch`는 항상 켜 둔다.** 런북은 다른 컴퓨터에서 감시할 때 서버의 감시를 끄라고 하고, Kuma를 쓰면 하나만 켜라고 한다. 그대로 따르면 누락 알림이 사라진다. 대신 멈춤 알림이 두 번 올 수 있다. Kuma는 이력 화면으로만 쓰고 알림을 설정하지 않으면 겹치지 않는다.

#### DEC-325 중간값·95% 응답 시간

`application.yml`의 `management.metrics`에 더한다.

```yaml
    distribution.slo:
      "[http.server.requests]": 10ms,25ms,50ms,100ms,250ms,500ms,1s,2500ms,5s,10s,1h
```

마지막 `1h`는 화면에 쓰는 구간이 아니라 최근 창의 전체 건수를 얻는 칸이다. `timer.count()`는 서버 시작 뒤의 누적이라 쓸 수 없다.

`RequestMetrics.read`는 지금의 제외 규칙을 통과한 타이머의 `takeSnapshot().histogramCounts()`를 경계별로 더한다. 경계별 건수는 그 경계 이하의 누적이다.

- `recentCount` = 마지막 경계의 합.
- 순위 = `(recentCount * q + 99) / 100`(q는 50 또는 95, 정수 나눗셈). 누적 건수가 순위에 닿는 첫 경계를 고른다.
- 값 = `min(그 경계 ms, ceil(maxMs))`. 1시간 칸이 화면에 나오지 않고, `ceil`이라 0.4ms가 "0 ms 이하"가 되지 않는다.
- `recentCount`가 0이면 두 값은 0이고 화면은 "—"다.

**창 길이**: 설정의 만료 20분에서 구간 건수는 최근 13~20분쯤이고, 최댓값은 40~60분쯤이다(micrometer 1.17.2를 가짜 시계로 돌려 확인. 구간 건수는 15분 뒤 남고 20분 뒤 0, 최댓값은 60분 뒤 0). 그래서 새 값은 "최근 20분쯤"으로 따로 적는다. 최댓값 창이 더 넓으므로 `min`은 참인 위 끝이다. 기존 최댓값의 창은 바꾸지 않는다.

## 5. 화면(`/admin/logs`)

`요청` 묶음 아래, "확인했어요" 문장 위에 둔다. 기존 `.metrics.monitor-metrics`를 다시 쓰고 새 색·간격·컴포넌트는 없다. 숫자는 잉크색이다.

```
넓은 화면
요청                      (기존 카드 3장)
최근 응답 시간
최근 20분쯤의 요청 128건으로 셌어요. 값은 구간의 위 끝이에요.
[중간값 응답 시간     ] [95% 응답 시간              ]
[50 ms 이하           ] [500 ms 이하                ]
[요청의 절반이 ...    ] [요청 100건 중 95건이 ...   ]

390·320px: 600px 미만 규칙대로 카드가 한 줄에 하나씩 쌓인다.
```

| 상태 | 모양 |
| --- | --- |
| 최근 요청 없음 | 설명 줄이 "최근 20분쯤 요청이 없어요.", 두 값 "—"(단위 없음) |
| 로딩·오류·권한 없음·비로그인 | 화면의 기존 처리 그대로 |
| 잠김·비활성 | 해당 없음. 조작 요소가 없다 |
| 이전 서버(새 필드 없음) | 최근 요청 없음과 같다 |

키보드·포커스: 새 조작 요소가 없다. 낭독 영역도 더하지 않는다.

| 한국어 | 영어 |
| --- | --- |
| 최근 응답 시간 | Recent response time |
| 최근 20분쯤의 요청 {n}건으로 셌어요. 값은 구간의 위 끝이에요. | Requests counted in about the last 20 minutes: {n}. Each value is the upper edge of a range. |
| 최근 20분쯤 요청이 없어요. | No requests in about the last 20 minutes. |
| 중간값 응답 시간 | Median response time |
| 95% 응답 시간 | 95th percentile response time |
| 요청의 절반이 이 시간 안에 끝났어요 | Half of requests finished within this time |
| 요청 100건 중 95건이 이 시간 안에 끝났어요 | 95 of 100 requests finished within this time |
| ms 이하 | ms or less |

알림 문장은 지금 알림처럼 한국어만 둔다.

## 6. API

`GET /api/admin/monitoring`의 `requests`에 정수 세 개를 더한다. 기존 다섯 값, 권한(`SYSTEM`), 오류 코드는 그대로다.

| 필드 | 뜻 |
| --- | --- |
| `recentCount` | 최근 창의 요청 수(0 이상) |
| `medianMs` | 중간값이 든 구간의 위 끝. 요청이 없으면 0 |
| `p95Ms` | 95%가 든 구간의 위 끝. 요청이 없으면 0 |

읽기 전용이라 동시 수정·중복 요청·새 한도는 해당 없음.

## 7. 저장

- 표·FeatureType·Flyway: 해당 없음. 수치는 지금처럼 메모리에만 있고 서버를 다시 시작하면 사라진다.
- 보관 기간: 백업은 지금의 `BACKUP_KEEP_DAYS` 그대로다.
- 계정 삭제·내려받기: 해당 없음. 계정 자료를 새로 만들지 않는다.
- 개인정보 문구: 해당 없음. 새로 수집하는 항목이 없고 알림은 고정 문장이다.

## 8. 고칠 파일

| 파일 | 내용 |
| --- | --- |
| `scripts/deploy/install-backup-cron.sh`(새) | DEC-323. 첫 줄 아래 한 줄 한국어 설명 |
| `scripts/deploy/watch.sh`, `release.sh`, `infra/deploy/compose.yml` | DEC-324 |
| `backend/src/main/resources/application.yml`, `operations/RequestMetrics.java` | DEC-325 |
| `frontend/src/features/admin/monitoring.mjs`, `views/admin/AdminMonitoringView.vue`, `features/i18n/dictionary.mjs` | 값 `median`·`p95`와 화면. `recentCount`가 0 이하이거나 없으면 "—" |
| `frontend/scripts/frontend-api-contract.mjs:378` | 필드 셋을 더하고 다시 실행해 `docs/api/frontend-backend-2026-10-10/`을 갱신(`--check`로 확인) |
| `infra/deploy/.env.example:30`, `docs/deployment/gitlab-cicd.md:29`·`:117` | 알림을 "멈춤·백업 실패"로만 적은 설명에 백업 누락을 더한다 |
| `docs/operations/runbook.md` | 아래 |

런북에서 고칠 곳:

- `모니터링과 알림`: 알림이 세 가지가 된다. 누락 알림은 서버의 `watch`가 켜져 있어야 온다.
- `장애 대응` 표: "최근 26시간 안에 만든 DB 백업이 없어요" 행을 더한다. 확인할 것은 `crontab -l`의 백업 줄, `$HOME/timeflow-backup.log`, 백업 폴더 권한이다.
- `장애 대응` 표: 행을 하나 더 둔다. 백업 폴더를 지우거나 옮겼으면 권한을 다시 열고(DEC-324의 명령) `watch`를 재시작한다. 컨테이너는 옛 폴더를 계속 본다.
- `바꾸기와 끄기`: `release.sh` 없이 이번 변경을 받았으면 `restart`로는 새 마운트가 붙지 않는다. 폴더 권한을 연 뒤(DEC-324의 `mkdir`·`find`·`chmod`) `up -d --no-deps watch`로 다시 만든다. 평소 `up -d --no-deps watch` 전에도 같다.
- `다른 컴퓨터에서 감시하기` 4번: 서버의 `watch`를 끄지 않는다.
- `Uptime Kuma`: "하나만 켭니다"를 DEC-324의 문장으로 바꾼다.
- `백업 예약`: 설치 스크립트를 먼저 안내한다. "실행되지 않은 날은 알림이 없습니다"를 26시간 알림으로 바꾸고, 서버 전체가 꺼지면 이 알림도 오지 않는다고 적는다. 폴더에 손으로 둔 파일은 600으로 둔다.

## 9. 시험·수용 기준·배포

### 깨질 기존 시험

- `RequestMetricsTest`의 `figures`(기대 맵에 세 값이 늘어난다).
- `frontend/tests/admin-monitoring.test.mjs`의 `requestFigures` 비교(`median`·`p95` 추가).
- 계약 `--check`(다시 만들기 전까지).
- `deploy-monitoring.test.mjs`의 `watch` 환경변수 비교는 환경변수를 안 늘리므로 그대로다. 시험 기계에 `/backups`가 없어 기존 감시 시험의 전송 횟수도 그대로다.

### 새 시험

- `deploy-monitoring.test.mjs`(가짜 `crontab`, 기존 sandbox의 복사 목록에 새 스크립트 추가): 빈 crontab, 다른 줄 보존, 두 번 실행해 한 줄, 시각을 바꾼 줄 유지, 손으로 적은 상대 경로 줄이면 변경 없이 1, `crontab -l` 오류면 쓰기 없음, 파일 없는 옛 태그 줄 교체(시각 유지·지운 줄 출력), 파일 있는 태그 줄이면 변경 없이 1, 경로 앞부분만 같은 줄은 등록으로 안 봄, `watch`나 웹훅이 없으면 "이미 등록"에서도 경고, 공백 있는 경로.
- 같은 파일: 오래된 덤프면 알림 한 번, 새 덤프면 복구 한 번, 폴더 없으면 0번, `.partial`·`.env-next.*`는 백업으로 안 셈, `release.sh`가 `up` 전에 안의 파일을 좁힌 뒤 폴더를 열고 좁히기가 실패하면 열지 않음, compose의 `watch`가 `./backups`를 `:ro`로 마운트.
- `RequestMetricsTest`: `serviceLevelObjectives`를 준 타이머 여럿의 합산과 제외, 중간값·95%, `min(경계, 최댓값)`, 구간 없으면 0.
- `ApplicationStartupTest`: 실제 `/actuator/health` 타이머의 구간이 11개. 설정 키가 잘못 묶이면 조용히 빠지기 때문이다.
- `admin-monitoring.test.mjs`: `recentCount` 0과 필드 없음이면 "—".

### 수용 기준

1. 다른 줄이 있는 crontab에서 설치 스크립트를 두 번 돌리면 백업 줄은 하나이고 다른 줄은 글자까지 같다.
2. 26시간 안의 덤프가 없으면 웹훅에 누락 알림이 한 번 오고, `backup.sh`를 돌리면 1~2분 안에 복구 알림이 한 번 온다.
3. `watch` 컨테이너에서 백업 폴더의 목록은 보이고 덤프 내용은 읽히지 않는다.
4. `backup.sh`의 동작과 종료 코드는 전과 같다.
5. 관리자 화면에 최근 요청 수와 "n ms 이하" 두 값이 보이고, 요청이 없으면 "—"다. 390·320px에서 가로 스크롤이 없다.
6. 사용자 빌드에 관리자 코드가 들어가지 않는다(`user-build-no-admin.test.mjs`).

### 배포·되돌리기

배포: 먼저 `.env`의 `COMPOSE_PROFILES`에 `watch`가 있고 `ALERT_DISCORD_WEBHOOK_URL` 값이 있는지 확인한다 → `git pull` → `sh scripts/deploy/release.sh <SHA>`(폴더 권한을 열고, compose가 바뀌어 `watch`가 새로 만들어진다. `restart`로는 안 된다) → `sh scripts/deploy/backup.sh` 한 번 → `sh scripts/deploy/install-backup-cron.sh`. 손으로 적은 예약이 있으면 스크립트가 알려 주며, 그대로 써도 된다.

되돌리기: 스크립트와 compose는 이미지가 아니라 저장소 파일이다. 이전 커밋을 받아 `release.sh`를 다시 실행한다. 등록한 cron 줄은 기존 `backup.sh`를 부르므로 남겨도 된다. 폴더 권한을 되돌리려면 `chmod go-rx infra/deploy/backups`. 수치는 이전 이미지로 돌아가면 함께 사라진다.

## 10. 남은 확인

- 실제 Linux 서버의 cron에서 `docker`가 실행되는지(rootless Docker는 추가 환경변수가 필요할 수 있다). 서버가 생긴 뒤 IMP-090 ⑧과 함께 본다.
- 실제 Discord 수신, 실제 사용량에서 구간 경계가 적당한지와 메모리 사용.
- 새 카드의 390·320·600px 실제 모양.

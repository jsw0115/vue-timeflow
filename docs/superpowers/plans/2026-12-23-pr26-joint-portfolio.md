# PR-26 ③ 공동 포트폴리오 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 캘린더 그룹에서 팀 결과물을 함께 쓰고, 멤버가 개인 포트폴리오로 복사하며, 방장이 승인한 것만 공개 링크에 실린다.

**Architecture:** 새 기록 종류 두 개(`TEAM_RESULT`, `TEAM_RESULT_APPROVAL`)를 기존 `feature_record`에 둔다. 공개 가능 여부는 "승인 기록이 있는가" 하나로 정하고, 링크를 만들 때와 읽을 때 같은 함수를 쓴다.

**Tech Stack:** Spring Boot 3.5 · JdbcTemplate(`FeatureStore`) · H2 시험 / MySQL 8.4 · Vue 3 · node:test

**Spec:** `docs/superpowers/specs/2026-12-23-pr26-joint-portfolio-design.md`

## Global Constraints

- 작업 폴더는 `/Users/swjeong/Desktop/000. project/vue-timeflow-wt-login` 하나다. 원본 `vue-timeflow` 폴더에는 쓰지 않는다.
- DB 마이그레이션과 새 의존성이 없다. 적용된 Flyway 파일은 고치지 않는다.
- `PORTFOLIO`의 `teamResultId`·`teamGroupId`는 서버만 쓴다. `FeatureType.PORTFOLIO` 필드 목록에 넣지 않는다(클라이언트가 보내면 400).
- 잠그고 쓰는 동작은 `store.lock(FeatureStore.SYSTEM, FeatureType.GROUP, groupId)`가 트랜잭션의 **첫 DB 읽기**다. 권한·승인·중복 확인은 그 뒤다(MySQL REPEATABLE READ에서 앞서 읽으면 옛 값을 본다).
- 팀 결과물은 그룹당 20개. 링크는 최대 10개, http·https만.
- `viewer`·`editor`를 나누지 않는다. 그룹의 ACTIVE 멤버면 같은 권한이다.
- UI는 루트 `DESIGN.md`를 따른다. 새 공용 컴포넌트를 만들지 않는다. 화면 문구는 `tr()`을 거친다. "팀 결과물 추가"는 보조 버튼이다.
- 새 파일 첫 줄에 한국어 설명 주석 한 줄.
- 서브에이전트는 **커밋하지 않는다**(같은 작업 폴더를 함께 쓴다). 커밋은 조율자가 한다. 맡은 파일 밖은 고치지 않는다.
- 팬 소음 제한: 무거운 명령은 낮은 우선순위로 돌린다. 서브에이전트는 해당 시험 파일·클래스만 돌리고 전체 시험·빌드는 조율자가 마지막에 한 번 돌린다. 시간에 민감한 시험이 실패하면 그것만 다시 돌려 확인한다.
  - 백엔드: `cd backend && taskpolicy -b ./gradlew test --no-daemon --max-workers=2 --tests '<클래스>' --console=plain`
  - 프런트: `cd frontend && taskpolicy -b node --test --test-concurrency=1 tests/<파일>`

## Review Focus

1. 같은 사용자가 복사를 동시에 여러 번 보냄 → 항목은 하나, 나머지는 409 (Task 6의 MySQL 겹침)
2. 복사·승인 뒤 포트폴리오 화면이 옛 목록을 보임 → 다시 불러온다 (Task 3·4)
3. 묶음에 승인·미승인 항목이 섞임 → 승인 안 된 것은 빼고 고르고 알린다 (Task 4)
4. 복사한 항목을 고쳐 저장함 → 두 ID와 `teamStatus`가 남는다 (Task 2)
5. 링크가 열려 있는 동안 승인 취소 → 그 항목과 첨부 내려받기가 함께 막힌다 (Task 2)

## API 계약 (서버·화면이 함께 지킨다)

팀 결과물 행: `{ id, version, createdAt, updatedAt, title, kind, body?, stack?, problem?, process?, outcome?, links?, approved: boolean, copied: boolean }`

| 요청 (`/api/share/groups/{id}/team-results` 아래) | 본문 | 응답 |
| --- | --- | --- |
| `GET` | | 200 행 배열(새것 먼저) |
| `POST` | title, kind, … | 201 행 |
| `PUT /{rid}` | 위 + version | 200 행 |
| `DELETE /{rid}?version=` | | 204 |
| `PUT /{rid}/approval` | `{version}` | 200 행 |
| `DELETE /{rid}/approval` | | 204 |
| `POST /{rid}/copy` | | 201 포트폴리오 항목 |

`/api/work/portfolio`의 목록·단건·만들기·수정 응답과 복사 응답에서 `teamResultId`가 있는 항목에는 `teamResultId`, `teamGroupId`, `teamStatus`(`approved` | `pending` | `gone`)가 있다.

오류: 비멤버 403, 다른 그룹의 결과물 ID 404, 권한 없는 수정·삭제·승인·취소 403, 옛 version 409, 두 번째 복사 409 `이미 내 포트폴리오에 있어요`, 21번째 만들기 409 `팀 결과물은 20개까지 만들 수 있어요. 쓰지 않는 결과물을 먼저 지워 주세요.`, 미승인 항목이 든 링크 만들기 409 `공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: {제목, 제목}`.

## 실행 순서

```
Task 0 (조율자) ─▶ ┌ Task 1 → Task 2  (백엔드 에이전트 1개, backend/ 만)
                   ├ Task 3           (화면 에이전트 A, 공유 화면)
                   └ Task 4           (화면 에이전트 B, 포트폴리오 화면)
                        ▼ 셋 다 끝난 뒤
                   Task 5 (조율자: 사전·계약·문서) ─▶ Task 6 (리뷰 에이전트 → 전체 검증)
```

---

### Task 0: 화면 두 갈래가 함께 쓰는 값 (조율자)

**Files:** Modify `frontend/src/features/career/portfolioItems.mjs` · Test `frontend/tests/portfolio-items.test.mjs`

**Produces:**
- `export const PORTFOLIO_KINDS = ['케이스 스터디', '문서', '회고', '기타']`
- `export const teamStatusText: (item) => string` — `item.teamResultId`가 없으면 `''`, `approved` → `팀 결과물 · 승인됨`, `gone` → `팀 결과물 · 승인받을 수 없음(원본 삭제)`, 그 밖 → `팀 결과물 · 공개 승인 전`
- `export const publishable: (item) => boolean` — `!item?.teamResultId || item.teamStatus === 'approved'`

- [ ] 실패 시험: 위 네 경우의 문구, `publishable`이 일반 항목·approved는 true, pending·gone·teamStatus 없음은 false
- [ ] 실패 확인 → 구현 → 통과 → 커밋

### Task 1: 팀 결과물 서버

**Files:**
- Modify `backend/src/main/java/kr/timebar/diary/feature/FeatureType.java`, `feature/FeatureInput.java`, `social/SocialService.java`(`notify`를 package-private로)
- Create `work/TeamResultApprovals.java`, `social/TeamResultService.java`, `contract/TeamResultController.java`
- Test `backend/src/test/java/kr/timebar/diary/social/TeamResultTest.java` (`ShareScreenServerTest` 방식, `TeamResultService` 빈 추가)

**Interfaces:**
- Produces:
  - `TEAM_RESULT("title kind body stack problem process outcome links", "title kind")`, `TEAM_RESULT_APPROVAL("groupId approvedBy approvedAt", "groupId approvedBy approvedAt")`, `FeatureInput.TEAM_RESULT_LIMIT = 20`, `validate`에서 `TEAM_RESULT`는 `validateLinks`
  - `TeamResultApprovals.approved(FeatureStore store, String teamResultId): boolean`
  - `TeamResultApprovals.withStatus(FeatureStore store, Map<String,Object> item): Map<String,Object>` — `teamResultId`가 없으면 그대로, 있으면 `teamStatus`를 더한 사본. 승인 기록 있음 → `approved`, 없고 `store.optional(teamGroupId, TEAM_RESULT, teamResultId)` 있음 → `pending`, 둘 다 없음 → `gone`
  - `TeamResultService`: `list(user, groupId)`, `create(user, groupId, body)`, `update(user, groupId, resultId, body)`, `delete(user, groupId, resultId, long version)`, `approve(user, groupId, resultId, body)`, `revoke(user, groupId, resultId)`, `copy(user, groupId, resultId)`
- 규칙: 추가·조회·복사 = ACTIVE 멤버 / 수정 = 승인 전 멤버, 승인 뒤 방장 / 삭제·승인·취소 = 방장. 승인 기록은 `store.create(SYSTEM, TEAM_RESULT_APPROVAL, resultId, …)`. 결과물 삭제 때 승인 기록은 지우지 않는다. 복사 항목 = 팀 결과물의 title·kind·body·stack·problem·process·outcome·links(있는 것만) + `teamResultId`·`teamGroupId`.
- 알림(상태가 실제로 바뀔 때만, 방장 뺀 ACTIVE 멤버, kind `공유`, link `/share/groups/{id}`):
  - `'{그룹}'의 팀 결과물 '{제목}' 공개가 승인됐어요. 가져간 항목은 공개 링크에 실릴 수 있어요.`
  - `'{그룹}'의 팀 결과물 '{제목}' 공개 승인이 취소됐어요.`

- [ ] 실패 시험(방장 `a`, 멤버 `b`, 초대만 받은 `c`, 비멤버 `d`):
  - `membersWriteAndCopyOnlyOnce` — b가 만들고 복사 → 항목에 `teamResultId`, `teamStatus == "pending"`, `role`·`contribution` 없음. 다시 복사 → CONFLICT. 그 항목을 지우면 다시 복사됨. 원본을 고쳐도 복사본 제목은 그대로
  - `outsidersCannotReadOrCopy` — c·d의 list·copy → FORBIDDEN. 다른 그룹 ID로 본 결과물 → NOT_FOUND
  - `approvalIsOwnerOnlyAndVersionChecked` — b의 approve·revoke·delete → FORBIDDEN, 옛 version의 approve → CONFLICT, 승인 뒤 b의 update → FORBIDDEN, 방장의 update → 성공
  - `notifiesOnlyOnRealChange` — approve 두 번에 b 알림 1건, revoke 두 번에 1건 더, c와 방장에게는 0건
  - `limitsTwentyPerGroup` — 21번째 create → CONFLICT. `links`에 `javascript:` → VALIDATION_FAILED
- [ ] 실패 확인 → 구현 → 통과

### Task 2: 포트폴리오·공개 링크 서버

**Files:**
- Modify `work/WorkService.java`(`update`가 두 ID 유지, `withTeamStatus(item)` 추가), `work/WorkController.java`(포트폴리오 목록은 쪽을 나눈 뒤 행마다, 단건·만들기·수정 응답에 적용), `work/PortfolioLinkController.java`(`create`의 409, `liveItems` 거름), `social/SocialService.java`(`deleteSpace` 하위 목록에 `TEAM_RESULT`)
- Test `backend/src/test/java/kr/timebar/diary/work/TeamPortfolioTest.java` (`PortfolioUnlockConcurrencyTest`의 컨트롤러 빈 방식)

**Consumes:** Task 1의 `TeamResultService`, `TeamResultApprovals`. 생성자는 바꾸지 않는다.

- [ ] 실패 시험:
  - `unapprovedCopyCannotBeLinked` — 링크 create → CONFLICT, 메시지에 항목 제목
  - `revokeHidesOpenLinkAndAttachments` — 승인 → 링크 → 공개 조회에 보임·첨부 내려받기 됨 → 취소 → 목록에서 빠지고 첨부 NOT_FOUND → 재승인하면 다시 보임. 공개 응답에 `teamResultId`·`teamStatus` 없음
  - `updateKeepsTeamIdsAndClientCannotSetThem` — 수정 응답과 저장 값에 두 ID·`teamStatus` 남음. 본문에 `teamResultId`·`teamGroupId`·`teamStatus`를 넣은 create·update → VALIDATION_FAILED
  - `approvalOutlivesSourceAndMembership` — 승인 뒤 탈퇴 / 결과물 삭제 / 그룹 삭제 각각 `approved` 유지. 승인 전 결과물 삭제·그룹 삭제 → `gone`, 링크 create → CONFLICT. 그룹 삭제 뒤 그 그룹의 `TEAM_RESULT` 0건
- [ ] 실패 확인 → 구현 → 통과. 그 밖에 PORTFOLIO 항목을 돌려주는 곳이 있는지 `grep -rn 'FeatureType.PORTFOLIO\b'`로 확인해 보고한다
- [ ] `--tests 'kr.timebar.diary.work.*' --tests 'kr.timebar.diary.social.*' --tests 'kr.timebar.diary.feature.*'` 통과

### Task 3: 그룹 상세의 "팀 결과물"

**Files:**
- Create `frontend/src/features/share/teamResults.mjs`, `frontend/src/components/share/TeamResults.vue`
- Modify `frontend/src/features/share/shareClient.mjs`, `frontend/src/views/share/GroupDetailView.vue`
- Test `frontend/tests/team-results.test.mjs`(새), `frontend/tests/share-client.test.mjs`

**Consumes:** `PORTFOLIO_KINDS`, `linksFromText`(portfolioItems.mjs), `portfolioStore.reload()`(store/career), 위 API 계약
**Produces:**
- client: `teamResults(groupId)`, `createTeamResult(groupId, body)`, `updateTeamResult(groupId, row, body)`, `deleteTeamResult(groupId, row)`, `approveTeamResult(groupId, row)`, `revokeTeamResult(groupId, row)`, `copyTeamResult(groupId, row)`
- `teamResultActions(row, role) -> {edit, remove, approve, revoke, copy}` / `teamResultDraft(row?)` / `teamResultValues(draft)` / `teamResultDeleteText(row)`
- `<TeamResults :group-id :role />`

화면: "이번 주 그룹 일정" 뒤에 둔다. 항목마다 제목, 상태 글자(승인됨은 체크 아이콘+글자, 신호색 없음), 종류·링크 수, 행동 버튼(권한 없으면 숨김). 복사했으면 "가져왔어요 · 내 포트폴리오에서 보기" → `router.push({ path: '/work/career', query: { tab: 'portfolio' } })`. 추가·수정은 `TbModal size="md"`(바뀐 채 닫으면 확인, 저장 중 잠금). 승인·취소·삭제는 `tbConfirm`. 로딩·빈("아직 팀 결과물이 없어요")·오류(다시 시도) 상태. 409면 서버 문구를 보이고 목록을 다시 불러온다. 복사·승인·취소·삭제 뒤 `portfolioStore.reload()`.

확인 창 문구:
- 승인: `가져간 항목의 내용은 확인하지 않아요. 이미 나간 사람이 가져간 항목도 공개할 수 있게 돼요.`
- 취소: `가져간 항목이 공개 링크에서 바로 빠져요. 각자의 비공개 항목은 남아요.`
- 승인된 것 삭제: `가져간 항목은 계속 공개돼요. 내리려면 먼저 승인을 취소해 주세요.`
- 승인 전 삭제: `가져간 항목은 앞으로 공개할 수 없어요. 비공개 항목은 남아요.`
- 그룹 삭제 확인에 덧붙임: `팀 결과물도 함께 지워져요. 승인된 결과물에서 가져간 항목은 계속 공개되고, 승인 전 항목은 앞으로 공개할 수 없어요.`

- [ ] 실패 시험: client 7개의 메서드·경로·본문, `teamResultActions`의 방장/멤버 × 승인/미승인 × 복사함 조합, 삭제 문구 두 가지, 링크 여러 줄 → 배열
- [ ] 실패 확인 → 구현 → 통과. `dictionary.mjs`는 고치지 않고 새 `tr()` 문구를 `한국어 → 영어` 표로 보고한다

### Task 4: 포트폴리오 탭의 표시와 링크 고르기

**Files:**
- Modify `frontend/src/features/career/portfolioLinks.mjs`, `frontend/src/components/PortfolioLinkPanel.vue`, `frontend/src/views/work/CareerDocsView.vue`
- Test `frontend/tests/portfolio-links.test.mjs`

**Consumes:** `teamStatusText`, `publishable`, `PORTFOLIO_KINDS`

- `liveItemIds(ids, items)`는 있고 **`publishable`한** 것만 돌려준다(체크·묶음·만들기가 한 규칙)
- 체크 상자는 `publishable`이 아니면 끄고 `teamStatusText(item)`를 옆에 적는다
- 묶음에서 고를 때 빠진 것이 있으면 `공개 승인이 안 된 팀 결과물 항목은 빼고 골랐어요.`
- 목록 제목 아래에 `teamStatusText(p)`
- `tab` 초기값은 `route?.query?.tab`이 `TABS`에 있으면 그 값. 로그인 상태에서 포트폴리오 탭을 열면 `portfolioStore.reload()`
- `CareerDocsView`의 `PORTFOLIO_KINDS` 지역 상수는 가져온 것으로 바꾼다

- [ ] 실패 시험: `liveItemIds`가 pending·gone을 뺀다, 묶음 고르기가 같은 함수를 거친다, 패널에 `:disabled` 연결과 화면에 `teamStatusText`·`tab` 질의·`reload` 연결이 있다
- [ ] 실패 확인 → 구현 → 통과. 새 `tr()` 문구를 표로 보고한다

### Task 5: 사전·계약·문서 (조율자)

**Files:** `frontend/src/features/i18n/dictionary.mjs`, `frontend/scripts/frontend-api-contract.mjs`, `docs/api/**`, `docs/database/current-database.md`, `docs/dev-docs/07-*.md`, `docs/dev-docs/10-*.md`, `docs/releases/backlog.md`, `docs/agent/records/2026-12-23-PR-26-공동-포트폴리오/`

- [ ] 사전에 두 에이전트의 문구와 서버 고정 문구를 넣고 `tests/i18n-dictionary.test.mjs` 확인(경로 공백 때문에 실패하면 공백 없는 사본에서 확인하고 REVIEW)
- [ ] 계약 스크립트에 7개 요청과 `teamStatus`를 넣고 `node scripts/frontend-api-contract.mjs`, `node scripts/api-inventory.mjs`로 생성 → `--check` 통과
- [ ] 새 기록 종류(마이그레이션 없음), 07 RUN-328, 상태 문서의 버전·수정일·변경 이력

### Task 6: 검토와 검증

- [ ] 새 리뷰 에이전트가 `git diff origin/main...HEAD`를 설계·계획과 대조. Critical·Important는 실패 시험부터 고친다
- [ ] 전체: `GRADLE_OPTS="-Dorg.gradle.daemon=false -Dorg.gradle.workers.max=2" taskpolicy -b bash <원본>/.claude/skills/timeflow-dev-cycle/scripts/verify.sh`
- [ ] 격리 MySQL: 같은 사용자 복사 8개 동시 → 201 1건·409 7건. 복사 × 그룹 삭제 겹침 → 500 없음, 남는 `TEAM_RESULT` 0건
- [ ] 브라우저(방장·멤버 계정, 390·1440px, 키보드): 추가 → 복사 → 링크 409 → 승인 → 링크 → 취소
- [ ] 내가 켠 서버·컨테이너만 끈다(`docker compose stop`)

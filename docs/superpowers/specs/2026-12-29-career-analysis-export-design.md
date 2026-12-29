# 커리어 분석(규칙 기반)과 경력 자료 내보내기 설계

## 1. 상태·작성일·기준 커밋

- 상태: 설계(사용자 검토 전). 구현 전이다.
- 작성일: 2026-12-29. 기준 커밋: `7c2e353f`.
- 번호: DEC-407~411. **새 마이그레이션 없음**(지정받은 V41은 쓰지 않는다).

## 2. 의도·목표·제외 범위

의도: 사용자가 이미 남긴 경력 자료를 근거로 보여 주고, 그 자료를 표준 형식으로 가져갈 수 있게 한다.

목표

- REQ-F34(`docs/design/02-requirements-addendum.md:27`): 직무·기술·성과·경력 공백·채용 공고 요건 대조. 제공한 근거와 부족한 자료를 보이고 점수로 단정하지 않는다.
- REQ-F39(같은 문서 `:32`): 경력·문서 자료의 CSV·JSON 내보내기, 원본 자료 목록, 포함·제외 미리보기, 권한·만료·감사. PDF·Word는 지금 것을 그대로 쓴다.

제외

- AI, 공고 자동 수집(주소에서 가져오기), 자동 지원, 점수·비율·순위·합격 가능성, 추천 문장.
- 동의어 사전과 형태소 분석(새 의존성 없음), 기간으로 거르는 내보내기, 서버에 파일을 남기는 내려받기 링크, ZIP.
- 업무 기록(`WORK_RECORD` 등), 팀 결과물, 첨부 파일의 본문, 경력 수정 이력, 내보낸 파일 다시 가져오기.
- `GET /api/user/data/export`(계정 전체)와 수동 백업의 동작 변경.

## 3. 지금 상태(코드 확인)

| 항목 | 내용 |
|---|---|
| 기간 겹침·공백 | 있다. `frontend/src/features/career/careerPeriods.mjs:79-95`, 기준 31일(`:19`), 화면 `frontend/src/views/work/CareerDocsView.vue`의 '기간 확인' |
| 지원 기록 | `JOB_APPLICATION` 필드에 요건 칸이 없다(`backend/.../feature/FeatureType.java`). 수정은 본문 전체를 바꾼다(`career/CareerService.java` `update`). 화면·모델이 보낼 필드를 나열한다(`JobApplicationsView.vue:58`, `careerModel.mjs:81` `applicationKind.fields`). `toBody`는 빈 선택 값을 본문에서 지운다(`careerModel.mjs:85`) |
| 이력서 값 | `certificates[].name`, `languages[].test`(`feature/FeatureInput.java:203,205`, `resumeTemplate.mjs:74-75`). `skills`·`stack`은 문자열이다 |
| 근거 원본 | 활동 근거는 일정·실제 기록·WBS, 지워진 원본은 `broken`(`career/ActivitySources.java`). 연결 조회는 계정 소유만(`records/RecordLinks.java`) |
| 전체 내보내기 | `GET /api/user/data/export`(`contract/UserProfileController.java:40`, `operations/SettingsService.java:182-189`). 데이터 관리 화면은 쓰지 않는다(`docs/dev-docs/03-기능개발-목록서.md:185`, FD-44 '진행') |
| 백업 | 업무·경력 자료를 넣지 않는다(`operations/BackupService.java`의 `TYPES`·`EXCLUDED`) |
| 문서 내보내기 | PDF·Word는 화면에서 만들고 회사명 가리기·워터마크를 적용한다(`CareerDocsView.vue` `buildDoc`·`exportDoc`, `store/docExport.js`) |
| 파일 저장 | 웹·앱 공용 `features/attachments/saveBlob.mjs` |
| CSV 규칙 | `csvCell`이 `features/admin/auditLog.mjs:59`에 있다 |
| 계정 삭제 | `feature_record`와 `portfolio_attachment`를 지운다(`operations/AccountPurge.java:48,50`) |

## 4. 검토한 방식과 고른 것

분석 계산 위치

1. **화면에서 계산(고름)**. 자료가 이미 화면 저장소에 있고 기간 계산도 화면에 있다. 새 API가 없다.
2. 서버 분석 API. 같은 규칙을 Java로 다시 써야 한다.

요건 저장

1. **지원 기록에 `requirements` 필드(고름)**. 새 표가 없고 내려받기·계정 삭제에 저절로 들어간다.
2. 새 종류 `JOB_REQUIREMENT`. 지원 기록과 수명을 따로 관리해야 한다.
3. 저장하지 않음. 공고마다 다시 붙여 넣어야 한다.

내보내기

1. **서버가 범위를 모아 JSON으로 주고 화면이 파일로 만든다(고름)**. 서버에 파일이 남지 않고 권한·만료·기록을 한곳에서 본다. CSV 규칙과 앱 저장 코드를 다시 쓴다.
2. 화면만으로 만든다. 서버 쪽 감사·만료가 없다.
3. 서버가 파일을 만들어 만료 링크로 준다. 개인 자료 파일을 보관할 표와 청소 작업이 필요하다.

## 5. 결정

### 사용자 결정(2026-12-29)

- 남은 묶음을 모두 설계한다.
- 점수 숨기기·경력 보안 설정(가리기·워터마크·접근 기록)은 계정에 저장한다. 이 설계는 `2026-12-29-account-saved-display-design.md`(DEC-333~336)의 `work-privacy` 값을 읽기만 한다.
- 조건: AI를 쓰지 않는다.

### 작업자 판단(사용자 검토 전)

**DEC-407 분석 화면.** 새 화면 `/career/analysis`('커리어 분석'). 세 부분이다.

- **경력 기간**: `careerPeriodNotes`의 겹침·공백을 그대로 보이고, 시작일과 끝(종료일, 재직 중이면 오늘)이 있는 경력을 겹친 구간은 한 번만 세어 '날짜를 적은 경력 합 n년 m개월'을 더한다. 시작일·종료일이 없어 합에서 뺀 경력 수를 같이 적는다.
- **기술과 근거**: 내 자료에 적힌 기술 낱말마다 그 낱말이 적힌 경력·활동·포트폴리오 제목을 보인다. 직무는 `role` 값을 같은 방식으로 묶는다.
- **비어 있는 자료**: 시작일·성과·기술·역할이 없는 경력, 성과가 없는 활동을 항목별로 보이고 고치는 화면으로 잇는다.

합계 점수, 충족률, '7/10' 같은 개수 비교, 색으로 좋고 나쁨을 나타내는 표시는 두지 않는다. 점수 숨기기 설정과 관계없이 점수가 없다.

**DEC-408 공고 요건 저장.** `JOB_APPLICATION`에 선택 필드 `requirements`(문자열, 4,000자)를 더한다.

- 분석 화면에서 지원 기록을 고르면 저장해 둔 요건이 채워진다. '지원 기록에 저장'을 눌러야 저장한다. 지원 기록을 고르지 않고 대조만 할 수 있고, 그 글은 저장하지 않는다.
- 저장은 지금 수정 API에 지원 기록의 모든 필드와 `version`을 보낸다. 409면 입력한 요건과 최신 저장 요건을 함께 보이고, 사용자가 둘 중 하나를 고른 뒤 저장한다.
- **수정 요청에 `requirements` 키가 없으면 서버는 기존 값을 지키고, 빈 문자열이면 지운다.** 이 필드를 모르는 이전 버전 앱이 지원 기록을 고쳐도 요건이 남아야 하기 때문이다.
- 화면 코드는 `requirements`를 `applicationKind.fields`에만 더한다. `JobApplicationsView`의 `FIELDS`와 `toBody`의 빈 값 삭제 목록에는 넣지 않는다(빈 문자열이 지우기다).

**DEC-409 대조 규칙.** 순수 함수 `careerAnalysis.mjs` 하나에 둔다.

1. 요건은 줄마다 하나다. 앞의 글머리(`-` `•` `·` `*` `1.` `1)`)를 떼고 빈 줄은 버린다. 50줄, 줄당 200자까지다. 넘으면 알리고 앞 50줄만 대조한다(원문은 자르지 않는다).
2. 낱말은 (가) 내 자료의 기술 값(경력 `stack`, 활동 `skillTags`, 포트폴리오 `stack`, 이력서 `skills`·`certificates[].name`·`languages[].test`. 문자열 `stack`·`skills`는 쉼표·`/`·`·`로 나눈다)이 줄에 있는 것, (나) 줄에서 뽑은 영문 낱말, (다) 줄에서 뽑은 두 글자 이상의 한글 낱말(끝 조사 `을·를·이·가·은·는·의·에·에서·으로·로·과·와`는 떼고도 두 글자 이상 남을 때만 뗀다)이다. '경험·이상·우대·가능·능력·이해·보유·관련·업무·개발', `and·or·with·experience·years` 같은 흔한 말은 뺀다.
3. 찾는 곳은 경력(역할·담당 업무·기술·성과·제목), 활동(제목·본문·역할·기술 태그·성과), 포트폴리오(제목·소개·역할·기술·과정·성과·기여), 이력서(기술·학력·자격증·어학)다. 회사명·연락처·메모는 찾지 않는다.
4. 영문은 대소문자를 가리지 않고 앞뒤가 영문자·숫자·`+`·`#`이 아닐 때만 맞는다(`Java`는 `JavaScript`에 맞지 않고 `C`는 `C++`에 맞지 않는다). 한 글자 기술(`C`, `R`)은 앞뒤가 공백·쉼표·괄호·한글·줄 처음이나 끝일 때만 맞는다. 한글은 부분 일치다.
5. 줄의 상태는 넷이다. **근거 있음**(뽑은 낱말을 모두 찾음. 낱말과 그 낱말이 적힌 기록), **일부만 찾음**(찾은 낱말의 기록과 못 찾은 낱말), **찾지 못함**(하나도 못 찾음. 못 찾은 낱말), **직접 확인**(뽑힌 낱말이 없음).
6. 줄에 `n년`·`n years`(1~2자리)가 있으면 '공고 n년 · 날짜를 적은 경력 합 X · 이 낱말이 적힌 경력 합 Y'를 나란히 보인다. `2024년` 같은 연도와 `n년제`·`n년 이내`·`n년 이하`는 경력 연수로 보지 않는다. 낱말이 적힌 날짜 있는 경력이 없으면 Y는 '기간 알 수 없음'이다. 합 옆에는 시작일·종료일이 없어 뺀 경력 수를 적는다. 충족·미달 판정은 하지 않는다.
7. 화면에 늘 적는다: '낱말이 적혀 있는지만 봅니다. 같은 뜻의 다른 말은 찾지 못하고, "없어도 됨" 같은 뜻은 알 수 없어요.'

`// shortcut:` 동의어(React·리액트)는 찾지 않는다. 사용자가 요건 글에 낱말을 더해 다시 대조할 수 있다. 요청이 쌓이면 동의어 표를 더한다.

**DEC-410 내보내기 범위와 형식.** 위치는 `/work/career`의 '보안 설정' 탭 아래 '자료 내보내기' 부분이다.

| 범위 키 | 화면 이름 | 내용 |
|---|---|---|
| `careers` | 경력 | `CAREER` |
| `activities` | 커리어 활동 | `CAREER_ACTIVITY` |
| `portfolio` | 포트폴리오 | `PORTFOLIO` |
| `resume` | 이력서·자기소개서 | `RESUME`, `COVER_LETTER` |
| `documents` | 문서 버전 | `DOC_VERSION` |
| `applications` | 지원 기록 | `JOB_APPLICATION`(요건·메모 포함) |
| `sources` | 원본 자료 목록 | 위 기록의 근거·연결·링크·첨부 정보 |

- JSON은 여러 범위를 한 파일에 담는다. CSV는 **한 번에 범위 하나**다(범위마다 열이 다르다). 문서 버전의 내용 본문은 JSON에만 넣고 CSV에는 이름·번호·메모·날짜만 넣는다.
- 원본 자료 목록의 열: 소속 분류, 소속 ID, 소속 제목, 원본 종류(일정·실제 기록·WBS 작업·활동·경력·문서 버전·링크·첨부 파일), 원본 ID 또는 주소, 원본 제목(첨부는 파일 이름·크기), 상태(있음·지워짐). 첨부는 `trash_id IS NULL`인 행만 담는다(휴지통 설계 V28). 지워졌거나 이 계정 것이 아닌 원본은 제목 없이 '지워짐'이다. `sources`만 골라도 내 경력 자료 전체의 연결을 담는다. 첨부 본문은 넣지 않는다.
- '회사명 가리기' 확인란은 계정 설정 값으로 시작하고 값을 모르면 켬이다. 켜면 `careers`와 문서 버전 내용 안의 모든 `company` 값을 '회사명 비공개'로 바꾼다. 서버가 바꾼다. 본문·성과에 직접 적은 회사 이름과 지원 기록의 회사는 바뀌지 않는다고 확인란 아래에 적는다.
- CSV: UTF-8 BOM, CRLF, 모든 칸을 따옴표로 감싸고 따옴표는 두 번 쓴다. 첫 글자가 `=` `+` `-` `@`, 탭, CR, LF, 전각 `＝` `＋` `－` `＠`인 칸은 앞에 `'`를 붙인다(머리글·파일 이름 포함 모든 사용자 값). 배열은 `; `로 잇는다. JSON에는 값을 바꾸지 않는다. `csvCell`을 `features/csv.mjs`로 옮겨 감사 로그와 함께 쓴다(관리자 모듈을 사용자 앱이 불러오지 않는다).
- 파일 이름: `timebar-career-{범위|all}-{YYYY-MM-DD}.{csv|json}`. 사용자 값은 넣지 않는다.
- 워터마크는 CSV·JSON에 넣지 않는다(자료 형식을 깬다). 화면에 적는다.

**DEC-411 미리보기·만료·권한·기록.**

- 두 단계다. 미리보기가 범위별 건수·제외 목록·만료 시각이 담긴 작업을 만들고, 내려받기는 그 작업 ID로만 한다. 작업은 **10분** 뒤 만료된다. 서버는 파일을 저장하지 않고 링크를 만들지 않는다.
- 작업에는 범위 키, 형식, 가리기 여부, 건수, 내용 지문(내려받기 본문에서 `exportedAt`을 뺀 것의 SHA-256), 시각, 상태만 담는다. 자료 내용은 담지 않는다. 계정마다 최근 20건을 남긴다.
- 내려받기 때 지문이 다르면 409 '미리보기 이후 자료가 바뀌었어요'. 조용히 다른 내용을 주지 않는다. 만료 전에는 다시 받을 수 있다.
- 요청은 계정 ID나 기록 ID를 받지 않는다. 모든 조회는 로그인 계정 소유로만 하고, 로그아웃한 로그인의 토큰은 거절한다(DEC-199와 같은 확인). 다른 계정의 작업 ID는 404다.
- 휴지통의 기록·첨부는 담지 않는다. 문서 버전에 이미 고정된 내용은 그대로 담기며 미리보기 제외 안내에 적는다.
- 응답은 UTF-8 8 MiB까지다. 넘으면 400 '범위를 나눠 주세요'. 일부만 담은 파일은 만들지 않는다.
- 감사: 서버의 작업 행(누가·언제·무엇을·건수)이 기록이다. 화면은 지금처럼 `logAccess('경력 자료 CSV 내보내기')`로 접근 기록에도 남긴다. 관리자 감사 로그에는 남기지 않는다.

## 6. 화면

### 6-1. `/career/analysis`

- 들어가는 곳: 메뉴(커리어 대시보드·지원과 같은 묶음), 지원 기록 편집 창의 '요건 대조' 링크(`?application={id}`). 저장 전 새 지원에는 링크가 없다.
- 배치: 한 열. ① 공고 요건 대조(주 작업, `primary` '대조하기') ② 경력 기간 ③ 기술과 근거 ④ 비어 있는 자료. 결과는 표가 아니라 줄 목록(요건 원문 → 상태 글자 태그 → 낱말 → 기록 링크). 상태는 글자로 구분하고 색에만 기대지 않는다.
- 로딩: '경력 자료를 불러오는 중이에요.' 자료가 모두 오기 전에는 '찾지 못함'을 보이지 않는다.
- 빈 상태: '대조할 경력 자료가 아직 없어요. 경력이나 활동을 먼저 적어 주세요.'와 링크. 요건이 비면 '공고의 자격 요건을 한 줄에 하나씩 붙여 넣으세요.'
- 오류: 하나라도 못 읽으면 결과 대신 '자료를 모두 불러오지 못해 대조하지 않았어요.'와 다시 시도. 저장 실패는 입력을 남긴다.
- 권한: 로그인 전에는 로그인 안내만 둔다(예시 자료를 분석하지 않는다). 이용 정지 계정 처리는 다른 개인 화면과 같다.
- 키보드: 지원 선택 → 입력 칸 → 대조 → 저장 → 결과 링크 순서. 대조 뒤 결과 제목으로 초점을 옮기고 `role="status"`로 '결과 n줄'을 읽는다.

### 6-2. 자료 내보내기

- 범위 확인란(기본: 모두 선택), 형식 라디오(JSON 기본. CSV면 범위를 라디오로), 회사명 가리기, '미리보기' → 건수 표와 제외 목록('휴지통의 기록·첨부는 담지 않아요. 문서 버전에 이미 고정된 내용은 그대로 담겨요.') → '내려받기'(`primary`).
- 고른 값이 바뀌면 미리보기를 버린다. 모두 0건이면 내려받기를 끈다. 만료되면 '미리보기가 만료됐어요. 다시 확인해 주세요.'
- 로딩 중 단추는 `aria-busy`. 결과 문구는 `savedText`를 쓴다(취소·알 수 없음은 성공으로 말하지 않는다). 계정이 바뀌면 화면 상태를 비운다.

### 6-3. 390·320px, 문구

- 확인란·라디오·단추는 한 열, 누를 영역 44px. 긴 낱말·제목은 줄바꿈하고 가로 넘침이 없다. 건수 표는 두 열(이름·건수)이라 320px에도 그대로다.
- 기존 토큰과 공용 컴포넌트만 쓴다.

| 한국어 | English |
|---|---|
| 커리어 분석 | Career review |
| 공고 요건 대조 | Compare job requirements |
| 대조하기 | Compare |
| 지원 기록에 저장 | Save to application |
| 근거 있음 | Found in your records |
| 일부만 찾음 | Partly found |
| 기간 알 수 없음 | Duration unknown |
| 휴지통의 기록·첨부는 담지 않아요. 문서 버전에 이미 고정된 내용은 그대로 담겨요. | Items in the trash are not included. Content already fixed in document versions is included as is. |
| 찾지 못함 | Not found |
| 직접 확인 | Check yourself |
| 낱말이 적혀 있는지만 봅니다. 같은 뜻의 다른 말은 찾지 못하고, "없어도 됨" 같은 뜻은 알 수 없어요. | This only checks whether words appear. It can't find synonyms or understand phrases like "not required". |
| 날짜를 적은 경력 합 {t} | Total of dated experience: {t} |
| 비어 있는 자료 | Missing details |
| 자료 내보내기 | Export your data |
| 미리보기 / 내려받기 | Preview / Download |
| 원본 자료 목록 | Source list |
| 회사명 가리기 | Hide company names |
| 본문에 직접 적은 회사 이름과 지원한 회사 이름은 그대로 나가요. | Names typed into text and companies you applied to are not hidden. |
| 미리보기 이후 자료가 바뀌었어요. 다시 확인해 주세요. | Your data changed after the preview. Please preview again. |

## 7. API

| 메서드·경로 | 요청 | 응답 | 오류 |
|---|---|---|---|
| `POST /api/career/exports` | `{scopes:[..], format:"csv"\|"json", maskCompany:boolean}` | `{id, expiresAt, counts:{범위:n}, excluded:[..]}` | 400(모르는 범위, CSV에 범위 2개 이상), 401 |
| `POST /api/career/exports/{id}/download` | 본문 없음 | `{exportedAt, format, scopes, maskCompany, records:{범위:[..]}, sources:[..]}` | 401, 404, 409(만료·자료 변경), 400(8 MiB 초과) |

- `JOB_APPLICATION` 생성·수정은 `requirements`를 받는다(4,000자, 초과 400). 수정의 키 생략 규칙은 DEC-408.
- 분석은 지금 있는 목록 API(경력·활동·포트폴리오·이력서·지원)만 읽는다.

## 8. 저장

- 새 표·마이그레이션 없음. `FeatureType.CAREER_EXPORT`(서버만 만든다)를 `feature_record`에 둔다.
- 계정 삭제: `feature_record` 삭제에 포함된다.
- `GET /api/user/data/export`: `requirements`는 지원 기록 안에, 작업 행은 `career_export`로 들어간다(내용 없는 처리 기록).
- 수동 백업: 지금처럼 경력 자료를 넣지 않는다.
- 휴지통: 작업 행은 휴지통 대상이 아니다. `requirements`는 지원 기록을 따라간다. 첨부 조회는 `trash_id IS NULL`(V28)이라 휴지통 설계가 먼저 배포돼 있어야 하고, 아직이면 조건 없이 만들고 그 설계 구현 때 더한다.

## 9. 고칠 파일·시험·수용 기준·배포

파일

- 백엔드: `career/CareerExportController.java`·`CareerExportService.java`(새), `feature/FeatureType.java`(`CAREER_EXPORT`, `JOB_APPLICATION`에 `requirements`), `feature/FeatureInput.java`(길이), `career/CareerService.java`(키 생략 때 보존).
- 프런트: `features/career/careerAnalysis.mjs`·`careerExport.mjs`(새), `views/career/CareerAnalysisView.vue`·`CareerExportPanel.vue`(새), `views/work/CareerDocsView.vue`, `views/career/JobApplicationsView.vue`(`FIELDS`), `features/career/careerModel.mjs`(`applicationKind.fields`), `features/csv.mjs`(새)·`features/admin/auditLog.mjs`, `router/index.js`, `features/i18n/{translatedRoutes,messages,dictionary}.mjs`, `components/icons/iconPaths.mjs`.
- 계약·문서: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/current-api-inventory.md`, `docs/database/current-database.md`(새 기록 종류).

시험

- `careerAnalysis`: `Java`/`JavaScript`·`C`/`C++` 경계, 조사 뗀 한글, 글머리·50줄, `3년 이상`과 `2024년`·`4년제`·`3년 이내`·`3년 이하`, 겹친 기간 합과 뺀 경력 수, '기간 알 수 없음', 상태 넷, 한 글자 기술 경계, 조사를 떼면 한 글자가 되는 낱말, 낱말 없는 줄, 결과에 점수·비율 필드 없음.
- `csv`·`careerExport`: DEC-410의 시작 글자 전부, 따옴표·줄바꿈, BOM, 배열, 감사 로그 CSV 기존 시험 통과.
- 백엔드: 두 계정에서 남의 행·원본 제목·첨부가 섞이지 않음, 남의 작업 ID 404, 만료·지문 불일치 409, 가리기 적용, 8 MiB 거절, 작업 20건 유지, 계정 삭제 뒤 0행, `requirements` 생략 보존·빈 값 삭제, 휴지통 첨부·기록이 결과에 없음, 내용이 바뀌면(ID·version이 같은 첨부 변경 포함) 409, 로그아웃한 로그인 401.

수용 기준

- 요건 줄마다 상태와 근거 기록 링크 또는 못 찾은 낱말이 보이고, 어디에도 점수·비율이 없다.
- 시작일 없는 경력 등 부족한 자료가 따로 보인다.
- CSV를 표 계산 프로그램에서 열면 한글이 깨지지 않고 어떤 칸도 수식으로 실행되지 않는다.
- 내보낸 파일에는 로그인 계정의 자료만 있고 미리보기의 건수와 같다.
- 390·320px 가로 넘침 없음, 키보드만으로 대조와 내려받기를 끝낼 수 있다.
- 웹에서 확인하고, iOS·Android·데스크톱의 파일 저장은 확인하지 못하면 `NOT_RUN`으로 적는다.

배포와 되돌리기: 서버 먼저, 화면 다음. 마이그레이션이 없다. 화면만 되돌려도 저장한 요건은 남는다(DEC-408). 서버를 이전 판으로 되돌리면 옛 서버가 모르는 칸이라 지원 수정 때 요건이 지워지고 새 화면의 저장은 400이 된다. 그래서 화면을 먼저 되돌리고, 저장된 요건을 따로 보관한 뒤 서버를 되돌린다. 모르는 기록 종류(`CAREER_EXPORT`)가 남은 계정의 전체 내려받기도 먼저 확인하고, 안 되면 그 행을 지운 뒤 되돌린다.

## 10. 남은 확인

- 앞 설계·문서에서 고칠 문장: `docs/Career_OS_통합_개편안_v2.0.md:496`의 REQ-F34는 '외부 사이트 업무보고 전송'이다. 요구 추가 문서의 REQ-F34(커리어 분석)와 번호가 겹치므로 개편안 쪽에 '후보 번호, 요구 추가 문서와 다름'을 적는다.
- `FD-44`는 '계정 전체 내보내기' 화면이 없어 '진행'이다. 이 설계는 경력 자료만 다루므로 FD-44를 완료로 바꾸지 않는다.
- 이력서 `links`의 저장 모양은 구현 때 `FeatureInput.validateLinks`와 맞춘다(확인 안 함).
- 사용자만 정할 수 있는 것: (1) 남에게 보낼 만료 링크가 필요한지(지금은 내 기기에 받기만), (2) 업무 기록도 이 내보내기에 넣을지(회사 자료가 섞여 지금은 제외).

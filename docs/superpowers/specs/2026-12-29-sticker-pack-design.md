# 다이어리 스티커팩 상세 설계

- 작성일: 2026-12-29
- 상태: 설계, 작업자 판단은 2026-12-29 사용자 확정, 구현 안 함
- 기준 커밋: 8ee9cd46
- 번호: DEC-318~321. Flyway V32는 쓰지 않는다(표를 만들지 않는다).
- 앞 설계와의 의존: `2026-12-29-photo-trash-design.md`가 다이어리 화면에 사진 줄과 삭제를 더한다. 이 설계는 그 위에 얹는다. 순서가 바뀌어도 서버는 서로 의존하지 않는다. 다만 휴지통 복원은 저장해 둔 본문을 그대로 되살린다(스티커 검사를 다시 돌려 복원이 막히지 않게).

경로 줄임: `FE/` = `frontend/src/`, `J/` = `backend/src/main/java/kr/timebar/diary/`.

## 1. 의도·목표·제외

의도: 다이어리 한 편을 스티커로 꾸민다. 그림 파일은 아직 없으므로, 파일이 없어도 동작하고 나중에 파일과 목록을 넣어 다시 빌드하면 켜진다.

목표

1. 다이어리에 스티커를 5개까지 붙이고 계정에 저장한다.
2. 설정 > 화면 테마의 '다이어리 스티커 팩' 자리표시를 실제 팩 선택으로 바꾼다.
3. 그림이 하나도 없으면 스티커 화면 요소가 보이지 않는다.

제외

- 사용자가 직접 올리는 스티커, 유료 팩, 자유 배치·회전·크기 조절.
- 관리자가 그림 파일을 올리거나 팩을 켜고 끄는 기능.
- 기분 값에 맞춘 자동 붙이기·추천.

하지 말 것

- 플래너·달력·채팅에 스티커를 쓰지 않는다.
- 완료·실패 같은 상태를 스티커만으로 알리지 않는다.
- 자리표시용 이모지나 임시 그림을 대신 넣지 않는다.
- 새 라이브러리를 더하지 않는다.

## 2. 지금 상태

| 항목 | 지금 | 근거 |
| --- | --- | --- |
| 다이어리 필드 | `title body date mood tags` | `J/feature/FeatureType.java:9`, `FE/features/records/featureKinds.mjs:8` |
| 다이어리 화면 | 기분 → 템플릿 → 본문 → 태그 → 그날 기록 | `FE/views/diary/DiaryEntryView.vue:218-232` |
| 다이어리 목록 | 카드에 날짜·기분·제목·본문 | `FE/views/diary/DiaryListView.vue:44-47` |
| 테마 설정 | 이모지 자리표시 3종, 선택 없음 | `FE/views/settings/SettingsThemeView.vue:20-24,181-187` |
| 설정 구역 | `theme-sticker` 구역 이름이 이미 있고 화면은 안 씀 | `J/operations/SettingsService.java:20` |
| 관리자 콘텐츠 | '스티커팩' 종류는 글 항목(이름·내용·위치·공개)만 저장 | `FE/features/admin/contentClient.mjs:7`, `FE/views/admin/AdminContentView.vue:103,139` |
| 그림 파일 | 저장소에 없음 | 소스 검색 |

`V1__initial_schema.sql:238-252`의 스티커 표는 이 설계에서 쓰지 않는다.

## 3. 검토한 방식

| 방식 | 내용 | 판단 |
| --- | --- | --- |
| A. 앱에 함께 빌드 | `FE/assets/stickers/`를 `import.meta.glob`으로 읽는다 | **선택**. 실행 중 요청이 없어 없는 파일로 깨질 일이 없고, 웹·데스크톱·휴대폰이 같은 방식이다 |
| B. `public/`에서 실행 중 읽기 | `manifest.json`을 fetch | 배포 경로, 없는 파일의 대체 응답, 오류 상태를 따로 다뤄야 한다 |
| C. 관리자 업로드와 서버 저장 | 파일 API와 표를 새로 만듦 | 요청한 범위를 넘는다. 업로드 파일 검사까지 필요하다 |

## 4. 결정

### 사용자 결정

- 이 묶음에 해당하는 2026-12-29 사용자 결정은 없다. 플래너·달력·채팅 제외와 '파일 없이도 동작'은 작업 조건이다.

### 작업자 판단(2026-12-29 사용자 확정)

| DEC | 결정 |
| --- | --- |
| DEC-318 | 붙인 스티커는 다이어리 기록의 `stickers` 배열(`"팩/스티커"` 문자열, 붙인 순서, 5개까지, 중복 없음)에 저장한다. 요청에 `stickers`가 없으면 서버가 이전 값을 지키고, `[]`이면 모두 떼며 저장 본문에 키를 남기지 않는다. 표·Flyway는 없다 |
| DEC-319 | 그림은 앱과 함께 빌드한다. 목록에 있고 파일도 있는 스티커만 보인다. 보일 것이 없으면 스티커 화면 요소를 숨긴다(지금의 이모지 자리표시도 사라진다) |
| DEC-320 | 팩 선택은 "고르는 창에 보일 팩"을 여러 개 고르는 것이다. 기본은 모두 켬. `theme-sticker` 설정에 끈 팩만 적어, 새 팩은 저절로 켜진다. 누르는 즉시 저장한다(테마의 '적용하기'와 따로) |
| DEC-321 | 관리자 콘텐츠의 '스티커팩'은 메모 항목으로 남기고 팩 노출과 잇지 않는다. 안내 문구만 고친다 |

그 밖의 작업자 판단

- 다이어리 목록 카드에도 48px로 보인다.
- 좁은 화면에서도 한 줄을 지키도록 칸이 함께 줄어든다(최대 96px).
- 빼는 동작은 고르는 창에서 한다. 본문 줄의 그림은 누르는 대상이 아니다.
- 목록의 `retired: true` 스티커는 고르는 창에 새로 나오지 않고, 이미 붙인 다이어리에는 계속 보인다.

## 5. 그림 규격

원본 규격서는 저장소에 없으므로 구현에 필요한 내용을 여기에 옮긴다. 이 절이 기준이다.

### 5.1 파일 배치

```text
frontend/src/assets/stickers/
  manifest.json
  CREDITS.md
  basic/mood-good.svg
  animal/bear-study.svg
  plant/sprout.svg
```

```json
{
  "version": 1,
  "packs": [
    { "id": "basic", "nameKo": "기본", "nameEn": "Basic",
      "stickers": [{ "id": "mood-good", "nameKo": "좋음", "nameEn": "Good" }] }
  ]
}
```

- 파일 경로는 `<팩 id>/<스티커 id>.svg`다. 벡터로 만들 수 없으면 같은 이름의 `.png`를 쓴다. 둘 다 있으면 SVG를 쓴다.
- id는 영문 소문자·숫자·`-`만, 40자까지. **한 번 정하면 바꾸거나 다시 쓰지 않는다.** 그림은 같은 id로 덮어 고치고, 뺄 때는 `retired: true`를 적고 파일은 남긴다.
- `nameKo`·`nameEn`은 화면 낭독기가 읽는 이름이다. 10자 안팎.

### 5.2 구성(팩 3개, 12개씩)

`basic`만 먼저 있어도 켜진다. 팩 안의 일부만 있어도 그 스티커는 보인다.

| 팩 | id | 이름(한/영) |
| --- | --- | --- |
| basic(기본/Basic) | `mood-good` `mood-calm` `mood-tired` `mood-upset` `mood-proud` | 좋음/Good, 평온/Calm, 피곤/Tired, 속상함/Upset, 뿌듯함/Proud |
| basic | `focus` `done` `rest` `study` `exercise` `meal` `sleep` | 집중/Focus, 해냄/Done, 휴식/Rest, 공부/Study, 운동/Exercise, 식사/Meal, 잠/Sleep |
| animal(동물/Animals) | `bear-study` `bear-exercise` `bear-rest` `bear-cheer` | 곰 공부/Bear study, 곰 운동/Bear workout, 곰 휴식/Bear rest, 곰 축하/Bear cheer |
| animal | `rabbit-…` 4개, `chick-…` 4개(같은 장면) | 토끼/Rabbit, 병아리/Chick를 같은 방식으로 |
| plant(식물/Plants) | `sprout` `leaf` `clover` `pot` `bud` `flower` | 새싹/Sprout, 잎/Leaf, 네잎클로버/Clover, 화분/Pot, 꽃봉오리/Bud, 꽃/Flower |
| plant | `sunflower` `tree` `cactus` `maple` `fruit` `watering-can` | 해바라기/Sunflower, 나무/Tree, 선인장/Cactus, 단풍잎/Maple, 열매/Fruit, 물뿌리개/Watering can |

`mood-*` 5개는 다이어리 기분 값 `good`·`calm`·`tired`·`upset`·`proud`와 뜻이 짝이다.

### 5.3 그림

| 항목 | 값 |
| --- | --- |
| 형식 | SVG, 스티커 하나에 파일 하나, `viewBox="0 0 128 128"`, 투명 바탕 |
| 여백 | 사방 8. 흰 테두리까지 가운데 112×112 안 |
| 외곽선 | `#18191A`, 굵기 5 |
| 바깥 테두리 | `#FFFFFF`, 굵기 6 |
| 가장 가는 선·틈 | 5 이상 |
| 크기 | SVG 15KB 이하. PNG는 512×512 투명, 100KB 이하 |
| 색 | 팩마다 채움색 6가지 이하(흰색·먹색 제외), 불투명 단색. 신호색 `#B8430C`와 비슷한 주황빨강 금지 |

- SVG에 넣지 않는 것: `<text>`와 글자 그림, `<image>`, `<script>`, `on*` 속성, `<foreignObject>`, 바깥 주소 참조, `<style>`, `class`, `id`, 그라디언트, 그림자·필터, 애니메이션.
- 흑백으로도, 32px로 줄여도 서로 구별돼야 한다. `#FFFFFF`·`#FDFCFF`·`#1A1B1A` 바탕에서 윤곽이 보여야 한다. 테마가 바뀌어도 그림은 그대로다.

### 5.4 권리

- 직접 만든 그림이거나, 상업 이용과 앱 포함 배포를 허용하는 라이선스여야 한다.
- 저장소가 공개라 원본을 공개 저장소에 올려도 되는 라이선스인지 확인한다.
- 다른 회사의 캐릭터·로고·이모지 그림을 베끼지 않는다. AI로 만들었으면 그 도구 약관의 상업 이용을 확인한다.
- `CREDITS.md`에 만든 사람, 라이선스, 쓴 도구를 적는다.

### 5.5 읽는 코드

```js
// FE/features/diary/stickerAssets.js
const files = import.meta.glob('../../assets/stickers/*/*.{svg,png}', { eager: true, query: '?url', import: 'default' })
const manifest = import.meta.glob('../../assets/stickers/manifest.json', { eager: true, import: 'default' })
export const catalog = buildCatalog(Object.values(manifest)[0], files)
```

`buildCatalog`(순수 함수, `stickerCatalog.mjs`)는 목록 순서를 지키고, 파일이 없는 스티커와 남은 스티커가 없는 팩을 뺀다. 목록이 없거나 모양이 다르면 빈 배열이다. 그림은 항상 `<img>`로만 그린다(SVG를 DOM에 넣지 않는다). 작은 파일이 `data:` 주소로 들어가도 지금 CSP의 `img-src`가 허용한다(`infra/deploy/nginx.conf:96`, `frontend/vite.config.js:18`).

## 6. 화면

### 6.1 다이어리 작성

```
넓은 화면                                   390 / 320px
[내용 본문                        ]         [본문            ]
[그림][그림][그림]  [스티커 2/5]            [▪][▪][▪][▪][▪]
[사진 줄 (photo-trash 설계)]                [스티커 5/5]
태그 …                                      [사진 줄]
```

- 위치: 본문 바로 아래, 사진 줄 위.
- 스티커 줄은 `grid-template-columns: repeat(5, minmax(0, calc(var(--sp-48) * 2)))`, 간격 `var(--sp-8)`. 320px에서도 한 줄이다.
- 버튼은 `TbButton`(secondary) "스티커" + `2/5`. 누름 영역 `--hit-min`.
- 스티커 영역은 **카탈로그에 그림이 있거나 이 다이어리에 붙인 값이 있을 때**만 보인다.

### 6.2 고르는 창(`TbModal`, 제목 "스티커 붙이기")

```
붙인 스티커 2/5
[●][●]
기본
[▪][▪][▪][▪][▪]        칸 56px, 그림 48px, 자동 줄바꿈
동물
…
                                   [닫기]
```

- 모든 칸은 `aria-pressed` 버튼이다. 고른 칸은 2px 잉크 테두리와 체크로 알린다(색만 쓰지 않는다).
- '붙인 스티커' 구역에서 누르면 뺀다. 끈 팩·`retired`·그림 없는 값도 여기서 뺄 수 있다. 그림 없는 값은 "표시할 수 없는 스티커" 글자 칸이다.
- 5개가 차면 나머지는 `aria-disabled="true"`(포커스는 유지)이고 `role="status"`로 "5개까지 붙일 수 있어요."를 알린다.
- 누르면 바로 작성 중인 글에 반영한다. 저장은 다이어리의 "저장하기"다.
- 키보드: Tab으로 이동, Enter·Space로 토글, Esc로 닫고 연 버튼으로 돌아간다(`TbModal`의 동작을 쓴다. 구현 때 확인).

| 상태 | 동작 |
| --- | --- |
| 그림 없음, 붙인 값 없음 | 영역 없음 |
| 그림 없음·빠짐, 붙인 값 있음 | 줄에 "표시할 수 없는 스티커 N개", 버튼은 보임 |
| 그림 읽기 실패 | `<img>`의 `alt` 이름이 보인다 |
| 팩을 모두 끔 | 창에 "켜 둔 스티커 팩이 없어요. 설정 > 화면 테마에서 켤 수 있어요." |
| 팩 설정을 읽는 중·실패 | 창에는 모든 팩을 보인다(글쓰기를 막지 않는다) |
| 비로그인 | 다른 다이어리 값처럼 이 브라우저에 저장, 기존 `StorageNote` 그대로 |
| 저장 중·오류·충돌 | 기존 `SaveStatus`·`ConflictCompare`. 충돌 비교에 '스티커' 행(이름 나열)을 더한다 |

`stickers`는 `isDirty`·저장한 값·불러오기·`useLatest`에 함께 넣는다. 그러면 떠날 때 묻는 동작은 그대로 적용된다.

저장 요청의 `stickers`는 지금 값이나 `base`(연 때의 다이어리)에 하나라도 있을 때만 넣는다. 모두 뗐으면 `[]`를 보낸다. 둘 다 비면 키를 넣지 않아, 스티커를 안 쓰는 글은 지금과 같은 요청이 된다. 저장 기준(`saved`)에는 요청에 넣었는지와 상관없이 빈 배열까지 담아, 저장 직후 '바뀜'으로 남지 않게 한다.

### 6.3 다이어리 목록

본문 아래에 48px 그림 한 줄. 그림이 있는 값만 그리고, 없으면 아무것도 그리지 않는다.

### 6.4 설정 > 화면 테마

```
다이어리 스티커 팩
고르는 창에 보일 팩을 골라요.
[✓] 기본   [▫][▫][▫]
[✓] 동물   [▫][▫][▫]          32px 그림 3개. 390px 이하에서는 세로로 쌓는다
```

- 그림이 있는 팩만 보인다. 팩이 하나도 없으면 제목까지 구역 전체를 숨긴다.
- 체크박스(라벨 전체가 누름 영역). `option-selected` 클래스는 쓰지 않는다(테마 모드 카드 시험이 개수를 센다).
- 누르면 바로 저장한다. 저장 중에는 모든 체크박스를 잠근다. 실패하면 이전 값으로 되돌리고 `role="alert"`로 알린다. 409는 다시 읽고 알린다.
- 로그인: 처음 읽기 전에는 잠그고 "불러오는 중이에요.", 실패하면 "다시 시도".
- 비로그인: `localStorage`의 `timebar.sticker.hidden-packs`. 읽기 실패·깨진 값은 모두 켬.
- 계정이 바뀌면 상태를 비우고 늦게 온 응답은 버린다.
- '기본값으로 복원'·'적용하기'는 테마에만 적용되고 팩 선택은 건드리지 않는다.

### 6.5 문구

| 한국어 | English |
| --- | --- |
| 스티커 | Stickers |
| 스티커 붙이기 | Add stickers |
| 붙인 스티커 | Stickers on this entry |
| 5개까지 붙일 수 있어요. | You can add up to 5. |
| 표시할 수 없는 스티커 | Sticker not available |
| 표시할 수 없는 스티커 {n}개 | Stickers not available: {n} |
| 켜 둔 스티커 팩이 없어요. 설정 > 화면 테마에서 켤 수 있어요. | No sticker packs are on. Turn them on in Settings > Theme. |
| 고르는 창에 보일 팩을 골라요. | Choose which packs appear in the picker. |
| 스티커 팩 설정을 저장하지 못했어요. 다시 시도해 주세요. | Couldn't save your sticker packs. Try again. |
| 스티커 팩 설정을 불러오지 못했어요. | Couldn't load your sticker packs. |

"닫기"·"다시 시도"·"불러오는 중이에요."·"다이어리 스티커 팩"은 있는 번역을 쓰고, 없으면 더한다. 스티커·팩 이름은 `tr`이 아니라 `bodyLocale`에 따라 `nameKo`·`nameEn`을 쓴다.

### 6.6 관리자 콘텐츠 화면 문구

- `AdminContentView.vue:103`의 스티커팩 문장: "스티커 그림은 앱과 함께 배포해요. 여기의 스티커팩 항목은 메모로만 저장되고 사용자에게 보이지 않아요."
- `:139`의 괄호 문장: "로그인한 사용자에게 보여요. 스티커팩은 메모라서 보이지 않아요"
- 머리 주석(`:3`)과 `publicContent.mjs:2`, `contentClient.mjs:3` 주석을 맞춘다. 영어 사전(`dictionary.mjs:3157,3170`)을 함께 고친다.

## 7. API

새 경로는 없다.

### 7.1 다이어리

`POST /api/diaries`, `PUT /api/diaries/{id}`, `POST /api/diary/{date}`의 본문에 `stickers`를 더한다.

| 항목 | 규칙 |
| --- | --- |
| 형식 | 문자열 배열, 5개까지, 중복 없음 |
| 각 값 | `^[a-z0-9-]{1,40}/[a-z0-9-]{1,40}$` |
| 없음·`null` | 생성: 필드 없이 저장. 수정: 이전 값 유지 |
| `[]` | 모두 뗌. 저장 본문에 `stickers` 키를 두지 않는다 |
| 오류 | 400(기존 입력 오류 코드), "스티커는 5개까지 붙일 수 있어요." / "스티커 값을 확인해주세요." |

- 서버는 그림 목록을 모른다. 형식만 확인해 파일 추가에 서버 변경이 필요 없게 한다.
- 이전 값 유지는 스티커를 모르는 이전 판 앱이 글을 고쳐도 스티커가 지워지지 않게 하려는 것이다. `RecordService.update`와 `saveDate`에서 다이어리일 때 행을 잠그고 읽어 채운다. '없음'과 `[]`는 검사(`FeatureInput.validate`) 전의 요청 본문으로 가린다. 검사가 `[]`·`null`의 키를 빼기 때문이다.
- 권한·404, `version` 충돌 409, 생성의 `Idempotency-Key`는 기존 동작 그대로다.

### 7.2 팩 설정

`GET/POST /api/settings/theme-sticker`, 본문 `{ value: { hiddenPacks: ["animal"] }, version? }`.

- `value`는 객체. `hiddenPacks`가 있으면 배열 20개까지, 각 값은 id 형식. 아니면 400.
- 저장은 `readForSave`(`FE/features/start/startAccount.mjs`)로 읽어 다른 값을 지키고 `version`과 함께 보낸다(`themeAccount.mjs`와 같은 방식).

## 8. 저장·개인정보

| 항목 | 내용 |
| --- | --- |
| 표·Flyway | 없음. 다이어리 기록 본문과 `SETTING` 기록 `theme-sticker` |
| 보관·휴지통 | 다이어리를 따른다. 휴지통에 담는 본문에 포함되어 복원하면 돌아온다 |
| 계정 삭제 | 기존 기록 삭제에 포함. `AccountPurge` 변경 없음 |
| 데이터 내려받기 | 기존 기록 내려받기에 포함 |
| 직접 백업 | 다이어리의 `stickers`는 들어가고 복원 때 같은 검사를 거친다. 팩 설정은 지금처럼 설정 제외 대상이다. 범위 변경 없음 |
| 개인정보 문구 | 변경 없음(다이어리 내용과 화면 설정에 속한다). 처리방침 판을 올리지 않는다 |

## 9. 구현 범위와 확인

### 9.1 고칠 파일

| 파일 | 내용 |
| --- | --- |
| `J/feature/FeatureType.java` | DIARY에 `stickers` |
| `J/feature/FeatureInput.java` | `ARRAYS`에 더하고 개수·형식·중복 검사, `[]`·`null`이면 키 제거 |
| `J/records/RecordService.java` | 다이어리 이전 값 유지 |
| `J/operations/SettingsService.java` | `theme-sticker` 검사 |
| `FE/features/records/featureKinds.mjs` | `diaryKind.fields`에 `stickers` |
| `FE/features/diary/stickerCatalog.mjs`(새) | `buildCatalog`, 토글(5개), 이름 고르기, 끈 팩 값 정리 |
| `FE/features/diary/stickerAssets.js`(새) | 5.5 |
| `FE/features/diary/stickerPackSettings.mjs`(새) | 7.2 읽기·저장, 비로그인 저장 |
| `FE/components/StickerRow.vue`, `StickerPicker.vue`(새) | 카탈로그는 속성으로 받는다(시험용 목록을 넣을 수 있게) |
| `FE/views/diary/DiaryEntryView.vue`, `DiaryListView.vue` | 6.1~6.3 |
| `FE/views/settings/SettingsThemeView.vue`, `FE/styles.css:610-613` | 6.4. 이모지 자리표시와 `span` 규칙 제거 |
| `FE/views/admin/AdminContentView.vue`, `FE/features/i18n/dictionary.mjs` | 6.5·6.6 |
| `frontend/scripts/frontend-api-contract.mjs:106`, `docs/api/frontend-backend-2026-10-10/README.md` | `stickers` 배열(5개)과 `theme-sticker` 값 규칙, 생성 명세 갱신 |

이 설계만 구현할 때 `assets/stickers/` 폴더는 만들지 않아도 된다. glob은 없는 폴더에서 빈 결과를 낸다.

### 9.2 시험

깨질 기존 시험: 없을 것으로 본다(실행해 확인하지 않음). `admin-content.test.mjs:33`은 "사용자에게 보이지 않아요" 문장을 찾으므로 6.6 문구가 그 표현을 지킨다. `settings-groups.test.mjs`의 테마 시험은 새 CSS가 토큰만 쓰면 통과한다.

새 시험

- `frontend/tests/sticker-catalog.test.mjs`: 목록 없음 → 빈 배열, 파일 없는 스티커·빈 팩 제외, SVG 우선, `retired`, 6번째 토글 거부, 끈 팩 값 정리.
- `frontend/tests/sticker-assets.test.mjs`: 폴더가 없으면 통과. 있으면 목록과 파일이 맞는지, id 형식, `viewBox`, 5.3의 금지 요소, 크기 상한, `CREDITS.md` 존재를 확인한다.
- 화면: 스티커를 쓴 적 없는 글의 저장 요청에는 `stickers` 키가 없고, 모두 뗀 저장은 `[]`를 보낸다.
- 화면(SSR): 시험용 목록으로 고르는 창·줄 그리기, 빈 카탈로그에서 다이어리·설정에 스티커 요소 없음.
- 백엔드: 5개 저장, 6개·형식 오류·중복 400, `stickers` 없는 수정은 유지, `[]`는 제거하고 저장 본문에 키 없음, 백업 복원, `theme-sticker` 형식 400.

### 9.3 수용 기준

1. 그림 파일이 없는 빌드에서 다이어리 작성·목록·테마 설정에 스티커 단추·구역·깨진 그림이 없다.
2. `manifest.json`과 `basic` SVG를 넣고 다시 빌드하면 코드 수정 없이 단추와 설정 구역이 나타난다.
3. 스티커 3개를 붙여 저장하면 다른 기기에서 같은 순서로 보인다.
4. 여섯 번째는 붙지 않고 안내가 보인다.
5. 팩을 끄면 고르는 창에서 빠지고, 이미 붙인 다이어리에는 계속 보인다.
6. `stickers`를 보내지 않는 수정 뒤에도 스티커가 남는다.
7. 플래너·달력·채팅 화면은 달라지지 않는다.
8. 320px에서 가로 넘침이 없고, 키보드만으로 붙이고 뺄 수 있다.

### 9.4 배포·되돌리기

- 배포: 서버 먼저, 그다음 화면. 반대로 하면 이전 서버가 `stickers` 필드를 거부해 다이어리 저장이 실패한다.
- 되돌리기: 화면만 되돌린다. 이때 `diaryKind.fields`의 `stickers`는 남기고 UI만 숨긴다. 비로그인 로컬 기록을 계정으로 옮길 때 스티커를 잃지 않기 위해서다. 서버를 그대로 두면 저장한 스티커가 지켜진다.
- 서버를 되돌리면 새 앱(이미 설치한 데스크톱·휴대폰 포함)은 스티커가 든 다이어리를 저장하지 못한다. 또 이전 화면에서 고친 다이어리의 스티커가 빠지고, 스티커가 든 백업 파일은 이전 서버에서 복원되지 않는다.

## 10. 남은 확인

- **그림 마련(사용자만 정할 수 있음):** 직접 제작, 라이선스 그림 구매·수집, AI 생성 중 무엇으로 할지. 추천은 직접 제작이나 AI 생성으로 `basic` 12개를 먼저 넣는 것이다. 공개 저장소 게시 가능 여부를 함께 확인한다.
- 그림이 없는 동안에는 스티커 기능이 화면에 보이지 않는다. 녹화에 넣으려면 그 전에 `basic` 그림이 있어야 한다.
- `TbModal`의 포커스 복귀, `import.meta.glob`이 시험용 SSR 로더(`frontend/tests/helpers/ssr.mjs`)에서 빈 결과를 내는지는 구현 때 확인한다.

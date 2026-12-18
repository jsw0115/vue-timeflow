// Timebar Diary 재설계 시안 Figma 플러그인. 재설계 토큰(DTCG)과 화면 명세(JSON)로 변수·스타일·컴포넌트·웹/iOS/Android 화면을 그린다.
// TOKENS_SRC·SCREENS는 docs/ui-redesign/figma/generate.mjs가 아래 표시 구간에 넣는다. 이 파일의 다른 부분이 렌더러다.
// docs/design/figma/plugin/code.js(기존 포레스트 목업 도구)의 렌더러를 바탕으로 했다. 두 도구는 이름 접두가 달라 같은 파일에서 서로 덮어쓰지 않는다.
// Figma 플러그인 실행 환경 호환을 위해 옵셔널 체이닝·널 병합·객체 전개를 쓰지 않는다.

/* @generated-data:start — generate.mjs가 덮어쓴다. 직접 고치지 않는다. */
const TOKENS_SRC = {"$description":"Timebar Diary 재설계 디자인 토큰(W3C Design Tokens 형식, $type/$value). 상태: 2단계 설계 제안, 채택 전. 기준은 설계 핵심 결정(2026-12-18, 변경 절 포함)과 docs/ui-redesign/DESIGN_SYSTEM.md다. 맨 위 키는 Tokens Studio식 토큰 세트다. light·dark·high-contrast는 같은 경로를 가진 모드별 세트이고, 나머지는 모드와 무관한 세트다. 세트 안 경로가 곧 토큰 이름이다. 설계 핵심 값에 없고 DESIGN_SYSTEM.md가 정한 값은 '추가 정의(DESIGN_SYSTEM …)', 두 곳 모두에 없어 이 파일에서 정한 값은 '추가 정의(제안)'으로 적었다. 참조 문법({...})은 도구마다 세트 이름을 경로에 넣는지가 달라 쓰지 않고 값을 직접 적었다.","$metadata":{"tokenSetOrder":["light","dark","high-contrast","dimension","typography","shadow","motion","state","grid"],"status":"2단계 설계 제안, 채택 전","date":"2026-12-18","sources":["설계 핵심 결정(2026-12-18) + 변경 절","docs/ui-redesign/DESIGN_SYSTEM.md","docs/ui-redesign/COMPONENT_SPECIFICATION.md"],"modeLabels":{"light":"라이트","dark":"다크","high-contrast":"고대비"},"webPrefixes":{"color":"--c-","category":"--c-cat-","spacing":"--sp-","radius":"--r-","typography":"--t-","duration":"--dur-","easing":"--ease-","z":"--z-"}},"$themes":[{"id":"light","name":"라이트","selectedTokenSets":{"light":"enabled","dimension":"source","typography":"source","shadow":"source","motion":"source","state":"source","grid":"source"}},{"id":"dark","name":"다크","selectedTokenSets":{"dark":"enabled","dimension":"source","typography":"source","shadow":"source","motion":"source","state":"source","grid":"source"}},{"id":"high-contrast","name":"고대비","selectedTokenSets":{"high-contrast":"enabled","dimension":"source","typography":"source","shadow":"source","motion":"source","state":"source","grid":"source"}}],"light":{"color":{"canvas":{"$type":"color","$value":"#F7F7F6","$description":"앱 배경"},"surface":{"$type":"color","$value":"#FFFFFF","$description":"목록 그룹·입력·시트·모달"},"surface-sunken":{"$type":"color","$value":"#EFEFED","$description":"사이드바·구획·세그먼트 트랙"},"surface-raised":{"$type":"color","$value":"#FFFFFF","$description":"팝오버·시트 표면. 라이트는 surface와 같고 그림자로 띄운다. 추가 정의(제안)"},"line":{"$type":"color","$value":"#E4E4E1","$description":"장식 구분선(의미 없는 선)"},"line-strong":{"$type":"color","$value":"#7A7C78","$description":"입력 외곽선·조작 경계. surface 4.22"},"ink":{"$type":"color","$value":"#18191A","$description":"제목·본문·주 버튼 채움·Actual 채움·포커스 링. canvas 16.42"},"ink-2":{"$type":"color","$value":"#2E302D","$description":"보조 본문, 주 버튼 hover"},"muted":{"$type":"color","$value":"#5E605C","$description":"캡션·메타. canvas 5.93, sunken 5.52"},"plan":{"$type":"color","$value":"#8A8C88","$description":"Plan 점선 윤곽(dash 4/3). surface 3.39"},"plan-fill":{"$type":"color","$value":"#F1F1EF","$description":"Plan 블록 옅은 채움(선택)"},"signal":{"$type":"color","$value":"#B8430C","$description":"지금선·기록 버튼·기록 중 상태만. 흰 글자 5.46, canvas 5.09"},"signal-hover":{"$type":"color","$value":"#9E3807","$description":"기록 버튼 hover"},"signal-tint":{"$type":"color","$value":"#FBEDE6","$description":"기록 중 행 배경"},"on-ink":{"$type":"color","$value":"#FFFFFF","$description":"잉크 채움 위 글자"},"on-signal":{"$type":"color","$value":"#FFFFFF","$description":"신호색 채움 위 글자. 5.46"},"on-danger":{"$type":"color","$value":"#FFFFFF","$description":"destructive 버튼 글자(COMPONENT_SPECIFICATION 3-1의 '흰색'). 추가 정의(제안)"},"success":{"$type":"color","$value":"#1F7A4D","$description":"저장 완료. 5.32"},"warning":{"$type":"color","$value":"#8A5A00","$description":"주의. 5.93"},"danger":{"$type":"color","$value":"#A3123F","$description":"오류·위험(신호색과 다른 장미빛 크림슨). 7.73. 늘 아이콘+글자와 함께, 신호색 요소 바로 옆에 두지 않는다"},"info":{"$type":"color","$value":"#2456A6","$description":"정보·시연 표시. 7.10"},"disabled-fg":{"$type":"color","$value":"#5E605C","$description":"= muted. 투명도로 흐리게 하지 않는다. 추가 정의(DESIGN_SYSTEM 2-2)"},"disabled-bg":{"$type":"color","$value":"#EFEFED","$description":"= surface-sunken. 추가 정의(DESIGN_SYSTEM 2-2)"},"scrim":{"$type":"color","$value":"#11121166","$description":"모달·시트 뒤 막 rgba(17,18,17,.40). 추가 정의(DESIGN_SYSTEM 2-2)"}},"category":{"slate":{"$type":"color","$value":"#4A6274","$description":"사용자 카테고리 색. 작은 칩·눈금 표식·블록 왼쪽 4px 막대에만, 늘 이름과 함께"},"sage":{"$type":"color","$value":"#4F7A62"},"ochre":{"$type":"color","$value":"#8A6A3C"},"rose":{"$type":"color","$value":"#9E5470"},"violet":{"$type":"color","$value":"#62559A"},"teal":{"$type":"color","$value":"#2F7672"}},"stroke":{"hairline":{"$type":"dimension","$value":"1px","$description":"장식선·조작 경계"},"plan":{"$type":"dimension","$value":"1.5px","$description":"Plan 점선 두께(dash 4/3)"},"focus":{"$type":"dimension","$value":"2px","$description":"포커스 링. 바깥 간격 2px"},"now-halo":{"$type":"dimension","$value":"1px","$description":"지금선이 Actual 채움을 지날 때 양옆 canvas색 띠. 모든 모드 같은 규칙(설계 핵심 결정 변경 절)"}}},"dark":{"color":{"canvas":{"$type":"color","$value":"#111211"},"surface":{"$type":"color","$value":"#1A1B1A"},"surface-sunken":{"$type":"color","$value":"#0B0C0B"},"surface-raised":{"$type":"color","$value":"#222321","$description":"다크에서 그림자 대신 쓰는 팝오버·시트 표면. 추가 정의(DESIGN_SYSTEM 2-3)"},"line":{"$type":"color","$value":"#2A2C2A"},"line-strong":{"$type":"color","$value":"#7E817C","$description":"surface 4.37"},"ink":{"$type":"color","$value":"#F2F2EF","$description":"16.74. 다크에서는 Actual 채움도 밝은 잉크"},"ink-2":{"$type":"color","$value":"#D6D7D2","$description":"추가 정의(DESIGN_SYSTEM 2-3)"},"muted":{"$type":"color","$value":"#A3A59F","$description":"7.55"},"plan":{"$type":"color","$value":"#8A8C88","$description":"5.53"},"plan-fill":{"$type":"color","$value":"#222321","$description":"추가 정의(DESIGN_SYSTEM 2-3)"},"signal":{"$type":"color","$value":"#FF7A45","$description":"7.26, 위 글자는 #111211. Actual 채움(ink)과 2.31이라 지금선이 Actual을 지날 때 양옆 1px canvas 띠 + 둥근 머리 + 시각 라벨(설계 핵심 결정 변경 절)"},"signal-hover":{"$type":"color","$value":"#FF9467","$description":"추가 정의(DESIGN_SYSTEM 2-3)"},"signal-tint":{"$type":"color","$value":"#2A1A12","$description":"추가 정의(DESIGN_SYSTEM 2-3)"},"on-ink":{"$type":"color","$value":"#111211","$description":"추가 정의(DESIGN_SYSTEM 2-3)"},"on-signal":{"$type":"color","$value":"#111211"},"on-danger":{"$type":"color","$value":"#111211","$description":"= canvas(COMPONENT_SPECIFICATION 3-1). 추가 정의(제안)"},"success":{"$type":"color","$value":"#4FC28A"},"warning":{"$type":"color","$value":"#E0A040"},"danger":{"$type":"color","$value":"#FFB3C6","$description":"설계 핵심 결정 변경 절(2026-12-18): #FF6B8A → #FFB3C6. 이전 값은 signal과 1.05:1로 구분되지 않았다"},"info":{"$type":"color","$value":"#7AA7F0"},"disabled-fg":{"$type":"color","$value":"#A3A59F","$description":"= muted. 추가 정의(DESIGN_SYSTEM 2-2 규칙을 다크에 적용)"},"disabled-bg":{"$type":"color","$value":"#0B0C0B","$description":"= surface-sunken. 추가 정의(DESIGN_SYSTEM 2-2 규칙을 다크에 적용)"},"scrim":{"$type":"color","$value":"#00000099","$description":"rgba(0,0,0,.60). 추가 정의(DESIGN_SYSTEM 2-3)"}},"category":{"slate":{"$type":"color","$value":"#8FA7BA","$description":"다크 보정값. 추가 정의(DESIGN_SYSTEM 2-7)"},"sage":{"$type":"color","$value":"#8DB89F","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"ochre":{"$type":"color","$value":"#C9A673","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"rose":{"$type":"color","$value":"#D696AE","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"violet":{"$type":"color","$value":"#A99DDB","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"teal":{"$type":"color","$value":"#7BBDB8","$description":"추가 정의(DESIGN_SYSTEM 2-7)"}},"stroke":{"hairline":{"$type":"dimension","$value":"1px"},"plan":{"$type":"dimension","$value":"1.5px"},"focus":{"$type":"dimension","$value":"2px"},"now-halo":{"$type":"dimension","$value":"1px"}}},"high-contrast":{"color":{"canvas":{"$type":"color","$value":"#FFFFFF"},"surface":{"$type":"color","$value":"#FFFFFF"},"surface-sunken":{"$type":"color","$value":"#EBEBEB","$description":"추가 정의(DESIGN_SYSTEM 2-4)"},"surface-raised":{"$type":"color","$value":"#FFFFFF","$description":"추가 정의(제안)"},"line":{"$type":"color","$value":"#000000","$description":"장식선도 검정 1px"},"line-strong":{"$type":"color","$value":"#000000"},"ink":{"$type":"color","$value":"#000000"},"ink-2":{"$type":"color","$value":"#000000","$description":"추가 정의(제안)"},"muted":{"$type":"color","$value":"#3A3A3A"},"plan":{"$type":"color","$value":"#000000","$description":"2px dashed"},"plan-fill":{"$type":"color","$value":"#FFFFFF","$description":"추가 정의(제안). 고대비는 Plan 채움 없이 검정 점선만"},"signal":{"$type":"color","$value":"#B23C00","$description":"5.93. 7:1 미만이라 글자보다 면·선으로 쓰고 글자에는 ink를 쓴다"},"signal-hover":{"$type":"color","$value":"#8F3000","$description":"추가 정의(제안)"},"signal-tint":{"$type":"color","$value":"#FFEDE3","$description":"추가 정의(제안)"},"on-ink":{"$type":"color","$value":"#FFFFFF","$description":"추가 정의(제안)"},"on-signal":{"$type":"color","$value":"#FFFFFF","$description":"추가 정의(제안)"},"on-danger":{"$type":"color","$value":"#FFFFFF","$description":"추가 정의(제안)"},"success":{"$type":"color","$value":"#0A5C34","$description":"추가 정의(DESIGN_SYSTEM 2-4)"},"warning":{"$type":"color","$value":"#6B4500","$description":"추가 정의(DESIGN_SYSTEM 2-4)"},"danger":{"$type":"color","$value":"#8A0F33","$description":"추가 정의(DESIGN_SYSTEM 2-4)"},"info":{"$type":"color","$value":"#0A3F8F","$description":"추가 정의(DESIGN_SYSTEM 2-4)"},"disabled-fg":{"$type":"color","$value":"#3A3A3A","$description":"= muted. 추가 정의(DESIGN_SYSTEM 2-2 규칙을 고대비에 적용)"},"disabled-bg":{"$type":"color","$value":"#EBEBEB","$description":"= surface-sunken. 추가 정의(DESIGN_SYSTEM 2-2 규칙을 고대비에 적용)"},"scrim":{"$type":"color","$value":"#00000099","$description":"추가 정의(제안)"}},"category":{"slate":{"$type":"color","$value":"#4A6274","$description":"라이트 값 + 1px 검정 테두리. 추가 정의(DESIGN_SYSTEM 2-7)"},"sage":{"$type":"color","$value":"#4F7A62","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"ochre":{"$type":"color","$value":"#8A6A3C","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"rose":{"$type":"color","$value":"#9E5470","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"violet":{"$type":"color","$value":"#62559A","$description":"추가 정의(DESIGN_SYSTEM 2-7)"},"teal":{"$type":"color","$value":"#2F7672","$description":"추가 정의(DESIGN_SYSTEM 2-7)"}},"stroke":{"hairline":{"$type":"dimension","$value":"1px"},"plan":{"$type":"dimension","$value":"2px","$description":"고대비 Plan 점선 2px"},"focus":{"$type":"dimension","$value":"3px","$description":"고대비 포커스 3px"},"now-halo":{"$type":"dimension","$value":"1px"}}},"dimension":{"spacing":{"sp-0":{"$type":"dimension","$value":"0px"},"sp-2":{"$type":"dimension","$value":"2px"},"sp-4":{"$type":"dimension","$value":"4px"},"sp-8":{"$type":"dimension","$value":"8px","$description":"터치 타깃 사이 최소 간격"},"sp-12":{"$type":"dimension","$value":"12px"},"sp-16":{"$type":"dimension","$value":"16px","$description":"compact 화면 여백, 목록 그룹 안쪽"},"sp-20":{"$type":"dimension","$value":"20px"},"sp-24":{"$type":"dimension","$value":"24px","$description":"medium 화면 여백, compact 섹션 간격"},"sp-32":{"$type":"dimension","$value":"32px","$description":"섹션 간격, expanded 화면 여백"},"sp-40":{"$type":"dimension","$value":"40px","$description":"large 화면 여백"},"sp-48":{"$type":"dimension","$value":"48px"},"sp-64":{"$type":"dimension","$value":"64px"}},"density":{"$description":"의미 간격 토큰. 밀도 설정(data-density)은 --sp-N이 아니라 이 값만 바꾼다. 추가 정의(DESIGN_SYSTEM 4-3)","gap-section":{"$type":"dimension","$value":"32px","$description":"compact 창 24 · 밀도 compact 24 · roomy 40"},"pad-group":{"$type":"dimension","$value":"16px","$description":"expanded 이상 20 · 밀도 compact 12 · roomy 24"},"row-pad-y":{"$type":"dimension","$value":"12px","$description":"밀도 compact 8 · roomy 16"}},"radius":{"r-4":{"$type":"dimension","$value":"4px","$description":"칩·배지·눈금 라벨·타임라인 블록"},"r-6":{"$type":"dimension","$value":"6px","$description":"버튼·입력·세그먼트·탭"},"r-10":{"$type":"dimension","$value":"10px","$description":"목록 그룹·카드·팝오버·메뉴"},"r-16":{"$type":"dimension","$value":"16px","$description":"시트 위 모서리·모달"},"r-full":{"$type":"dimension","$value":"9999px","$description":"아바타·스위치·지금선 머리"}},"size":{"hit-min":{"$type":"dimension","$value":"44px","$description":"최소 터치 영역, 웹·iOS 44(설계 핵심 결정 변경 절). Android는 hit-min-android"},"hit-min-android":{"$type":"dimension","$value":"48px","$description":"Android 48dp(data-platform=android에서 --hit-min = 48)"},"target-gap":{"$type":"dimension","$value":"8px","$description":"터치 대상 사이 최소 간격(설계 핵심 결정 변경 절)"},"control-h":{"$type":"dimension","$value":"44px","$description":"버튼·입력 기본"},"control-h-dense":{"$type":"dimension","$value":"36px","$description":"데스크톱(pointer: fine + expanded 이상) 보조 버튼·탭만. 터치 기기 금지"},"row-h":{"$type":"dimension","$value":"56px"},"row-h-2line":{"$type":"dimension","$value":"72px"},"tabbar-h":{"$type":"dimension","$value":"56px","$description":"+ safe-area 아래"},"navbar-h-android":{"$type":"dimension","$value":"80px","$description":"M3 navigation bar 80dp"},"rail-w":{"$type":"dimension","$value":"72px"},"sidebar-w":{"$type":"dimension","$value":"240px"},"topbar-h-compact":{"$type":"dimension","$value":"56px"},"topbar-h":{"$type":"dimension","$value":"64px","$description":"medium 이상"},"icon-16":{"$type":"dimension","$value":"16px"},"icon-20":{"$type":"dimension","$value":"20px"},"icon-24":{"$type":"dimension","$value":"24px"},"hour-h":{"$type":"dimension","$value":"64px","$description":"타임라인 1시간 높이(15분 = 16px). 확대 단계 48·64·96"},"time-col-compact":{"$type":"dimension","$value":"48px"},"time-col":{"$type":"dimension","$value":"56px","$description":"medium 이상"}},"z":{"$description":"쌓임 순서. 추가 정의(DESIGN_SYSTEM 7)","sticky":{"$type":"number","$value":10},"nav":{"$type":"number","$value":20},"popover":{"$type":"number","$value":30},"sheet":{"$type":"number","$value":40},"modal":{"$type":"number","$value":50},"toast":{"$type":"number","$value":60}}},"typography":{"fontFamily":{"sans":{"$type":"fontFamily","$value":["Pretendard Variable","Pretendard","-apple-system","BlinkMacSystemFont","system-ui","sans-serif"],"$description":"Pretendard 하나(D5). JetBrains Mono 제거. Figma 플러그인 대체 순서: Pretendard → Noto Sans KR → Inter"}},"display":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"40px","fontWeight":700,"lineHeight":1.1,"letterSpacing":"-0.8px"},"$description":"오늘 화면 현재 시각·큰 수치. 탭형 숫자","$extensions":{"kr.timebar":{"lineHeightPx":44,"letterSpacingEm":-0.02,"tabularNums":true,"rem":2.5}}},"display-compact":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"32px","fontWeight":700,"lineHeight":1.125,"letterSpacing":"-0.64px"},"$description":"compact 창의 display. 추가 정의(DESIGN_SYSTEM 3-2)","$extensions":{"kr.timebar":{"lineHeightPx":36,"letterSpacingEm":-0.02,"tabularNums":true,"rem":2}}},"title-1":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"28px","fontWeight":700,"lineHeight":1.2857,"letterSpacing":"-0.42px"},"$description":"페이지 제목(iOS large title)","$extensions":{"kr.timebar":{"lineHeightPx":36,"letterSpacingEm":-0.015,"tabularNums":false,"rem":1.75}}},"title-1-compact":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"24px","fontWeight":700,"lineHeight":1.3333,"letterSpacing":"-0.36px"},"$description":"compact 창의 title-1. 추가 정의(DESIGN_SYSTEM 3-2)","$extensions":{"kr.timebar":{"lineHeightPx":32,"letterSpacingEm":-0.015,"tabularNums":false,"rem":1.5}}},"title-2":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"22px","fontWeight":650,"lineHeight":1.3636,"letterSpacing":"-0.22px"},"$description":"섹션 제목. 650은 가변 글꼴 축 값이고 Figma 정적 글꼴에서는 SemiBold(600)로 대신한다","$extensions":{"kr.timebar":{"lineHeightPx":30,"letterSpacingEm":-0.01,"tabularNums":false,"rem":1.375}}},"title-3":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"18px","fontWeight":600,"lineHeight":1.4444,"letterSpacing":"0px"},"$description":"목록 그룹·시트 제목","$extensions":{"kr.timebar":{"lineHeightPx":26,"letterSpacingEm":0,"tabularNums":false,"rem":1.125}}},"body":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"16px","fontWeight":400,"lineHeight":1.5,"letterSpacing":"0px"},"$description":"본문·입력. 모바일 입력은 16px 이상(iOS 확대 방지)","$extensions":{"kr.timebar":{"lineHeightPx":24,"letterSpacingEm":0,"tabularNums":false,"rem":1}}},"body-strong":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"16px","fontWeight":600,"lineHeight":1.5,"letterSpacing":"0px"},"$description":"버튼·강조","$extensions":{"kr.timebar":{"lineHeightPx":24,"letterSpacingEm":0,"tabularNums":false,"rem":1}}},"label":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"14px","fontWeight":500,"lineHeight":1.4286,"letterSpacing":"0px"},"$description":"보조 버튼(36px)·탭·메타","$extensions":{"kr.timebar":{"lineHeightPx":20,"letterSpacingEm":0,"tabularNums":false,"rem":0.875}}},"caption":{"$type":"typography","$value":{"fontFamily":"Pretendard Variable","fontSize":"12px","fontWeight":500,"lineHeight":1.3333,"letterSpacing":"0.12px"},"$description":"눈금 숫자·배지. 최소 크기, 본문 금지. 숫자는 탭형","$extensions":{"kr.timebar":{"lineHeightPx":16,"letterSpacingEm":0.01,"tabularNums":true,"rem":0.75}}},"numeric":{"$type":"other","$value":"font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1","$description":"시각(09:30)·기간(09:00–10:30)·경과 시간·날짜 숫자·D-Day·비율·눈금·배지 숫자에 켠다. 문장 속 숫자에는 쓰지 않는다. Figma 플러그인 API는 글자 노드의 OpenType 기능을 읽기 전용으로만 열어 두어 플러그인이 켤 수 없다. Figma에서는 글자 패널의 숫자 설정에서 고정폭(Tabular)을 손으로 켠다"}},"shadow":{"overlay":{"$type":"shadow","$value":{"color":"#1112111F","offsetX":"0px","offsetY":"8px","blur":"24px","spread":"0px"},"$description":"팝오버·메뉴·토스트. rgba(17,18,17,.12). 다크는 그림자 없이 surface-raised + 1px line-strong"},"modal":{"$type":"shadow","$value":{"color":"#1112112E","offsetX":"0px","offsetY":"16px","blur":"48px","spread":"0px"},"$description":"모달·바텀 시트. rgba(17,18,17,.18) + scrim. 다크는 그림자 없이 surface-raised + scrim. 카드에는 그림자 없음"}},"motion":{"duration":{"micro":{"$type":"duration","$value":"120ms","$description":"hover·pressed·체크"},"state":{"$type":"duration","$value":"200ms","$description":"탭 전환 cross-fade, 펼침, 실제로 정착"},"enter":{"$type":"duration","$value":"280ms","$description":"시트·모달·토스트 진입, 기록이 자라남"},"exit":{"$type":"duration","$value":"196ms","$description":"= enter × 0.7. 추가 정의(DESIGN_SYSTEM 10-1)"},"pulse":{"$type":"duration","$value":"2000ms","$description":"기록 중 지금선 머리 맥동 한 번(투명도만). 기록 시작 직후·화면 복귀 때 2회만(WCAG 2.2.2, 설계 핵심 결정 변경 절)"}},"easing":{"standard":{"$type":"cubicBezier","$value":[0.2,0,0,1]},"exit":{"$type":"cubicBezier","$value":[0.4,0,1,1]}}},"state":{"$description":"상호작용 덧칠. ink 색을 이 투명도로 덮는다. 위치·크기·그림자는 바꾸지 않는다. 추가 정의(DESIGN_SYSTEM 8)","hover-overlay":{"$type":"number","$value":0.06,"$description":"color-mix(in srgb, var(--c-ink) 6%, transparent)"},"pressed-overlay":{"$type":"number","$value":0.1,"$description":"ink 10%. iOS는 투명도 .7, Android는 물결 없이 상태 레이어만"}},"grid":{"compact":{"$description":"폭 < 600. 하단 탭 5","min-width":{"$type":"dimension","$value":"0px"},"columns":{"$type":"number","$value":4},"margin":{"$type":"dimension","$value":"16px"},"gutter":{"$type":"dimension","$value":"16px"}},"medium":{"$description":"폭 600–839. 내비게이션 레일 72px(아이콘+라벨)","min-width":{"$type":"dimension","$value":"600px"},"columns":{"$type":"number","$value":8},"margin":{"$type":"dimension","$value":"24px"},"gutter":{"$type":"dimension","$value":"16px"}},"expanded":{"$description":"폭 840–1199. 레일 + 목록·상세 2분할","min-width":{"$type":"dimension","$value":"840px"},"columns":{"$type":"number","$value":12},"margin":{"$type":"dimension","$value":"32px"},"gutter":{"$type":"dimension","$value":"24px"}},"large":{"$description":"폭 ≥ 1200. 고정 사이드바 240px, 본문 최대 1200(사이드바 제외)","min-width":{"$type":"dimension","$value":"1200px"},"columns":{"$type":"number","$value":12},"margin":{"$type":"dimension","$value":"40px"},"gutter":{"$type":"dimension","$value":"24px"},"content-max":{"$type":"dimension","$value":"1200px"}}}};
const SCREENS = {"$description":"Timebar Diary 재설계 시안 화면 명세(상태: 2단계 설계 제안, 채택 전). docs/design/figma/timebar-screens.json과 같은 형식(meta·templates·fragments·components·pages)이고 plugin/code.js가 읽어 그린다. 확장: (1) icons — 선 아이콘 모양 목록. 'M…' 경로, 'c:cx,cy,r' 원, 'r:x,y,w,h,rx' 사각형, 앞에 '!'를 붙이면 채운 모양. 기존 iconPaths.mjs 경로를 옮기고 새 아이콘을 더했다. (2) components[].matrix — {template, args, axes:[{name, values:[{value, args}]}]}. 축 값의 인자를 차례로 겹쳐 모든 조합을 변형으로 만들고, 인자 안의 {{이름}}은 다른 인자로 채운다. 변형 이름은 '축=값, 축=값'. (3) 프레임 overlay·overlayOpacity — 바탕 칠 위 상태 덧칠. (4) focusRing — 2px 바깥 간격의 ink 링(고대비 3px). (5) categoryBar·categoryColor — 왼쪽 사용자 색 막대. (6) strokeW에 선 토큰('plan'·'focus'·'hairline')을 쓰면 모드별 두께 변수에 연결. (7) w·h에 치수 토큰('control-h'·'hit-min' 등)을 쓰면 치수 변수에 연결. (8) pad·gap·radius는 'sp-16'·'r-6' 같은 토큰 이름을 써야 변수에 연결된다(숫자는 값만). (9) strokeTop·strokeBottom·strokeLeftSide·strokeRight + sideW — 한쪽 선. (10) radiusTop — 위 두 모서리만. (11) instance의 fills({레이어 이름: 색 토큰})·hide([레이어 이름]) 덮어쓰기. (12) rect의 stretch — 인스턴스 폭을 바꾸면 따라 늘어남. (13) frame의 mode — 그 안을 다른 색 모드(dark·high-contrast)로 그림. (14) icon의 weight — 선 두께(선택된 탭 2). 색은 redesign-tokens.json의 토큰 이름(canvas, ink, signal, cat-slate…)을 쓴다. 예시 데이터는 모두 시안용 예시이며 서버 저장·실연동을 나타내지 않는다.","meta":{"title":"Timebar Diary 재설계 시안 · 정밀한 계기판","status":"2단계 설계 제안, 채택 전","date":"2026-12-18 (금)","concept":"하루를 눈금으로 읽는 도구. 흑연 무채색이 화면의 95%, 신호색(번트 버밀리언)은 '지금'과 '기록 중'에만 쓴다. 주 버튼은 잉크 채움, 계획은 회색 점선, 실제는 짙은 채움, 숫자가 주인공이다. 깊이는 1px 선과 표면 단계로 만들고 그라디언트·글래스·큰 그림자·이모지를 쓰지 않는다.","principles":[{"id":"P1","name":"숫자가 주인공","do":"시각·소요 시간·비율을 탭형 숫자로 크게 쓰고 설명은 옆에 작게","dont":"숫자를 아이콘·일러스트로 감싸 장식"},{"id":"P2","name":"신호는 하나","do":"신호색은 지금선·기록 버튼·기록 중 행에만","dont":"링크·선택·배지·차트 강조에 신호색"},{"id":"P3","name":"모양으로 말한다","do":"계획 = 점선 윤곽, 실제 = 채움, 상태 = 아이콘 + 글자","dont":"색 차이 하나로 완료·안 읽음·오류를 알림"},{"id":"P4","name":"선과 면으로 나눈다","do":"구획은 1px 선과 표면 단계, 떠 있는 요소만 그림자","dont":"카드마다 그림자, 카드 안에 카드"},{"id":"P5","name":"행동 하나","do":"화면마다 주 행동 하나(오늘은 '지금부터 기록')","dont":"같은 크기의 주 버튼 여러 개"},{"id":"P6","name":"탓하지 않는다","do":"계획보다 적은 시간은 중립 글자로 '계획보다 5분 짧아요'","dont":"미완료에 빨강, 실패 아이콘, 경고 문구"},{"id":"P7","name":"사실대로 보인다","do":"시연·이 기기 저장·계정 저장을 같은 안내 규칙으로 구분","dont":"시연 수치를 실제 데이터와 같은 카드에 섞기"}],"notes":["이 시안은 설계 제안이며 채택 전입니다. 루트 DESIGN.md(포레스트 기본·표면×강조색·JetBrains Mono)와 다르며, 채택하려면 DESIGN.md·CLAUDE.md 갱신이 먼저입니다(REDESIGN_PLAN 첫 단계).","예시 기준: 2026-12-18(금), 지금 10:40. 09:00–10:00 디자인 검토 계획과 09:10–10:05 실제, 운동, 독서, 할 일 '주간 보고서 작성', 루틴 '물 2L'. 모두 예시이며 서버 저장·실연동을 나타내지 않습니다.","로그아웃 상태를 기준으로 그려 '이 기기에만 저장돼요 · 로그인하면 계정에 저장돼요' 안내가 보입니다. 계정 저장 완료 상태로 그리지 않았습니다.","탭형 숫자(tnum): Figma 플러그인 API는 글자 노드의 OpenType 기능을 읽기 전용으로만 열어 두어 플러그인이 켤 수 없습니다. 시각·수치 글자를 골라 글자 패널의 숫자 설정에서 고정폭을 켜 주세요.","Android 840 화면은 창 크기 등급상 expanded(840–1199)의 시작점입니다. medium(600–839)은 같은 레일에 목록 한 단만 둡니다.","기존 포레스트 목업 도구(docs/design/figma)와는 이름 접두(TD 재설계)가 달라 같은 파일에서 실행해도 서로의 변수·스타일을 덮어쓰지 않습니다.","변수 모드(라이트·다크·고대비)를 만들 수 있는 파일이면 프레임을 고른 뒤 오른쪽 패널에서 변수 모드를 바꿔 전환합니다. 모드를 만들 수 없는 파일에서는 다크·고대비 사본을 고정 색으로 그립니다."],"tokenTables":[["선","hairline 1px · plan 1.5px(고대비 2px) 점선 4/3 · focus 2px(고대비 3px) + 바깥 간격 2px · 지금선이 Actual을 지나면 양옆 1px canvas 띠"],["모션 시간","micro 120ms · state 200ms · enter 280ms · exit 196ms(= enter × 0.7) · 지금선 맥동 2000ms, 기록 시작·화면 복귀 때 2회만"],["모션 곡선","standard cubic-bezier(.2,0,0,1) · exit cubic-bezier(.4,0,1,1) · 줄인 모션에서는 이동·크기 변화 없이 투명도만"],["상태 덧칠","hover ink 6% · pressed ink 10% · 비활성은 투명도 대신 disabled-bg/disabled-fg + 이유 글자"],["창 크기 compact","< 600 · 4열 · 여백 16 · 간격 16 · 하단 탭 5"],["창 크기 medium","600–839 · 8열 · 여백 24 · 간격 16 · 레일 72"],["창 크기 expanded","840–1199 · 12열 · 여백 32 · 간격 24 · 레일 + 목록·상세 2분할"],["창 크기 large","≥ 1200 · 12열 · 여백 40 · 간격 24 · 사이드바 240 · 본문 최대 1200"],["터치","hit-min 44(웹·iOS) / 48(Android) · 대상 사이 8 · 모바일 입력 글자 16 이상"],["쌓임 순서","sticky 10 · nav 20 · popover 30 · sheet 40 · modal 50 · toast 60"],["타임라인","1시간 64px(15분 16px) · 정시 눈금 10 · 30분 6 · 15·45분 4 · 시각 열 48(compact)/56 · 지금선 2px signal + 머리 8"]]},"icons":{"today":["r:3.5,4.5,17,15,2","M8 8.5v2","M12 8.5v3.5","M16 8.5v2","M3.5 15h17"],"calendar":["r:3.5,5,17,15.5,2","M3.5 9.5h17","M8 3v4","M16 3v4"],"list":["M9 6h11","M9 12h11","M9 18h11","M4.5 6h.01","M4.5 12h.01","M4.5 18h.01"],"bars":["M4 20h16","M7.5 16.5v-5","M12 16.5v-10","M16.5 16.5v-7"],"more":["!c:5.5,12,1.6","!c:12,12,1.6","!c:18.5,12,1.6"],"moreVertical":["!c:12,5.5,1.6","!c:12,12,1.6","!c:12,18.5,1.6"],"record":["!c:12,12,6"],"stop":["!r:6.5,6.5,11,11,2"],"plus":["M12 5v14","M5 12h14"],"search":["c:10.5,10.5,6","M15 15l5 5"],"bell":["M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z","M10 20.5a2 2 0 0 0 4 0"],"close":["M6.5 6.5l11 11","M17.5 6.5l-11 11"],"menu":["M4 7h16","M4 12h16","M4 17h16"],"chevronLeft":["M15 5l-7 7 7 7"],"chevronRight":["M9 5l7 7-7 7"],"chevronDown":["M6 9l6 6 6-6"],"arrowLeft":["M19 12H5","M11 6l-6 6 6 6"],"checkmark":["M5 12.5l4.5 4.5L19 7.5"],"check":["r:4,4,16,16,3","M8.5 12.2l2.5 2.5 4.5-5"],"pen":["M15.5 4.5l4 4L9 19H5v-4z","M13 7l4 4"],"trash":["M4.5 7h15","M9.5 7V4.5h5V7","M6.5 7l1 13h9l1-13"],"clock":["c:12,12,8.5","M12 7.5V12l3 2"],"repeat":["M17 3.5 20 6.5l-3 3","M20 6.5H9a5 5 0 0 0-5 5","M7 20.5l-3-3 3-3","M4 17.5h11a5 5 0 0 0 5-5"],"routine":["M4.5 12a7.5 7.5 0 0 1 13-5.1","M18 3.5v3.8h-3.8","M19.5 12a7.5 7.5 0 0 1-13 5.1","M6 20.5v-3.8h3.8","M9 12l2 2 4-4"],"sliders":["M4 7h9","M17 7h3","c:15,7,2","M4 17h3","M11 17h9","c:9,17,2"],"settings":["c:12,12,3","M12 3.5v2.5","M12 18v2.5","M3.5 12H6","M18 12h2.5","M6 6l1.8 1.8","M16.2 16.2 18 18","M6 18l1.8-1.8","M16.2 7.8 18 6"],"sort":["M7 4v16","M3.5 16.5 7 20l3.5-3.5","M17 20V4","M13.5 7.5 17 4l3.5 3.5"],"user":["c:12,8.5,3.5","M5 20a7 7 0 0 1 14 0"],"users":["c:9,8.5,3","M3.5 19.5a5.5 5.5 0 0 1 11 0","c:17,9.5,2.5","M15.8 14.3a4.5 4.5 0 0 1 4.7 5.2"],"tag":["M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.2 7.2a1 1 0 0 1-1.4 0z","c:8,8,1.2"],"note":["M5 4h14v10.5L14.5 19H5z","M14.5 19v-4.5H19"],"book":["M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2z","M5 20a1 1 0 0 0 1 1h13","M9 7.5h6"],"briefcase":["r:3.5,7,17,12.5,2","M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7","M3.5 12.5h17"],"archive":["r:3.5,4,17,4.5,1","M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5","M10 12.5h4"],"message":["M4.5 5h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-4.5 3.5V17h-1a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"],"help":["c:12,12,8.5","M9.6 9.5a2.5 2.5 0 0 1 4.9.7c0 1.7-2.5 2.2-2.5 3.8","M12 17h.01"],"share":["c:6,12,2.5","c:18,6,2.5","c:18,18,2.5","M8.2 10.8l7.6-3.6","M8.2 13.2l7.6 3.6"],"external":["M14 4h6v6","M20 4l-9 9","M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],"info":["c:12,12,8.5","M12 11v5.5","!c:12,7.8,1.1"],"warning":["M12 4 2.8 20h18.4z","M12 10v4.5","!c:12,17.2,1.1"],"error":["c:12,12,8.5","M12 7.5v5.5","!c:12,16.2,1.1"],"success":["c:12,12,8.5","M8 12.5l2.7 2.7L16 9.8"],"device":["r:7,3,10,18,2","M11 18h2"],"cloudOff":["M7 18h10a4 4 0 0 0 .7-7.9A6 6 0 0 0 6.3 9.2 4.5 4.5 0 0 0 7 18z","M4 4l16 16"],"grip":["!c:9,6,1.3","!c:15,6,1.3","!c:9,12,1.3","!c:15,12,1.3","!c:9,18,1.3","!c:15,18,1.3"]},"templates":{"brand":{"type":"frame","name":"브랜드","dir":"H","gap":"sp-8","cross":"center","children":[{"type":"frame","name":"브랜드 표식(눈금 모티프, 제안)","w":20,"h":20,"children":[{"type":"rect","name":"정시 눈금","abs":{"x":1,"y":3},"w":2,"h":15,"fill":"ink"},{"type":"rect","name":"15분 눈금","abs":{"x":6,"y":12},"w":2,"h":6,"fill":"ink"},{"type":"rect","name":"30분 눈금","abs":{"x":11,"y":8},"w":2,"h":10,"fill":"ink"},{"type":"rect","name":"45분 눈금","abs":{"x":16,"y":12},"w":2,"h":6,"fill":"ink"}]},{"type":"text","text":"Timebar Diary","style":"body-strong","color":"ink"}]},"icon-btn":{"type":"frame","name":"{{label}}","dir":"H","w":"{{hit}}","h":"{{hit}}","align":"center","cross":"center","radius":"r-6","children":[{"type":"icon","icon":"{{icon}}","size":20,"color":"{{color}}"}]},"bell-btn":{"type":"frame","name":"알림, 안 읽음 3개","w":"hit-min","h":"hit-min","children":[{"type":"icon","icon":"bell","size":20,"color":"ink","abs":{"x":12,"y":12}},{"type":"frame","name":"안 읽음 수","dir":"H","h":16,"pad":[0,"sp-4"],"radius":"r-full","fill":"ink","align":"center","cross":"center","abs":{"x":24,"y":6},"children":[{"type":"text","name":"Count","text":"3","style":"caption","weight":600,"color":"on-ink"}]}]},"avatar-user":{"type":"frame","name":"프로필(로그아웃)","dir":"H","w":32,"h":32,"radius":"r-full","fill":"surface-sunken","stroke":"line","align":"center","cross":"center","children":[{"type":"icon","icon":"user","size":16,"color":"muted"}]},"home-indicator":{"type":"frame","name":"safe-area 아래 34pt · 홈 표시줄(시스템)","dir":"H","w":"fill","h":34,"align":"center","cross":"end","pad":[0,0,"sp-8",0],"children":[{"type":"rect","name":"홈 표시줄","w":134,"h":5,"radius":"r-full","fill":"ink"}]},"status-ios":{"type":"frame","name":"safe-area 위 59pt · 상태 표시줄(시스템)","dir":"H","w":"fill","h":59,"pad":["sp-20","sp-32",0,"sp-40"],"align":"between","cross":"center","children":[{"type":"text","text":"10:40","style":"body-strong","color":"ink"},{"type":"rect","name":"배터리","w":25,"h":12,"radius":"r-4","stroke":"ink"}]},"status-android":{"type":"frame","name":"상태 표시줄(시스템, edge-to-edge)","dir":"H","w":"fill","h":32,"pad":[0,"sp-24"],"align":"between","cross":"center","children":[{"type":"text","text":"10:40","style":"label","weight":600,"color":"ink"},{"type":"rect","name":"배터리","w":10,"h":16,"radius":"r-4","fill":"ink"}]},"gesture-android":{"type":"frame","name":"제스처 탐색 영역(시스템)","dir":"H","w":"fill","h":24,"align":"center","cross":"center","fill":"surface","children":[{"type":"rect","name":"제스처 막대","w":108,"h":4,"radius":"r-full","fill":"ink-2"}]},"seg-on":{"type":"frame","name":"{{t}} · 선택","dir":"H","h":40,"pad":[0,"sp-16"],"align":"center","cross":"center","radius":"r-4","fill":"surface","stroke":"line-strong","children":[{"type":"text","name":"{{t}}","text":"{{t}}","style":"label","weight":600,"color":"ink"}]},"seg-off":{"type":"frame","name":"{{t}}","dir":"H","h":40,"pad":[0,"sp-16"],"align":"center","cross":"center","radius":"r-4","children":[{"type":"text","name":"{{t}}","text":"{{t}}","style":"label","color":"muted"}]},"tab-on":{"type":"frame","name":"{{t}} · 선택","dir":"V","h":"{{hit}}","pad":[0,"sp-12"],"align":"center","cross":"center","strokeBottom":"ink","sideW":2,"children":[{"type":"text","name":"{{t}}","text":"{{t}}","style":"label","weight":600,"color":"ink"}]},"tab-off":{"type":"frame","name":"{{t}}","dir":"V","h":"{{hit}}","pad":[0,"sp-12"],"align":"center","cross":"center","children":[{"type":"text","name":"{{t}}","text":"{{t}}","style":"label","color":"muted"}]},"tbi-on-web":{"type":"frame","name":"{{label}} · 현재","dir":"V","w":"fill","h":"tabbar-h","gap":"sp-2","align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"ink","weight":2},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","weight":600,"color":"ink"}]},"tbi-off-web":{"type":"frame","name":"{{label}}","dir":"V","w":"fill","h":"tabbar-h","gap":"sp-2","align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"muted"},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","color":"muted"}]},"tbi-on-android":{"type":"frame","name":"{{label}} · 현재","dir":"V","w":"fill","h":"navbar-h-android","gap":"sp-4","align":"center","cross":"center","children":[{"type":"frame","name":"선택 표시(M3 active indicator)","dir":"H","w":64,"h":32,"radius":"r-full","fill":"surface-sunken","align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"ink","weight":2}]},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","weight":600,"color":"ink"}]},"tbi-off-android":{"type":"frame","name":"{{label}}","dir":"V","w":"fill","h":"navbar-h-android","gap":"sp-4","align":"center","cross":"center","children":[{"type":"frame","dir":"H","w":64,"h":32,"align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"muted"}]},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","color":"muted"}]},"rail-on-android":{"type":"frame","name":"{{label}} · 현재","dir":"V","w":"rail-w","h":56,"gap":"sp-4","align":"center","cross":"center","children":[{"type":"frame","name":"선택 표시(M3 active indicator)","dir":"H","w":56,"h":32,"radius":"r-full","fill":"surface-sunken","align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"ink","weight":2}]},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","weight":600,"color":"ink"}]},"rail-off-android":{"type":"frame","name":"{{label}}","dir":"V","w":"rail-w","h":56,"gap":"sp-4","align":"center","cross":"center","children":[{"type":"frame","dir":"H","w":56,"h":32,"align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"muted"}]},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","color":"muted"}]},"rail-on-web":{"type":"frame","name":"{{label}} · 현재","dir":"V","w":64,"h":56,"gap":"sp-2","align":"center","cross":"center","radius":"r-6","fill":"surface-sunken","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"ink","weight":2},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","weight":600,"color":"ink"}]},"rail-off-web":{"type":"frame","name":"{{label}}","dir":"V","w":64,"h":56,"gap":"sp-2","align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":24,"color":"muted"},{"type":"text","name":"{{label}}","text":"{{label}}","style":"caption","color":"muted"}]},"side-on":{"type":"frame","name":"{{label}} · 현재","dir":"H","w":"fill","h":40,"pad":[0,"sp-12"],"gap":"sp-12","cross":"center","radius":"r-6","fill":"surface","strokeLeftSide":"ink","sideW":2,"children":[{"type":"icon","icon":"{{icon}}","size":20,"color":"ink","weight":2},{"type":"text","name":"{{label}}","text":"{{label}}","style":"body","weight":600,"color":"ink","w":"fill"}]},"side-off":{"type":"frame","name":"{{label}}","dir":"H","w":"fill","h":40,"pad":[0,"sp-12"],"gap":"sp-12","cross":"center","radius":"r-6","children":[{"type":"icon","icon":"{{icon}}","size":20,"color":"muted"},{"type":"text","name":"{{label}}","text":"{{label}}","style":"body","color":"ink-2","w":"fill"}]},"side-sub":{"type":"frame","name":"{{label}}","dir":"H","w":"fill","h":36,"pad":[0,"sp-12",0,"sp-48"],"cross":"center","radius":"r-6","children":[{"type":"text","name":"{{label}}","text":"{{label}}","style":"label","color":"ink-2","w":"fill"}]},"sheet-option":{"type":"frame","name":"{{label}}","dir":"H","w":"fill","h":"row-h","pad":[0,"sp-4"],"gap":"sp-12","cross":"center","radius":"r-6","children":[{"type":"frame","dir":"H","w":40,"h":40,"radius":"r-6","fill":"surface-sunken","align":"center","cross":"center","children":[{"type":"icon","icon":"{{icon}}","size":20,"color":"ink"}]},{"type":"frame","dir":"V","w":"fill","gap":"sp-2","children":[{"type":"text","name":"{{label}}","text":"{{label}}","style":"body-strong","color":"ink"},{"type":"text","text":"{{desc}}","style":"caption","color":"muted","w":"fill"}]},{"type":"icon","icon":"chevronRight","size":16,"color":"muted"}]},"more-row":{"type":"frame","name":"{{label}}","dir":"H","w":"fill","h":"row-h","pad":[0,"sp-16"],"gap":"sp-12","cross":"center","strokeBottom":"{{line}}","children":[{"type":"icon","icon":"{{icon}}","size":20,"color":"ink"},{"type":"text","name":"{{label}}","text":"{{label}}","style":"body","color":"ink","w":"fill"},{"type":"icon","icon":"chevronRight","size":16,"color":"muted"}]},"set-head":{"type":"frame","name":"묶음 · {{t}}","dir":"H","w":"fill","pad":["sp-16","sp-12","sp-4","sp-12"],"children":[{"type":"text","text":"{{t}}","style":"caption","weight":600,"color":"muted"}]},"set-on":{"type":"frame","name":"{{t}} · 현재","dir":"H","w":"fill","h":40,"pad":[0,"sp-12"],"cross":"center","radius":"r-6","fill":"surface-sunken","strokeLeftSide":"ink","sideW":2,"children":[{"type":"text","text":"{{t}}","style":"label","weight":600,"color":"ink","w":"fill"}]},"set-off":{"type":"frame","name":"{{t}}","dir":"H","w":"fill","h":40,"pad":[0,"sp-12"],"cross":"center","radius":"r-6","children":[{"type":"text","text":"{{t}}","style":"label","color":"ink-2","w":"fill"}]},"section-head":{"type":"frame","name":"머리 · {{title}}","dir":"H","w":"fill","h":"{{hit}}","align":"between","cross":"center","children":[{"type":"text","text":"{{title}}","style":"title-3","color":"ink"},{"type":"text","text":"{{action}}","style":"label","weight":600,"color":"ink","underline":true}]},"check-i":{"type":"instance","component":"Checkbox/State={{s}}","w":"fill","h":"{{hit}}","texts":{"Label":"{{label}}"}},"kv-row":{"type":"frame","name":"{{k}}","dir":"H","w":"fill","h":"row-h","gap":"sp-16","cross":"center","strokeBottom":"line","children":[{"type":"text","text":"{{k}}","style":"label","color":"muted","w":120},{"type":"text","text":"{{v}}","style":"body","color":"ink","w":"fill"}]},"legend":{"type":"frame","name":"범례","dir":"H","gap":"sp-8","cross":"center","children":[{"type":"rect","name":"계획 표본","w":16,"h":10,"radius":"r-4","stroke":"plan","strokeW":"plan","dash":true},{"type":"text","text":"계획","style":"caption","color":"muted"},{"type":"rect","name":"실제 표본","w":16,"h":10,"radius":"r-4","fill":"ink"},{"type":"text","text":"실제","style":"caption","color":"muted"},{"type":"rect","name":"지금 표본","w":16,"h":2,"fill":"signal"},{"type":"text","text":"지금","style":"caption","color":"muted"}]},"hour":{"type":"instance","component":"TimeRuler/Col={{c}}","abs":{"x":0,"y":"{{y}}"},"w":"{{w}}","h":64,"texts":{"Time":"{{t}}"}},"plan-i":{"type":"instance","component":"PlanBlock/State=Default","name":"계획: {{meta}} {{title}}","abs":{"x":"{{x}}","y":"{{y}}"},"w":"{{w}}","h":"{{h}}","texts":{"Title":"{{title}}","Meta":"계획 {{meta}}"},"fills":{"카테고리 막대":"{{cat}}"}},"actual-i":{"type":"instance","component":"ActualBlock/Type=Default","name":"실제: {{meta}} {{title}}","abs":{"x":"{{x}}","y":"{{y}}"},"w":"{{w}}","h":"{{h}}","texts":{"Title":"{{title}}","Meta":"실제 {{meta}}"},"fills":{"카테고리 막대":"{{cat}}"}},"diff-note":{"type":"text","name":"차이(중립 글자)","text":"{{t}}","style":"caption","color":"muted","abs":{"x":"{{x}}","y":"{{y}}"}},"mini-preview":{"type":"frame","name":"미리보기 · {{label}}","w":"fill","h":72,"radius":"r-6","fill":"canvas","stroke":"line","clip":true,"mode":"{{mode}}","children":[{"type":"rect","name":"계획","abs":{"x":12,"y":10},"w":72,"h":22,"radius":"r-4","stroke":"plan","strokeW":"plan","dash":true},{"type":"rect","name":"실제","abs":{"x":12,"y":40},"w":56,"h":22,"radius":"r-4","fill":"ink"},{"type":"rect","name":"지금선","abs":{"x":0,"y":35},"w":400,"h":2,"fill":"signal"},{"type":"text","text":"10:40","style":"caption","color":"ink","abs":{"x":92,"y":12}}]},"mode-card-on":{"type":"frame","name":"{{label}} · 선택","dir":"V","w":"fill","pad":"sp-16","gap":"sp-12","radius":"r-10","fill":"surface","stroke":"ink","strokeW":2,"children":[{"type":"ref","ref":"mini-preview","args":{"mode":"{{mode}}","label":"{{label}}"}},{"type":"frame","dir":"H","w":"fill","gap":"sp-8","cross":"center","children":[{"type":"frame","name":"라디오 · 켜짐","dir":"H","w":20,"h":20,"radius":"r-full","stroke":"ink","strokeW":2,"align":"center","cross":"center","children":[{"type":"ellipse","w":10,"h":10,"fill":"ink"}]},{"type":"text","text":"{{label}}","style":"body-strong","color":"ink","w":"fill"},{"type":"icon","icon":"checkmark","size":20,"color":"ink","weight":2}]}]},"mode-card-off":{"type":"frame","name":"{{label}}","dir":"V","w":"fill","pad":"sp-16","gap":"sp-12","radius":"r-10","fill":"surface","stroke":"line","children":[{"type":"ref","ref":"mini-preview","args":{"mode":"{{mode}}","label":"{{label}}"}},{"type":"frame","dir":"H","w":"fill","gap":"sp-8","cross":"center","children":[{"type":"frame","name":"라디오 · 꺼짐","w":20,"h":20,"radius":"r-full","stroke":"line-strong"},{"type":"text","text":"{{label}}","style":"body","color":"ink","w":"fill"}]}]},"ios-mode-row":{"type":"frame","name":"{{label}}","dir":"H","w":"fill","h":"row-h","pad":[0,"sp-16"],"gap":"sp-12","cross":"center","strokeBottom":"{{line}}","children":[{"type":"frame","name":"견본","w":40,"h":28,"radius":"r-4","fill":"canvas","stroke":"line","mode":"{{mode}}","clip":true,"children":[{"type":"rect","abs":{"x":6,"y":6},"w":20,"h":7,"radius":"r-4","stroke":"plan","dash":true},{"type":"rect","abs":{"x":6,"y":16},"w":14,"h":7,"radius":"r-4","fill":"ink"}]},{"type":"text","text":"{{label}}","style":"body","color":"ink","w":"fill"},{"type":"icon","if":"{{on}}","name":"선택됨","icon":"checkmark","size":20,"color":"ink","weight":2}]},"old-box":{"type":"frame","name":"기존 {{n}}","dir":"H","w":"fill","pad":["sp-12","sp-12"],"gap":"sp-12","cross":"center","radius":"r-6","fill":"surface-sunken","stroke":"line","children":[{"type":"frame","dir":"H","w":20,"h":20,"radius":"r-full","fill":"ink-2","align":"center","cross":"center","children":[{"type":"text","text":"{{n}}","style":"caption","weight":600,"color":"on-ink"}]},{"type":"text","text":"{{t}}","style":"label","color":"ink-2","w":"fill"}]},"change-row":{"type":"frame","name":"변경 {{n}}","dir":"H","w":"fill","gap":"sp-12","pad":["sp-8",0],"strokeBottom":"line","children":[{"type":"text","text":"{{n}}","style":"label","weight":600,"color":"ink","w":20},{"type":"frame","dir":"V","w":"fill","gap":"sp-2","children":[{"type":"text","text":"{{old}}","style":"caption","color":"muted","w":"fill"},{"type":"text","text":"→ {{new}}","style":"label","color":"ink","w":"fill"}]}]},"c-button":{"type":"frame","name":"Button","dir":"H","h":"{{h}}","pad":[0,"{{padX}}"],"gap":"sp-8","align":"center","cross":"center","fill":"{{fill}}","overlay":"{{overlay}}","overlayOpacity":"{{ovo}}","stroke":"{{stroke}}","radius":"r-6","focusRing":"{{focus}}","children":[{"type":"ellipse","if":"{{loading}}","name":"진행 표시","w":"{{is}}","h":"{{is}}","fill":"{{fg}}","arc":{"start":0,"end":270,"inner":0.72}},{"type":"icon","if":"{{icon}}","name":"Icon","icon":"{{icon}}","size":"{{is}}","color":"{{fg}}"},{"type":"text","name":"Label","text":"{{text}}","style":"{{ts}}","color":"{{fg}}"}]},"c-iconbtn":{"type":"frame","name":"IconButton","dir":"H","w":"hit-min","h":"hit-min","align":"center","cross":"center","radius":"r-6","fill":"{{fill}}","stroke":"{{stroke}}","focusRing":"{{focus}}","children":[{"type":"icon","name":"Icon","icon":"{{icon}}","size":20,"color":"{{fg}}","weight":"{{iw}}"}]},"c-field":{"type":"frame","name":"TextField","dir":"V","w":320,"gap":"sp-8","children":[{"type":"text","name":"Label","text":"할 일 제목","style":"label","weight":600,"color":"{{lfg}}"},{"type":"frame","name":"입력","dir":"H","w":"fill","h":"control-h","pad":[0,"sp-12"],"cross":"center","radius":"r-6","fill":"{{fill}}","stroke":"{{stroke}}","strokeW":"{{sw}}","focusRing":"{{focus}}","children":[{"type":"text","name":"Value","text":"{{value}}","style":"body","color":"{{vfg}}","w":"fill"}]},{"type":"frame","name":"도움말","dir":"H","w":"fill","gap":"sp-4","cross":"center","children":[{"type":"icon","if":"{{hicon}}","icon":"{{hicon}}","size":16,"color":"{{hfg}}"},{"type":"text","name":"Helper","text":"{{helper}}","style":"label","color":"{{hfg}}","w":"fill"}]}]},"c-check":{"type":"frame","name":"Checkbox","dir":"H","w":320,"h":"hit-min","gap":"sp-12","cross":"center","children":[{"type":"frame","name":"상자","dir":"H","w":20,"h":20,"align":"center","cross":"center","radius":"r-4","fill":"{{bf}}","stroke":"{{bs}}","focusRing":"{{focus}}","children":[{"type":"icon","if":"{{on}}","name":"체크","icon":"checkmark","size":16,"color":"on-ink","weight":2}]},{"type":"text","name":"Label","text":"주간 보고서 작성","style":"body","color":"{{fg}}","w":"fill"}]},"c-switch":{"type":"frame","name":"Switch","dir":"H","w":320,"h":"hit-min","gap":"sp-12","align":"between","cross":"center","children":[{"type":"text","name":"Label","text":"동작 줄이기","style":"body","color":"{{fg}}"},{"type":"frame","name":"트랙","w":44,"h":24,"radius":"r-full","fill":"{{track}}","stroke":"{{ts}}","children":[{"type":"ellipse","name":"손잡이","abs":{"x":"{{kx}}","y":3},"w":18,"h":18,"fill":"{{knob}}"}]}]},"c-seg":{"type":"frame","name":"Segmented","dir":"H","pad":"sp-2","gap":"sp-2","radius":"r-6","fill":"surface-sunken","children":[{"type":"ref","ref":"seg-{{a}}","args":{"t":"모두"}},{"type":"ref","ref":"seg-{{b}}","args":{"t":"계획"}},{"type":"ref","ref":"seg-{{c}}","args":{"t":"실제"}}]},"c-tabs":{"type":"frame","name":"Tabs","dir":"H","w":400,"gap":"sp-4","strokeBottom":"line","children":[{"type":"ref","ref":"tab-{{a}}","args":{"t":"할 일","hit":"{{hit}}"}},{"type":"ref","ref":"tab-{{b}}","args":{"t":"루틴","hit":"{{hit}}"}},{"type":"ref","ref":"tab-{{c}}","args":{"t":"메모","hit":"{{hit}}"}},{"type":"ref","ref":"tab-{{d}}","args":{"t":"다이어리","hit":"{{hit}}"}}]},"c-row":{"type":"frame","name":"ListRow","dir":"H","w":400,"h":"row-h-2line","pad":[0,"sp-16"],"gap":"sp-12","cross":"center","fill":"{{fill}}","strokeLeftSide":"{{bar}}","sideW":2,"focusRing":"{{focus}}","children":[{"type":"frame","name":"완료 상자","w":20,"h":20,"radius":"r-4","fill":"surface","stroke":"line-strong"},{"type":"frame","dir":"V","w":"fill","gap":"sp-2","children":[{"type":"text","name":"Title","text":"주간 보고서 작성","style":"body","weight":"{{w}}","color":"ink","w":"fill","truncate":true},{"type":"text","name":"Meta","text":"오늘 17:00까지 · 업무","style":"caption","color":"muted","w":"fill"}]},{"type":"icon","name":"열기","icon":"chevronRight","size":16,"color":"muted"}]},"c-chip":{"type":"frame","name":"Chip","dir":"H","h":32,"pad":[0,"sp-12"],"gap":"sp-4","cross":"center","radius":"r-4","fill":"{{fill}}","stroke":"{{stroke}}","children":[{"type":"rect","if":"{{sq}}","name":"카테고리 표식","w":8,"h":8,"fill":"{{sq}}"},{"type":"icon","if":"{{chk}}","name":"켜짐","icon":"checkmark","size":16,"color":"ink","weight":2},{"type":"text","name":"Label","text":"{{label}}","style":"label","weight":"{{w}}","color":"ink"},{"type":"icon","if":"{{x}}","name":"지우기","icon":"close","size":16,"color":"muted"}]},"c-tabbar":{"type":"frame","name":"BottomTabBar","dir":"V","w":390,"fill":"surface","strokeTop":"line","children":[{"type":"frame","name":"탭 5","dir":"H","w":"fill","children":[{"type":"ref","ref":"tbi-{{s1}}-{{p}}","args":{"icon":"today","label":"오늘"}},{"type":"ref","ref":"tbi-{{s2}}-{{p}}","args":{"icon":"calendar","label":"플래너"}},{"type":"ref","ref":"tbi-{{s3}}-{{p}}","args":{"icon":"list","label":"기록"}},{"type":"ref","ref":"tbi-{{s4}}-{{p}}","args":{"icon":"bars","label":"돌아보기"}},{"type":"ref","ref":"tbi-{{s5}}-{{p}}","args":{"icon":"more","label":"더보기"}}]},{"type":"ref","if":"{{safe}}","ref":"home-indicator"}]},"c-rail":{"type":"frame","name":"NavRail","dir":"V","w":"rail-w","h":720,"pad":["sp-12",0],"gap":"sp-4","cross":"center","fill":"surface","strokeRight":"line","children":[{"type":"frame","name":"만들기","dir":"H","w":56,"h":56,"radius":"r-16","fill":"surface-sunken","align":"center","cross":"center","children":[{"type":"icon","icon":"plus","size":24,"color":"ink"}]},{"type":"frame","name":"간격","w":8,"h":16},{"type":"ref","ref":"rail-{{s1}}-{{p}}","args":{"icon":"today","label":"오늘"}},{"type":"ref","ref":"rail-{{s2}}-{{p}}","args":{"icon":"calendar","label":"플래너"}},{"type":"ref","ref":"rail-{{s3}}-{{p}}","args":{"icon":"list","label":"기록"}},{"type":"ref","ref":"rail-{{s4}}-{{p}}","args":{"icon":"bars","label":"돌아보기"}},{"type":"ref","ref":"rail-{{s5}}-{{p}}","args":{"icon":"more","label":"더보기"}}]},"c-sidebar":{"type":"frame","name":"Sidebar","dir":"V","w":"sidebar-w","h":900,"pad":["sp-20","sp-12"],"gap":"sp-4","fill":"surface-sunken","strokeRight":"line","children":[{"type":"frame","dir":"H","w":"fill","pad":[0,"sp-8","sp-16","sp-8"],"children":[{"type":"ref","ref":"brand"}]},{"type":"frame","name":"새로 만들기","dir":"H","w":"fill","h":"control-h-dense","pad":[0,"sp-12"],"gap":"sp-8","cross":"center","radius":"r-6","fill":"surface","stroke":"line-strong","children":[{"type":"icon","icon":"plus","size":16,"color":"ink"},{"type":"text","text":"새로 만들기","style":"label","weight":600,"color":"ink","w":"fill"},{"type":"frame","name":"단축키","dir":"H","pad":[0,"sp-4"],"radius":"r-4","stroke":"line","children":[{"type":"text","text":"N","style":"caption","color":"muted"}]}]},{"type":"frame","name":"간격","w":8,"h":12},{"type":"ref","ref":"side-{{s1}}","args":{"icon":"today","label":"오늘"}},{"type":"ref","ref":"side-{{s2}}","args":{"icon":"calendar","label":"플래너"}},{"type":"ref","ref":"side-{{s3}}","args":{"icon":"list","label":"기록"}},{"type":"ref","ref":"side-{{s4}}","args":{"icon":"bars","label":"돌아보기"}},{"type":"frame","name":"더보기 묶음 · 펼침","dir":"H","w":"fill","h":40,"pad":[0,"sp-12"],"gap":"sp-12","cross":"center","children":[{"type":"icon","icon":"more","size":20,"color":"muted"},{"type":"text","text":"더보기","style":"body","color":"ink-2","w":"fill"},{"type":"icon","icon":"chevronDown","size":16,"color":"muted"}]},{"type":"ref","ref":"side-sub","args":{"label":"커리어"}},{"type":"ref","ref":"side-sub","args":{"label":"업무·프로젝트"}},{"type":"ref","ref":"side-sub","args":{"label":"소셜"}},{"type":"ref","ref":"side-sub","args":{"label":"태그"}},{"type":"frame","name":"남는 공간","w":"fill","h":"fill"},{"type":"ref","ref":"side-{{s6}}","args":{"icon":"settings","label":"환경설정"}},{"type":"ref","ref":"side-off","args":{"icon":"help","label":"도움말·문의"}},{"type":"frame","name":"계정 · 로그아웃","dir":"H","w":"fill","pad":["sp-12","sp-8",0,"sp-8"],"gap":"sp-12","cross":"center","strokeTop":"line","children":[{"type":"ref","ref":"avatar-user"},{"type":"frame","dir":"V","w":"fill","gap":"sp-2","children":[{"type":"text","text":"로그인","style":"label","weight":600,"color":"ink"},{"type":"text","text":"이 브라우저에만 저장 중","style":"caption","color":"muted","w":"fill","truncate":true}]}]}]},"c-notice":{"type":"frame","name":"InlineNotice","dir":"H","w":560,"pad":["sp-12","sp-16"],"gap":"sp-12","radius":"r-10","fill":"surface","stroke":"{{c}}","children":[{"type":"icon","name":"아이콘","icon":"{{icon}}","size":20,"color":"{{c}}"},{"type":"frame","dir":"V","w":"fill","gap":"sp-4","children":[{"type":"text","name":"Body","text":"{{body}}","style":"label","color":"ink","w":"fill"},{"type":"text","if":"{{action}}","name":"Action","text":"{{action}}","style":"label","weight":600,"color":"ink","underline":true}]}]},"c-toast":{"type":"frame","name":"Toast","dir":"H","w":358,"pad":["sp-12","sp-16"],"gap":"sp-12","cross":"center","radius":"r-10","fill":"ink","shadow":"overlay","children":[{"type":"icon","if":"{{icon}}","icon":"{{icon}}","size":20,"color":"on-ink"},{"type":"text","name":"Message","text":"{{msg}}","style":"label","color":"on-ink","w":"fill"},{"type":"text","if":"{{action}}","name":"Action","text":"{{action}}","style":"label","weight":600,"color":"on-ink","underline":true}]},"c-hour":{"type":"frame","name":"시간 눈금(aria-hidden)","w":400,"h":"hour-h","children":[{"type":"text","name":"Time","text":"09:00","style":"caption","color":"muted","align":"right","w":"{{tw}}","abs":{"x":0,"y":-8}},{"type":"rect","name":"정시 선","abs":{"x":"{{cw}}","y":0},"w":"{{lw}}","h":1,"fill":"line","stretch":true},{"type":"rect","name":"정시 눈금 10","abs":{"x":"{{cw}}","y":0},"w":10,"h":1,"fill":"line-strong"},{"type":"rect","name":"15분 눈금 4","abs":{"x":"{{cw}}","y":16},"w":4,"h":1,"fill":"line-strong"},{"type":"rect","name":"30분 눈금 6","abs":{"x":"{{cw}}","y":32},"w":6,"h":1,"fill":"line-strong"},{"type":"rect","name":"45분 눈금 4","abs":{"x":"{{cw}}","y":48},"w":4,"h":1,"fill":"line-strong"}]},"c-now":{"type":"frame","name":"지금선(aria-hidden)","w":400,"h":16,"children":[{"type":"rect","name":"canvas 띠(양옆 1px)","abs":{"x":"{{cw}}","y":6},"w":"{{lw}}","h":4,"fill":"canvas","stretch":true},{"type":"rect","name":"지금선 2px","abs":{"x":"{{cw}}","y":7},"w":"{{lw}}","h":2,"fill":"signal","stretch":true},{"type":"ellipse","name":"머리 8","abs":{"x":"{{hx}}","y":4},"w":8,"h":8,"fill":"signal"},{"type":"text","name":"Time","text":"10:40","style":"caption","color":"signal","align":"right","w":"{{tw}}","abs":{"x":0,"y":0}}]},"c-plan":{"type":"frame","name":"PlanBlock","dir":"V","w":240,"h":64,"pad":["sp-4","sp-8","sp-4","sp-12"],"radius":"r-4","fill":"{{fill}}","stroke":"{{stroke}}","strokeW":"plan","dash":true,"clip":true,"categoryBar":4,"categoryColor":"cat-slate","focusRing":"{{sel}}","children":[{"type":"text","name":"Title","text":"디자인 검토","style":"label","weight":600,"color":"ink","w":"fill","truncate":true},{"type":"text","name":"Meta","text":"계획 09:00–10:00","style":"caption","color":"muted","w":"fill"}]},"c-actual":{"type":"frame","name":"ActualBlock","dir":"V","w":240,"h":59,"pad":["sp-4","sp-8","sp-4","sp-12"],"radius":"r-4","fill":"{{fill}}","strokeLeftSide":"{{side}}","sideW":2,"clip":true,"categoryBar":"{{bar}}","categoryColor":"cat-slate","children":[{"type":"text","name":"Title","text":"디자인 검토","style":"label","weight":600,"color":"{{fg}}","w":"fill","truncate":true},{"type":"frame","dir":"H","gap":"sp-4","cross":"center","children":[{"type":"ellipse","if":"{{rec}}","name":"녹화 점","w":8,"h":8,"fill":"signal"},{"type":"text","name":"Meta","text":"{{meta}}","style":"caption","color":"{{fg}}"}]}]}},"fragments":{"timeline-wide":{"type":"frame","name":"타임라인 07–13시 · Plan 열 | Actual 열","w":760,"h":400,"clip":true,"children":[{"type":"each","ref":"hour","items":[{"c":"56","w":760,"y":8,"t":"07:00"},{"c":"56","w":760,"y":72,"t":"08:00"},{"c":"56","w":760,"y":136,"t":"09:00"},{"c":"56","w":760,"y":200,"t":"10:00"},{"c":"56","w":760,"y":264,"t":"11:00"},{"c":"56","w":760,"y":328,"t":"12:00"},{"c":"56","w":760,"y":392,"t":"13:00"}]},{"type":"each","ref":"plan-i","items":[{"x":68,"y":8,"w":330,"h":48,"title":"운동","meta":"07:00–07:45","cat":"cat-sage"},{"x":68,"y":136,"w":330,"h":64,"title":"디자인 검토","meta":"09:00–10:00","cat":"cat-slate"},{"x":68,"y":264,"w":330,"h":64,"title":"주간 보고서 작성","meta":"11:00–12:00","cat":"cat-ochre"},{"x":68,"y":328,"w":330,"h":32,"title":"독서","meta":"12:00–12:30","cat":"cat-rose"}]},{"type":"each","ref":"actual-i","items":[{"x":410,"y":13,"w":330,"h":37,"title":"운동","meta":"07:05–07:40","cat":"cat-sage"},{"x":410,"y":147,"w":330,"h":59,"title":"디자인 검토","meta":"09:10–10:05","cat":"cat-slate"}]},{"type":"each","ref":"diff-note","items":[{"x":410,"y":52,"t":"계획보다 10분 짧아요"},{"x":410,"y":210,"t":"계획보다 5분 짧아요"}]},{"type":"instance","component":"NowLine/Col=56","name":"지금 10:40","abs":{"x":0,"y":235},"w":760}]},"timeline-compact":{"type":"frame","name":"타임라인 09–12시 · Plan 윤곽 위에 Actual 겹침","w":"{{tw}}","h":220,"clip":true,"children":[{"type":"each","ref":"hour","items":[{"c":"48","w":"{{tw}}","y":12,"t":"09:00"},{"c":"48","w":"{{tw}}","y":76,"t":"10:00"},{"c":"48","w":"{{tw}}","y":140,"t":"11:00"},{"c":"48","w":"{{tw}}","y":204,"t":"12:00"}]},{"type":"each","ref":"plan-i","items":[{"x":60,"y":12,"w":"{{bw}}","h":64,"title":"디자인 검토","meta":"09:00–10:00","cat":"cat-slate"},{"x":60,"y":140,"w":"{{bw}}","h":64,"title":"주간 보고서 작성","meta":"11:00–12:00","cat":"cat-ochre"}]},{"type":"each","ref":"actual-i","items":[{"x":64,"y":23,"w":"{{aw}}","h":59,"title":"디자인 검토","meta":"09:10–10:05","cat":"cat-slate"}]},{"type":"ref","ref":"diff-note","args":{"x":64,"y":86,"t":"계획보다 5분 짧아요"}},{"type":"instance","component":"NowLine/Col=48","name":"지금 10:40","abs":{"x":0,"y":111},"w":"{{tw}}"}]},"today-compact":{"type":"frame","name":"오늘 본문 · compact","dir":"V","w":"fill","gap":"sp-16","children":[{"type":"frame","name":"날짜","dir":"H","w":"fill","align":"between","cross":"center","children":[{"type":"text","text":"12월 18일 (금)","style":"body-strong","color":"ink"},{"type":"frame","dir":"H","gap":"sp-8","children":[{"type":"ref","ref":"icon-btn","args":{"icon":"chevronLeft","label":"어제","color":"ink","hit":"{{hit}}"}},{"type":"ref","ref":"icon-btn","args":{"icon":"chevronRight","label":"내일","color":"ink","hit":"{{hit}}"}}]}]},{"type":"frame","name":"지금","dir":"H","w":"fill","align":"between","cross":"end","children":[{"type":"frame","dir":"V","children":[{"type":"text","text":"지금","style":"caption","color":"muted"},{"type":"text","name":"현재 시각(tnum)","text":"10:40","style":"display-compact","color":"ink"}]},{"type":"instance","if":"{{rec}}","component":"Button/Variant=Record, State=Default, Size=44","name":"지금부터 기록(주 행동)"}]},{"type":"text","name":"요약(tnum)","text":"실제 1시간 30분 · 계획 3시간 15분","style":"label","color":"ink-2"},{"type":"instance","component":"InlineNotice/Tone=Local","w":"fill"},{"type":"frame","name":"보기 전환","dir":"H","w":"fill","align":"between","cross":"center","children":[{"type":"instance","component":"Segmented/Selected=모두"},{"type":"ref","ref":"legend"}]},{"type":"ref","ref":"timeline-compact","args":{"tw":"{{tw}}","bw":"{{bw}}","aw":"{{aw}}"}},{"type":"ref","ref":"section-head","args":{"title":"오늘 할 일 3","action":"모두 보기","hit":"{{hit}}"}},{"type":"frame","name":"할 일 목록","dir":"V","w":"fill","pad":[0,"sp-16"],"fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"ref","ref":"check-i","args":{"s":"Off","label":"주간 보고서 작성","hit":"{{hit}}"}},{"type":"ref","ref":"check-i","args":{"s":"Off","label":"디자인 검토 메모 정리","hit":"{{hit}}"}},{"type":"ref","ref":"check-i","args":{"s":"On","label":"장보기","hit":"{{hit}}"}}]},{"type":"ref","ref":"section-head","args":{"title":"루틴","action":"모두 보기","hit":"{{hit}}"}},{"type":"frame","name":"루틴 목록","dir":"V","w":"fill","pad":[0,"sp-16"],"fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"ref","ref":"check-i","args":{"s":"On","label":"물 2L","hit":"{{hit}}"}},{"type":"ref","ref":"check-i","args":{"s":"Off","label":"독서 30분","hit":"{{hit}}"}}]}]},"web-today-390":{"type":"frame","name":"웹 390 · 오늘","dir":"V","w":390,"h":844,"fill":"canvas","clip":true,"abs":"{{abs}}","children":[{"type":"instance","component":"TopBar/Type=Compact","w":"fill","texts":{"Title":"오늘"}},{"type":"frame","name":"스크롤 영역","dir":"V","w":"fill","h":"fill","pad":["sp-8","sp-16","sp-24","sp-16"],"clip":true,"children":[{"type":"ref","ref":"today-compact","args":{"tw":358,"bw":298,"aw":290,"rec":"1","hit":"hit-min"}}]},{"type":"instance","component":"BottomTabBar/Platform=Web, Selected=오늘","w":"fill"}]},"ios-today":{"type":"frame","name":"iOS · 오늘","dir":"V","w":393,"h":852,"fill":"canvas","clip":true,"abs":"{{abs}}","children":[{"type":"ref","ref":"status-ios"},{"type":"frame","name":"내비게이션 바(오른쪽 항목)","dir":"H","w":"fill","h":"hit-min","pad":[0,"sp-8"],"gap":"sp-8","align":"end","cross":"center","children":[{"type":"ref","ref":"icon-btn","args":{"icon":"search","label":"검색","color":"ink","hit":"hit-min"}},{"type":"ref","ref":"bell-btn"},{"type":"ref","ref":"icon-btn","args":{"icon":"plus","label":"만들기","color":"ink","hit":"hit-min"}}]},{"type":"frame","name":"large title(스크롤하면 가운데 inline 제목으로 줄어듦)","dir":"V","w":"fill","pad":[0,"sp-16","sp-8","sp-16"],"children":[{"type":"text","text":"오늘","style":"title-1","color":"ink"}]},{"type":"frame","name":"스크롤 영역","dir":"V","w":"fill","h":"fill","pad":[0,"sp-16"],"clip":true,"children":[{"type":"ref","ref":"today-compact","args":{"tw":361,"bw":301,"aw":293,"rec":"1","hit":"hit-min"}}]},{"type":"instance","component":"BottomTabBar/Platform=iOS, Selected=오늘","w":"fill"}]}},"components":[{"set":"Button","description":"TbButton. 변형마다 고유 라벨(Primary 계획 추가 · Record 지금부터 기록 · Secondary 다시 시도 · Ghost 모두 보기 · Destructive 휴지통으로 옮기기), Loading은 진행형 라벨. 44 = control-h(body-strong), 36 = control-h-dense(label, 데스크톱 포인터 전용). Record는 화면에 하나, 신호색 면과 합쳐 하나.","matrix":{"template":"c-button","args":{},"axes":[{"name":"Variant","values":[{"value":"Primary","args":{"base":"ink","hov":"ink-2","hovOverlay":"","press":"ink-2","pressOverlay":"on-ink","fgBase":"on-ink","strokeBase":"","label":"계획 추가","loadingLabel":"추가하는 중","iconBase":"plus"}},{"value":"Record","args":{"base":"signal","hov":"signal-hover","hovOverlay":"","press":"signal-hover","pressOverlay":"ink","fgBase":"on-signal","strokeBase":"","label":"지금부터 기록","loadingLabel":"기록 시작하는 중","iconBase":"record"}},{"value":"Secondary","args":{"base":"surface","hov":"surface","hovOverlay":"ink","press":"surface","pressOverlay":"ink","fgBase":"ink","strokeBase":"line-strong","label":"다시 시도","loadingLabel":"다시 시도하는 중","iconBase":""}},{"value":"Ghost","args":{"base":"","hov":"","hovOverlay":"ink","press":"","pressOverlay":"ink","fgBase":"ink","strokeBase":"","label":"모두 보기","loadingLabel":"불러오는 중","iconBase":""}},{"value":"Destructive","args":{"base":"danger","hov":"danger","hovOverlay":"ink","press":"danger","pressOverlay":"ink","fgBase":"on-danger","strokeBase":"","label":"휴지통으로 옮기기","loadingLabel":"옮기는 중","iconBase":""}}]},{"name":"State","values":[{"value":"Default","args":{"fill":"{{base}}","overlay":"","ovo":"","stroke":"{{strokeBase}}","fg":"{{fgBase}}","text":"{{label}}","icon":"{{iconBase}}","focus":false,"loading":false}},{"value":"Hover","args":{"fill":"{{hov}}","overlay":"{{hovOverlay}}","ovo":0.06,"stroke":"{{strokeBase}}","fg":"{{fgBase}}","text":"{{label}}","icon":"{{iconBase}}","focus":false,"loading":false}},{"value":"Focus","args":{"fill":"{{base}}","overlay":"","ovo":"","stroke":"{{strokeBase}}","fg":"{{fgBase}}","text":"{{label}}","icon":"{{iconBase}}","focus":true,"loading":false}},{"value":"Pressed","args":{"fill":"{{press}}","overlay":"{{pressOverlay}}","ovo":0.1,"stroke":"{{strokeBase}}","fg":"{{fgBase}}","text":"{{label}}","icon":"{{iconBase}}","focus":false,"loading":false}},{"value":"Disabled","args":{"fill":"disabled-bg","overlay":"","ovo":"","stroke":"line","fg":"disabled-fg","text":"{{label}}","icon":"{{iconBase}}","focus":false,"loading":false}},{"value":"Loading","args":{"fill":"{{base}}","overlay":"","ovo":"","stroke":"{{strokeBase}}","fg":"{{fgBase}}","text":"{{loadingLabel}}","icon":"","focus":false,"loading":true}}]},{"name":"Size","values":[{"value":"44","args":{"h":"control-h","padX":"sp-16","ts":"body-strong","is":20}},{"value":"36","args":{"h":"control-h-dense","padX":"sp-12","ts":"label","is":16}}]}]}},{"set":"IconButton","description":"TbIconButton. 44×44(Android 48) 눌림 영역, 접근 이름 필수. 켜짐은 색이 아니라 굵은 모양 + 바탕으로.","matrix":{"template":"c-iconbtn","args":{},"axes":[{"name":"Variant","values":[{"value":"Plain","args":{"icon":"search","fillB":"","strokeB":"","iwB":""}},{"value":"Outlined","args":{"icon":"sliders","fillB":"","strokeB":"line-strong","iwB":""}},{"value":"Toggle On","args":{"icon":"bell","fillB":"surface-sunken","strokeB":"","iwB":2}}]},{"name":"State","values":[{"value":"Default","args":{"fill":"{{fillB}}","stroke":"{{strokeB}}","fg":"ink","iw":"{{iwB}}","focus":false}},{"value":"Focus","args":{"fill":"{{fillB}}","stroke":"{{strokeB}}","fg":"ink","iw":"{{iwB}}","focus":true}},{"value":"Disabled","args":{"fill":"{{fillB}}","stroke":"{{strokeB}}","fg":"disabled-fg","iw":"{{iwB}}","focus":false}}]}]}},{"set":"TextField","description":"TbTextField. 라벨은 입력 위에 늘 보이고, 오류는 아이콘 + 글자로 그 자리에 남는다. 모바일 입력 글자 16px.","matrix":{"template":"c-field","args":{},"axes":[{"name":"State","values":[{"value":"Default","args":{"lfg":"ink","fill":"surface","stroke":"line-strong","sw":1,"focus":false,"value":"주간 보고서 작성","vfg":"ink","hicon":"","helper":"기록 › 할 일에 들어가요","hfg":"muted"}},{"value":"Focus","args":{"lfg":"ink","fill":"surface","stroke":"ink","sw":1,"focus":true,"value":"주간 보고서 작성","vfg":"ink","hicon":"","helper":"기록 › 할 일에 들어가요","hfg":"muted"}},{"value":"Error","args":{"lfg":"ink","fill":"surface","stroke":"danger","sw":2,"focus":false,"value":"예: 주간 보고서 작성","vfg":"muted","hicon":"error","helper":"제목을 입력해 주세요","hfg":"danger"}},{"value":"Disabled","args":{"lfg":"disabled-fg","fill":"disabled-bg","stroke":"line","sw":1,"focus":false,"value":"주간 보고서 작성","vfg":"disabled-fg","hicon":"","helper":"로그인하면 고칠 수 있어요","hfg":"muted"}}]}]}},{"set":"Checkbox","description":"TbCheckbox. 완료는 채운 상자 + 체크 모양. 취소선·빨강을 쓰지 않는다(P6).","matrix":{"template":"c-check","args":{},"axes":[{"name":"State","values":[{"value":"Off","args":{"bf":"surface","bs":"line-strong","on":"","fg":"ink","focus":false}},{"value":"On","args":{"bf":"ink","bs":"ink","on":"1","fg":"ink","focus":false}},{"value":"Focus","args":{"bf":"surface","bs":"line-strong","on":"","fg":"ink","focus":true}},{"value":"Disabled","args":{"bf":"disabled-bg","bs":"line","on":"","fg":"disabled-fg","focus":false}}]}]}},{"set":"Switch","description":"TbSwitch. 켜짐은 손잡이 위치와 채운 트랙 두 가지로 알린다.","matrix":{"template":"c-switch","args":{},"axes":[{"name":"State","values":[{"value":"Off","args":{"fg":"ink","track":"surface-sunken","ts":"line-strong","kx":3,"knob":"muted"}},{"value":"On","args":{"fg":"ink","track":"ink","ts":"ink","kx":23,"knob":"on-ink"}},{"value":"Disabled","args":{"fg":"disabled-fg","track":"disabled-bg","ts":"line","kx":3,"knob":"disabled-fg"}}]}]}},{"set":"Segmented","description":"TbSegmented. 같은 내용의 보기 전환(radiogroup). 선택 = surface 항목 + 선 + 600.","matrix":{"template":"c-seg","args":{},"axes":[{"name":"Selected","values":[{"value":"모두","args":{"a":"on","b":"off","c":"off"}},{"value":"계획","args":{"a":"off","b":"on","c":"off"}},{"value":"실제","args":{"a":"off","b":"off","c":"on"}}]}]}},{"set":"Tabs","description":"TbTabs. 기록의 할 일·루틴·메모·다이어리. 높이 hit-min(웹·iOS 44) / hit-min-android(48). 선택 = ink 글자 600 + 아래 2px ink 막대.","matrix":{"template":"c-tabs","args":{},"axes":[{"name":"Platform","values":[{"value":"Web","args":{"hit":"hit-min"}},{"value":"Android","args":{"hit":"hit-min-android"}}]},{"name":"Selected","values":[{"value":"할 일","args":{"a":"on","b":"off","c":"off","d":"off"}},{"value":"루틴","args":{"a":"off","b":"on","c":"off","d":"off"}},{"value":"메모","args":{"a":"off","b":"off","c":"on","d":"off"}},{"value":"다이어리","args":{"a":"off","b":"off","c":"off","d":"on"}}]}]}},{"set":"ListRow","description":"TbListRow. 행 전체가 링크. 선택 = surface-sunken + 왼쪽 2px ink 막대 + 600.","matrix":{"template":"c-row","args":{},"axes":[{"name":"State","values":[{"value":"Default","args":{"fill":"surface","bar":"","w":400,"focus":false}},{"value":"Focus","args":{"fill":"surface","bar":"","w":400,"focus":true}},{"value":"Selected","args":{"fill":"surface-sunken","bar":"ink","w":600,"focus":false}}]}]}},{"set":"Chip","description":"TbChip. 켜짐은 체크 모양 + 바탕, 카테고리 색은 8px 표식과 이름으로만.","matrix":{"template":"c-chip","args":{},"axes":[{"name":"Variant","values":[{"value":"Filter Off","args":{"fill":"surface","stroke":"line-strong","sq":"","chk":"","x":"","label":"업무","w":500}},{"value":"Filter On","args":{"fill":"surface-sunken","stroke":"line-strong","sq":"","chk":"1","x":"","label":"업무","w":600}},{"value":"Input","args":{"fill":"surface","stroke":"line","sq":"","chk":"","x":"1","label":"디자인","w":500}},{"value":"Category","args":{"fill":"surface","stroke":"line","sq":"cat-slate","chk":"","x":"","label":"업무","w":500}}]}]}},{"set":"Badge","variant":"Type=Dot","description":"TbBadge. 안 읽음은 점 + 글자 + 숫자로 함께 알리고 배경색 차이를 쓰지 않는다.","node":{"type":"frame","name":"Badge","w":8,"h":8,"radius":"r-full","fill":"ink","children":[]}},{"set":"Badge","variant":"Type=Count","node":{"type":"frame","name":"Badge","dir":"H","h":16,"pad":[0,"sp-4"],"radius":"r-full","fill":"ink","align":"center","cross":"center","children":[{"type":"text","name":"Count","text":"3","style":"caption","weight":600,"color":"on-ink"}]}},{"set":"Badge","variant":"Type=Unread","node":{"type":"frame","name":"Badge","dir":"H","gap":"sp-4","cross":"center","children":[{"type":"ellipse","name":"점","w":8,"h":8,"fill":"ink"},{"type":"text","name":"Label","text":"안 읽음","style":"caption","weight":600,"color":"ink"},{"type":"frame","name":"수","dir":"H","h":16,"pad":[0,"sp-4"],"radius":"r-full","fill":"ink","align":"center","cross":"center","children":[{"type":"text","name":"Count","text":"3","style":"caption","weight":600,"color":"on-ink"}]}]}},{"set":"Badge","variant":"Type=Status","node":{"type":"frame","name":"Badge","dir":"H","h":20,"pad":[0,"sp-4"],"radius":"r-4","stroke":"line-strong","align":"center","cross":"center","children":[{"type":"text","name":"Label","text":"예시","style":"caption","color":"ink"}]}},{"set":"BottomTabBar","description":"TbBottomTabBar. 목적지 5개(오늘·플래너·기록·돌아보기·더보기). 웹 compact·iOS는 56 + safe-area, Android는 M3 navigation bar 80dp + 선택 알약.","matrix":{"template":"c-tabbar","args":{},"axes":[{"name":"Platform","values":[{"value":"Web","args":{"p":"web","safe":""}},{"value":"iOS","args":{"p":"web","safe":"1"}},{"value":"Android","args":{"p":"android","safe":""}}]},{"name":"Selected","values":[{"value":"오늘","args":{"s1":"on","s2":"off","s3":"off","s4":"off","s5":"off"}},{"value":"더보기","args":{"s1":"off","s2":"off","s3":"off","s4":"off","s5":"on"}}]}]}},{"set":"NavRail","description":"TbNavRail(medium·expanded). 위에 만들기, 목적지 5개. Android는 M3 rail 알약.","matrix":{"template":"c-rail","args":{},"axes":[{"name":"Platform","values":[{"value":"Web","args":{"p":"web"}},{"value":"Android","args":{"p":"android"}}]},{"name":"Selected","values":[{"value":"오늘","args":{"s1":"on","s2":"off","s3":"off","s4":"off","s5":"off"}},{"value":"기록","args":{"s1":"off","s2":"off","s3":"on","s4":"off","s5":"off"}}]}]}},{"set":"Sidebar","description":"TbSidebar(large ≥1200). 240px, 목적지 5개 + 더보기 묶음 펼침. 준비 중 화면은 넣지 않는다(D6).","matrix":{"template":"c-sidebar","args":{},"axes":[{"name":"Selected","values":[{"value":"오늘","args":{"s1":"on","s2":"off","s3":"off","s4":"off","s6":"off"}},{"value":"기록","args":{"s1":"off","s2":"off","s3":"on","s4":"off","s6":"off"}},{"value":"환경설정","args":{"s1":"off","s2":"off","s3":"off","s4":"off","s6":"on"}}]}]}},{"set":"TopBar","variant":"Type=Desktop","description":"TbTopBar. 검색은 모든 크기에서 보인다. 데스크톱은 입력 칸 모양(/ 단축키), compact는 아이콘 3개(검색·알림·만들기).","node":{"type":"frame","name":"TopBar","dir":"H","w":1200,"h":"topbar-h","pad":[0,"sp-40"],"gap":"sp-12","cross":"center","fill":"canvas","strokeBottom":"line","children":[{"type":"text","name":"Title","text":"오늘","style":"body-strong","color":"ink","w":"fill"},{"type":"frame","name":"검색","dir":"H","w":320,"h":"control-h-dense","pad":[0,"sp-12"],"gap":"sp-8","cross":"center","radius":"r-6","fill":"surface","stroke":"line-strong","children":[{"type":"icon","icon":"search","size":16,"color":"muted"},{"type":"text","text":"검색","style":"label","color":"muted","w":"fill"},{"type":"frame","name":"단축키","dir":"H","pad":[0,"sp-4"],"radius":"r-4","stroke":"line","children":[{"type":"text","text":"/","style":"caption","color":"muted"}]}]},{"type":"ref","ref":"bell-btn"},{"type":"ref","ref":"icon-btn","args":{"icon":"plus","label":"만들기","color":"ink","hit":"hit-min"}},{"type":"ref","ref":"avatar-user"}]}},{"set":"TopBar","variant":"Type=Compact","node":{"type":"frame","name":"TopBar","dir":"H","w":390,"h":"topbar-h-compact","pad":[0,"sp-4",0,"sp-16"],"gap":"sp-8","cross":"center","fill":"canvas","children":[{"type":"text","name":"Title","text":"오늘","style":"title-3","color":"ink","w":"fill"},{"type":"ref","ref":"icon-btn","args":{"icon":"search","label":"검색","color":"ink","hit":"hit-min"}},{"type":"ref","ref":"bell-btn"},{"type":"ref","ref":"icon-btn","args":{"icon":"plus","label":"만들기","color":"ink","hit":"hit-min"}}]}},{"set":"BottomSheet","variant":"Type=만들기","description":"TbBottomSheet. 만들기(+) 종류 고르기. 위 모서리 r-16, 손잡이, 아래 safe-area 포함. 기존 '새 글 작성'을 대체.","node":{"type":"frame","name":"BottomSheet","dir":"V","w":390,"pad":["sp-8","sp-16","sp-32","sp-16"],"gap":"sp-8","fill":"surface-raised","radiusTop":"r-16","shadow":"modal","children":[{"type":"frame","name":"손잡이","dir":"H","w":"fill","align":"center","children":[{"type":"rect","w":36,"h":4,"radius":"r-full","fill":"line-strong"}]},{"type":"frame","dir":"H","w":"fill","align":"between","cross":"center","children":[{"type":"text","name":"Title","text":"만들기","style":"title-3","color":"ink"},{"type":"ref","ref":"icon-btn","args":{"icon":"close","label":"닫기","color":"ink","hit":"hit-min"}}]},{"type":"ref","ref":"sheet-option","args":{"icon":"calendar","label":"일정","desc":"시간을 정해 계획해요"}},{"type":"ref","ref":"sheet-option","args":{"icon":"checkmark","label":"할 일","desc":"기한과 함께 적어 둬요"}},{"type":"ref","ref":"sheet-option","args":{"icon":"routine","label":"루틴","desc":"반복할 습관을 정해요"}},{"type":"ref","ref":"sheet-option","args":{"icon":"note","label":"메모","desc":"떠오른 생각을 바로 적어요"}},{"type":"ref","ref":"sheet-option","args":{"icon":"book","label":"다이어리","desc":"하루를 돌아보며 써요"}}]}},{"set":"Dialog","variant":"Type=삭제 확인","description":"TbDialog. 결과를 문장으로 설명하고, 실행 버튼에 동사를 쓴다. Destructive는 대화상자 안에서만.","node":{"type":"frame","name":"Dialog","dir":"V","w":340,"pad":"sp-24","gap":"sp-16","radius":"r-16","fill":"surface-raised","shadow":"modal","children":[{"type":"text","name":"Title","text":"할 일을 휴지통으로 옮길까요?","style":"title-3","color":"ink","w":"fill"},{"type":"text","name":"Body","text":"'주간 보고서 작성'이 휴지통으로 가요. 휴지통에서 다시 꺼낼 수 있어요.","style":"body","color":"ink-2","w":"fill"},{"type":"frame","dir":"H","w":"fill","gap":"sp-8","align":"end","children":[{"type":"instance","component":"Button/Variant=Secondary, State=Default, Size=44","texts":{"Label":"취소"}},{"type":"instance","component":"Button/Variant=Destructive, State=Default, Size=44"}]}]}},{"set":"Toast","description":"TbToast. 성공·되돌리기만. 오류는 사라지는 토스트가 아니라 그 자리 안내로.","matrix":{"template":"c-toast","args":{},"axes":[{"name":"Tone","values":[{"value":"Success","args":{"icon":"success","msg":"주간 보고서 작성을 저장했어요","action":""}},{"value":"Undo","args":{"icon":"","msg":"할 일 1개를 휴지통으로 옮겼어요","action":"되돌리기"}}]}]}},{"set":"InlineNotice","description":"TbBanner. 저장 위치·데이터 출처를 사실대로 알린다(P7). 한 화면에 하나.","matrix":{"template":"c-notice","args":{},"axes":[{"name":"Tone","values":[{"value":"Local","args":{"icon":"device","c":"line-strong","body":"이 기기에만 저장돼요 · 로그인하면 계정에 저장돼요","action":"로그인"}},{"value":"Demo","args":{"icon":"info","c":"info","body":"예시 데이터예요. 실제 기록이 아니에요","action":""}},{"value":"Unconnected","args":{"icon":"info","c":"line-strong","body":"아직 연결되지 않은 기능이에요. 화면은 볼 수 있지만 실행하면 결과가 나오지 않아요","action":""}},{"value":"Offline","args":{"icon":"cloudOff","c":"warning","body":"연결이 끊겼어요. 변경 3개를 보내지 못하고 기다리는 중이에요","action":"보기"}},{"value":"Danger","args":{"icon":"error","c":"danger","body":"목록을 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요","action":"다시 시도"}},{"value":"Success","args":{"icon":"success","c":"success","body":"계정으로 옮겼어요","action":""}}]}]}},{"set":"StateView","variant":"State=Empty","description":"TbStateView. 로딩은 정적 막대(반짝임 없음), 빈 상태는 눈금 모티프 + 행동 하나, 오류는 원인과 다음 할 일.","node":{"type":"frame","name":"StateView","dir":"V","w":358,"pad":["sp-48","sp-24"],"gap":"sp-12","cross":"center","radius":"r-10","fill":"surface","stroke":"line","children":[{"type":"frame","name":"눈금 그림 48","w":48,"h":32,"children":[{"type":"rect","abs":{"x":2,"y":4},"w":2,"h":24,"fill":"muted"},{"type":"rect","abs":{"x":14,"y":18},"w":2,"h":10,"fill":"muted"},{"type":"rect","abs":{"x":26,"y":12},"w":2,"h":16,"fill":"muted"},{"type":"rect","abs":{"x":38,"y":18},"w":2,"h":10,"fill":"muted"},{"type":"rect","abs":{"x":0,"y":30},"w":48,"h":1,"fill":"line-strong"}]},{"type":"text","name":"Title","text":"오늘 계획한 일이 없어요","style":"title-3","color":"ink","align":"center","w":"fill"},{"type":"text","name":"Body","text":"시간을 정해 두면 실제 기록과 나란히 볼 수 있어요","style":"label","color":"muted","align":"center","w":"fill"},{"type":"instance","component":"Button/Variant=Primary, State=Default, Size=44"}]}},{"set":"StateView","variant":"State=Loading","node":{"type":"frame","name":"StateView","dir":"V","w":358,"pad":["sp-24","sp-24"],"gap":"sp-12","radius":"r-10","fill":"surface","stroke":"line","children":[{"type":"rect","name":"자리 막대","w":"fill","h":16,"radius":"r-4","fill":"surface-sunken"},{"type":"rect","name":"자리 막대","w":"fill","h":16,"radius":"r-4","fill":"surface-sunken"},{"type":"rect","name":"자리 막대","w":200,"h":16,"radius":"r-4","fill":"surface-sunken"},{"type":"text","name":"Body","text":"할 일을 불러오는 중이에요","style":"caption","color":"muted"}]}},{"set":"StateView","variant":"State=Error","node":{"type":"frame","name":"StateView","dir":"V","w":358,"pad":["sp-48","sp-24"],"gap":"sp-12","cross":"center","radius":"r-10","fill":"surface","stroke":"line","children":[{"type":"icon","icon":"error","size":24,"color":"danger"},{"type":"text","name":"Title","text":"할 일을 불러오지 못했어요","style":"title-3","color":"ink","align":"center","w":"fill"},{"type":"text","name":"Body","text":"연결을 확인한 뒤 다시 시도해 주세요. 지금까지 쓴 내용은 그대로 있어요","style":"label","color":"ink-2","align":"center","w":"fill"},{"type":"instance","component":"Button/Variant=Secondary, State=Default, Size=44"}]}},{"set":"TimeRuler","description":"TbTimeRuler 한 시간 조각(1시간 64px). 정시 10 · 30분 6 · 15·45분 4px 눈금, 시각은 caption 탭형 숫자. 인스턴스 폭을 바꾸면 정시 선이 늘어난다.","matrix":{"template":"c-hour","args":{},"axes":[{"name":"Col","values":[{"value":"56","args":{"tw":48,"cw":56,"lw":344}},{"value":"48","args":{"tw":40,"cw":48,"lw":352}}]}]}},{"set":"NowLine","description":"TbNowLine. 2px signal + 원형 머리 8 + 현재 시각. Actual 채움을 지날 때 보이도록 양옆 1px canvas 띠(모든 모드 같은 규칙).","matrix":{"template":"c-now","args":{},"axes":[{"name":"Col","values":[{"value":"56","args":{"tw":48,"cw":56,"lw":344,"hx":52}},{"value":"48","args":{"tw":40,"cw":48,"lw":352,"hx":44}}]}]}},{"set":"PlanBlock","description":"TbPlanBlock. 1.5px dashed plan 윤곽(4/3), 왼쪽 4px 카테고리 막대, '계획' 글자. 선택은 점선을 실선으로 바꾸지 않고 바깥 링을 더한다.","matrix":{"template":"c-plan","args":{},"axes":[{"name":"State","values":[{"value":"Default","args":{"fill":"","stroke":"plan","sel":false}},{"value":"Hover","args":{"fill":"plan-fill","stroke":"ink","sel":false}},{"value":"Selected","args":{"fill":"","stroke":"plan","sel":true}}]}]}},{"set":"ActualBlock","description":"TbActualBlock. ink 채움 + on-ink 글자 + '실제' 글자. 기록 중은 signal-tint + 왼쪽 2px signal + 녹화 점 + '기록 중'.","matrix":{"template":"c-actual","args":{},"axes":[{"name":"Type","values":[{"value":"Default","args":{"fill":"ink","side":"","bar":4,"fg":"on-ink","rec":"","meta":"실제 09:10–10:05"}},{"value":"Recording","args":{"fill":"signal-tint","side":"signal","bar":"","fg":"ink","rec":"1","meta":"기록 중 00:42"}}]}]}},{"set":"RecordingBar","variant":"State=기록 중","description":"TbRecordingBar. 어느 화면에서나 기록 중임을 알리고 멈춘다. 신호색 면은 이 바 하나. 경과 시간은 탭형 숫자.","node":{"type":"frame","name":"RecordingBar","dir":"H","w":390,"h":64,"pad":[0,"sp-16"],"gap":"sp-12","cross":"center","fill":"signal-tint","strokeTop":"signal","children":[{"type":"ellipse","name":"녹화 점","w":10,"h":10,"fill":"signal"},{"type":"frame","dir":"V","w":"fill","children":[{"type":"text","text":"기록 중","style":"caption","weight":600,"color":"ink"},{"type":"text","name":"Title","text":"디자인 검토","style":"label","color":"ink","w":"fill","truncate":true}]},{"type":"text","name":"Elapsed","text":"00:42:18","style":"title-3","color":"ink"},{"type":"frame","name":"정지","dir":"H","h":"control-h","pad":[0,"sp-12"],"gap":"sp-8","cross":"center","radius":"r-6","fill":"surface","stroke":"line-strong","children":[{"type":"icon","icon":"stop","size":16,"color":"ink"},{"type":"text","text":"정지","style":"body-strong","color":"ink"}]}]}},{"set":"Fab","variant":"Type=Extended","description":"Android 오늘 화면의 '지금부터 기록' Extended FAB(M3). 신호색, r-16, 높이 56.","node":{"type":"frame","name":"Fab","dir":"H","h":56,"pad":[0,"sp-20",0,"sp-16"],"gap":"sp-12","cross":"center","radius":"r-16","fill":"signal","shadow":"overlay","children":[{"type":"icon","icon":"record","size":24,"color":"on-signal"},{"type":"text","name":"Label","text":"지금부터 기록","style":"body-strong","color":"on-signal"}]}}],"pages":[{"name":"00 원칙","builtin":"cover","frames":[]},{"name":"01 토큰","builtin":"tokens","frames":[]},{"name":"02 컴포넌트","builtin":"components","frames":[]},{"name":"03 웹 데스크톱","frames":[{"name":"웹 1440 · 오늘 (/)","w":1440,"h":1024,"themeVariants":["dark","high-contrast"],"node":{"type":"frame","dir":"H","fill":"canvas","clip":true,"children":[{"type":"instance","component":"Sidebar/Selected=오늘","h":"fill"},{"type":"frame","name":"본문","dir":"V","w":"fill","h":"fill","children":[{"type":"instance","component":"TopBar/Type=Desktop","w":"fill","texts":{"Title":"오늘"}},{"type":"frame","name":"내용","dir":"V","w":"fill","h":"fill","pad":["sp-32","sp-40"],"gap":"sp-24","clip":true,"children":[{"type":"frame","name":"머리","dir":"H","w":"fill","align":"between","cross":"end","children":[{"type":"frame","dir":"V","gap":"sp-4","children":[{"type":"text","text":"12월 18일 (금)","style":"label","color":"muted"},{"type":"frame","dir":"H","gap":"sp-16","cross":"baseline","children":[{"type":"text","name":"현재 시각(tnum)","text":"10:40","style":"display","color":"ink"},{"type":"text","name":"요약(tnum)","text":"실제 1시간 30분 · 계획 3시간 15분","style":"label","color":"ink-2"}]}]},{"type":"frame","dir":"H","gap":"sp-8","cross":"center","children":[{"type":"ref","ref":"icon-btn","args":{"icon":"chevronLeft","label":"어제","color":"ink","hit":"hit-min"}},{"type":"instance","component":"Button/Variant=Ghost, State=Default, Size=44","texts":{"Label":"오늘"}},{"type":"ref","ref":"icon-btn","args":{"icon":"chevronRight","label":"내일","color":"ink","hit":"hit-min"}},{"type":"instance","component":"Button/Variant=Record, State=Default, Size=44","name":"지금부터 기록(주 행동, 단축키 R)"}]}]},{"type":"instance","component":"InlineNotice/Tone=Local","w":"fill"},{"type":"frame","name":"보기 전환","dir":"H","w":"fill","align":"between","cross":"center","children":[{"type":"instance","component":"Segmented/Selected=모두"},{"type":"ref","ref":"legend"}]},{"type":"frame","name":"두 열","dir":"H","w":"fill","gap":"sp-24","children":[{"type":"frame","name":"타임라인(8열)","dir":"V","w":800,"pad":"sp-20","gap":"sp-12","fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"frame","name":"열 머리","dir":"H","w":"fill","pad":[0,0,0,68],"gap":"sp-12","children":[{"type":"text","text":"계획","style":"label","weight":600,"color":"muted","w":330},{"type":"text","text":"실제","style":"label","weight":600,"color":"muted","w":330}]},{"type":"ref","ref":"timeline-wide"}]},{"type":"frame","name":"오른쪽(4열)","dir":"V","w":"fill","gap":"sp-16","children":[{"type":"frame","name":"오늘 할 일","dir":"V","w":"fill","pad":["sp-4","sp-20","sp-8","sp-20"],"fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"ref","ref":"section-head","args":{"title":"오늘 할 일 3","action":"모두 보기","hit":"hit-min"}},{"type":"ref","ref":"check-i","args":{"s":"Off","label":"주간 보고서 작성","hit":"hit-min"}},{"type":"ref","ref":"check-i","args":{"s":"Off","label":"디자인 검토 메모 정리","hit":"hit-min"}},{"type":"ref","ref":"check-i","args":{"s":"On","label":"장보기","hit":"hit-min"}}]},{"type":"frame","name":"루틴","dir":"V","w":"fill","pad":["sp-4","sp-20","sp-8","sp-20"],"fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"ref","ref":"section-head","args":{"title":"루틴","action":"모두 보기","hit":"hit-min"}},{"type":"ref","ref":"check-i","args":{"s":"On","label":"물 2L","hit":"hit-min"}},{"type":"ref","ref":"check-i","args":{"s":"Off","label":"독서 30분","hit":"hit-min"}},{"type":"ref","ref":"check-i","args":{"s":"Off","label":"운동 30분","hit":"hit-min"}}]},{"type":"frame","name":"빠른 메모","dir":"V","w":"fill","pad":"sp-20","gap":"sp-12","fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"text","text":"빠른 메모","style":"title-3","color":"ink"},{"type":"frame","name":"입력","dir":"H","w":"fill","h":"control-h","pad":[0,"sp-12"],"cross":"center","radius":"r-6","fill":"surface","stroke":"line-strong","children":[{"type":"text","text":"떠오른 생각을 적어 두세요","style":"body","color":"muted","w":"fill"}]},{"type":"instance","component":"Button/Variant=Secondary, State=Default, Size=36","texts":{"Label":"메모 저장"}}]}]}]}]}]}]}},{"name":"웹 1440 · 기록 › 할 일 (/tasks)","w":1440,"h":900,"node":{"type":"frame","dir":"H","fill":"canvas","clip":true,"children":[{"type":"instance","component":"Sidebar/Selected=기록","h":"fill"},{"type":"frame","name":"본문","dir":"V","w":"fill","h":"fill","children":[{"type":"instance","component":"TopBar/Type=Desktop","w":"fill","texts":{"Title":"기록"}},{"type":"frame","name":"목록·상세","dir":"H","w":"fill","h":"fill","children":[{"type":"frame","name":"목록","dir":"V","w":440,"h":"fill","pad":["sp-32","sp-24"],"gap":"sp-16","strokeRight":"line","children":[{"type":"text","text":"기록","style":"title-1","color":"ink"},{"type":"instance","component":"Tabs/Platform=Web, Selected=할 일","w":"fill"},{"type":"frame","name":"필터","dir":"H","gap":"sp-8","children":[{"type":"instance","component":"Chip/Variant=Filter On","texts":{"Label":"오늘"}},{"type":"instance","component":"Chip/Variant=Filter Off","texts":{"Label":"업무"}},{"type":"instance","component":"Chip/Variant=Filter Off","texts":{"Label":"개인"}}]},{"type":"frame","name":"할 일 목록","dir":"V","w":"fill","stroke":"line","radius":"r-10","clip":true,"children":[{"type":"instance","component":"ListRow/State=Selected","w":"fill","texts":{"Title":"주간 보고서 작성","Meta":"오늘 17:00까지 · 업무"}},{"type":"instance","component":"ListRow/State=Default","w":"fill","texts":{"Title":"디자인 검토 메모 정리","Meta":"오늘 · 업무"}},{"type":"instance","component":"ListRow/State=Focus","w":"fill","texts":{"Title":"장보기","Meta":"오늘 · 개인"}},{"type":"instance","component":"ListRow/State=Default","w":"fill","texts":{"Title":"독서 기록 남기기","Meta":"내일 · 개인"}}]}]},{"type":"frame","name":"상세","dir":"V","w":"fill","h":"fill","pad":["sp-32","sp-40"],"gap":"sp-24","children":[{"type":"text","text":"기록 › 할 일","style":"caption","color":"muted"},{"type":"frame","dir":"H","w":"fill","align":"between","cross":"center","children":[{"type":"text","text":"주간 보고서 작성","style":"title-1","color":"ink"},{"type":"frame","dir":"H","gap":"sp-8","children":[{"type":"instance","component":"Button/Variant=Secondary, State=Default, Size=36","texts":{"Label":"편집"}},{"type":"instance","component":"IconButton/Variant=Plain, State=Default","name":"더 많은 행동"}]}]},{"type":"instance","component":"Chip/Variant=Category","texts":{"Label":"업무"}},{"type":"frame","name":"속성","dir":"V","w":"fill","children":[{"type":"ref","ref":"kv-row","args":{"k":"기한","v":"오늘 17:00"}},{"type":"ref","ref":"kv-row","args":{"k":"예상 시간","v":"1시간"}},{"type":"ref","ref":"kv-row","args":{"k":"반복","v":"없음"}},{"type":"ref","ref":"kv-row","args":{"k":"메모","v":"월요일 회의 전에 공유"}}]},{"type":"frame","name":"기록","dir":"V","w":"fill","gap":"sp-12","children":[{"type":"text","text":"실제 기록","style":"title-3","color":"ink"},{"type":"text","text":"아직 이 할 일로 기록한 시간이 없어요","style":"label","color":"muted"},{"type":"instance","component":"Button/Variant=Record, State=Default, Size=44","texts":{"Label":"이 할 일로 기록 시작"}}]}]}]}]}]}},{"name":"웹 1440 · 환경설정 › 화면과 테마 (/settings/theme)","w":1440,"h":900,"node":{"type":"frame","dir":"H","fill":"canvas","clip":true,"children":[{"type":"instance","component":"Sidebar/Selected=환경설정","h":"fill"},{"type":"frame","name":"본문","dir":"V","w":"fill","h":"fill","children":[{"type":"instance","component":"TopBar/Type=Desktop","w":"fill","texts":{"Title":"환경설정"}},{"type":"frame","name":"내용","dir":"H","w":"fill","h":"fill","pad":["sp-32","sp-40"],"gap":"sp-24","children":[{"type":"frame","name":"구역 목록 · 4묶음","dir":"V","w":280,"pad":"sp-8","fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"ref","ref":"set-head","args":{"t":"계정"}},{"type":"ref","ref":"set-off","args":{"t":"프로필"}},{"type":"ref","ref":"set-off","args":{"t":"보안"}},{"type":"ref","ref":"set-off","args":{"t":"도움말·문의"}},{"type":"ref","ref":"set-head","args":{"t":"화면과 테마"}},{"type":"ref","ref":"set-on","args":{"t":"테마 모드"}},{"type":"ref","ref":"set-off","args":{"t":"기본 설정"}},{"type":"ref","ref":"set-off","args":{"t":"오늘 화면 구성"}},{"type":"ref","ref":"set-off","args":{"t":"고정 항목"}},{"type":"ref","ref":"set-off","args":{"t":"작성 양식"}},{"type":"ref","ref":"set-head","args":{"t":"알림과 연동"}},{"type":"ref","ref":"set-off","args":{"t":"알림"}},{"type":"ref","ref":"set-off","args":{"t":"자동화"}},{"type":"ref","ref":"set-head","args":{"t":"데이터와 개인정보"}},{"type":"ref","ref":"set-off","args":{"t":"백업·내보내기"}},{"type":"ref","ref":"set-off","args":{"t":"카테고리"}},{"type":"ref","ref":"set-off","args":{"t":"휴지통"}}]},{"type":"frame","name":"테마 모드","dir":"V","w":"fill","gap":"sp-24","children":[{"type":"frame","dir":"V","gap":"sp-4","children":[{"type":"text","text":"테마 모드","style":"title-2","color":"ink"},{"type":"text","text":"화면 밝기와 대비를 골라요. 강조색은 하나로 정해져 있어요.","style":"label","color":"muted"}]},{"type":"frame","name":"모드 고르기(radiogroup)","dir":"H","w":"fill","gap":"sp-16","children":[{"type":"ref","ref":"mode-card-off","args":{"mode":"light","label":"시스템 따르기"}},{"type":"ref","ref":"mode-card-on","args":{"mode":"light","label":"라이트"}},{"type":"ref","ref":"mode-card-off","args":{"mode":"dark","label":"다크"}},{"type":"ref","ref":"mode-card-off","args":{"mode":"high-contrast","label":"고대비"}}]},{"type":"frame","name":"실시간 미리보기","dir":"V","w":"fill","pad":"sp-20","gap":"sp-12","fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"text","text":"미리보기","style":"title-3","color":"ink"},{"type":"ref","ref":"timeline-compact","args":{"tw":560,"bw":500,"aw":492}}]},{"type":"frame","name":"적용","dir":"H","w":"fill","gap":"sp-8","cross":"center","children":[{"type":"instance","component":"Button/Variant=Ghost, State=Default, Size=44","texts":{"Label":"기본값 복원"}},{"type":"text","text":"저장 위치: 이 기기 · 로그인하면 계정에 저장돼요","style":"caption","color":"muted","w":"fill"},{"type":"instance","component":"Button/Variant=Secondary, State=Default, Size=44","texts":{"Label":"취소"}},{"type":"instance","component":"Button/Variant=Primary, State=Default, Size=44","texts":{"Label":"적용"},"hide":["Icon"]}]}]}]}]}]}}]},{"name":"04 웹 모바일","frames":[{"name":"웹 390 · 오늘 (/)","w":390,"h":844,"node":{"type":"ref","ref":"web-today-390","args":{"abs":""}}},{"name":"웹 390 · 더보기 (/more)","w":390,"h":844,"node":{"type":"frame","dir":"V","fill":"canvas","clip":true,"children":[{"type":"instance","component":"TopBar/Type=Compact","w":"fill","texts":{"Title":"더보기"}},{"type":"frame","name":"스크롤 영역","dir":"V","w":"fill","h":"fill","pad":["sp-8","sp-16"],"gap":"sp-24","children":[{"type":"frame","name":"계정 · 로그아웃","dir":"H","w":"fill","h":"row-h-2line","pad":[0,"sp-16"],"gap":"sp-12","cross":"center","fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"frame","dir":"H","w":40,"h":40,"radius":"r-full","fill":"surface-sunken","align":"center","cross":"center","children":[{"type":"icon","icon":"user","size":20,"color":"muted"}]},{"type":"frame","dir":"V","w":"fill","gap":"sp-2","children":[{"type":"text","text":"로그인","style":"body-strong","color":"ink"},{"type":"text","text":"이 브라우저에만 저장 중","style":"caption","color":"muted"}]},{"type":"icon","icon":"chevronRight","size":16,"color":"muted"}]},{"type":"frame","name":"묶음 · 하위 영역","dir":"V","w":"fill","fill":"surface","stroke":"line","radius":"r-10","clip":true,"children":[{"type":"ref","ref":"more-row","args":{"icon":"briefcase","label":"커리어","line":"line"}},{"type":"ref","ref":"more-row","args":{"icon":"archive","label":"업무·프로젝트","line":"line"}},{"type":"ref","ref":"more-row","args":{"icon":"users","label":"소셜","line":"line"}},{"type":"ref","ref":"more-row","args":{"icon":"tag","label":"태그","line":""}}]},{"type":"frame","name":"묶음 · 관리","dir":"V","w":"fill","fill":"surface","stroke":"line","radius":"r-10","clip":true,"children":[{"type":"ref","ref":"more-row","args":{"icon":"trash","label":"휴지통","line":"line"}},{"type":"ref","ref":"more-row","args":{"icon":"settings","label":"환경설정","line":"line"}},{"type":"ref","ref":"more-row","args":{"icon":"help","label":"도움말·문의","line":""}}]},{"type":"text","text":"버전 0.1.0 · 약관·정책","style":"caption","color":"muted"}]},{"type":"instance","component":"BottomTabBar/Platform=Web, Selected=더보기","w":"fill"}]}},{"name":"웹 390 · 만들기 시트","w":390,"h":844,"node":{"type":"frame","fill":"canvas","clip":true,"children":[{"type":"ref","ref":"web-today-390","args":{"abs":{"x":0,"y":0}}},{"type":"rect","name":"막(scrim)","abs":{"x":0,"y":0},"w":390,"h":844,"fill":"scrim"},{"type":"frame","name":"시트 자리(아래 정렬)","dir":"V","w":390,"h":844,"align":"end","abs":{"x":0,"y":0},"children":[{"type":"instance","component":"BottomSheet/Type=만들기","w":"fill"}]}]}},{"name":"기존 vs 변경 · 오늘/홈 390","w":"hug","h":"hug","node":{"type":"frame","dir":"H","pad":"sp-48","gap":"sp-48","fill":"canvas","children":[{"type":"frame","name":"기존","dir":"V","w":390,"gap":"sp-16","children":[{"type":"text","text":"기존 · 홈 (/)","style":"title-2","color":"ink"},{"type":"text","text":"구조 비교 도식이며 기존 색·글꼴을 재현하지 않았어요. 출처: INFORMATION_ARCHITECTURE 12-1, UI_AUDIT","style":"caption","color":"muted","w":"fill"},{"type":"frame","name":"기존 구조 도식 390","dir":"V","w":390,"h":844,"pad":"sp-16","gap":"sp-8","fill":"surface","stroke":"line-strong","clip":true,"children":[{"type":"ref","ref":"old-box","args":{"n":"1","t":"☰ 오늘의 리듬을 시작해요 / [새 글 작성] — 헤더 두 줄, 검색·알림 없음"}},{"type":"ref","ref":"old-box","args":{"n":"2","t":"사용자 유형을 골라 보세요 [x] — 첫 화면을 차지하는 배너"}},{"type":"ref","ref":"old-box","args":{"n":"3","t":"빠른 기록 [__________] [저장]"}},{"type":"ref","ref":"old-box","args":{"n":"4","t":"[일정 추가] [루틴 확인] [회고] … 행동 8개 이상이 경쟁"}},{"type":"ref","ref":"old-box","args":{"n":"5","t":"오늘 한눈에 3h · 60% · 2/5 — 숫자의 뜻이 바로 보이지 않음"}},{"type":"ref","ref":"old-box","args":{"n":"6","t":"위젯 13종(실제·시연 혼합)이 첫 화면 아래로 밀림"}},{"type":"ref","ref":"old-box","args":{"n":"7","t":"계획 대비 실제는 다른 화면(/planner/daily)에 있음"}},{"type":"frame","name":"8 떠 있는 채팅 버튼(본문을 가림)","dir":"H","w":48,"h":48,"radius":"r-full","fill":"ink-2","align":"center","cross":"center","abs":{"x":326,"y":780},"children":[{"type":"icon","icon":"message","size":20,"color":"on-ink"}]}]}]},{"type":"frame","name":"변경","dir":"V","w":390,"gap":"sp-16","children":[{"type":"text","text":"변경 · 오늘 (/)","style":"title-2","color":"ink"},{"type":"text","text":"홈과 일간 플래너를 합친 '오늘'. 주 행동은 '지금부터 기록' 하나.","style":"caption","color":"muted","w":"fill"},{"type":"ref","ref":"web-today-390","args":{"abs":""}}]},{"type":"frame","name":"바뀐 점","dir":"V","w":360,"gap":"sp-4","children":[{"type":"text","text":"바뀐 점","style":"title-2","color":"ink"},{"type":"ref","ref":"change-row","args":{"n":"1","old":"헤더 두 줄 · 햄버거 · 새 글 작성","new":"한 줄 헤더: 제목 + 검색·알림·만들기(+), 메뉴는 하단 탭 5"}},{"type":"ref","ref":"change-row","args":{"n":"2","old":"유형 고르기 배너","new":"첫 화면에서 빼고 환경설정 › 프로필에서 다시 고르기"}},{"type":"ref","ref":"change-row","args":{"n":"3","old":"빠른 기록 입력","new":"'지금부터 기록' 하나가 주 행동(신호색)"}},{"type":"ref","ref":"change-row","args":{"n":"4","old":"행동 8개 이상","new":"만들기(+) 시트 하나로 종류 고르기"}},{"type":"ref","ref":"change-row","args":{"n":"5","old":"3h · 60% · 2/5","new":"현재 시각과 '실제 1시간 30분 · 계획 3시간 15분'을 탭형 숫자로"}},{"type":"ref","ref":"change-row","args":{"n":"6","old":"위젯 13종, 실제·시연 혼합","new":"오늘 할 일·루틴 체크만. 시연 데이터는 '예시' 안내로 분리"}},{"type":"ref","ref":"change-row","args":{"n":"7","old":"계획 대비 실제는 다른 화면","new":"오늘 화면에 계획(점선)·실제(채움)·지금선 타임라인"}},{"type":"ref","ref":"change-row","args":{"n":"8","old":"떠 있는 채팅 버튼","new":"제거. 채팅은 더보기 › 소셜, 알림 배지로 진입"}}]}]}}]},{"name":"05 iOS","frames":[{"name":"iOS 393 · 오늘 (large title)","w":393,"h":852,"themeVariants":["dark"],"node":{"type":"ref","ref":"ios-today","args":{"abs":""}}},{"name":"iOS 393 · 만들기 시트 (중간 높이)","w":393,"h":852,"node":{"type":"frame","fill":"canvas","clip":true,"children":[{"type":"ref","ref":"ios-today","args":{"abs":{"x":0,"y":0}}},{"type":"rect","name":"막(scrim)","abs":{"x":0,"y":0},"w":393,"h":852,"fill":"scrim"},{"type":"frame","name":"시트 자리(중간 높이 detent, 아래 정렬)","dir":"V","w":393,"h":852,"align":"end","abs":{"x":0,"y":0},"children":[{"type":"instance","component":"BottomSheet/Type=만들기","w":"fill"}]}]}},{"name":"iOS 393 · 설정 › 화면과 테마","w":393,"h":852,"node":{"type":"frame","dir":"V","fill":"canvas","clip":true,"children":[{"type":"ref","ref":"status-ios"},{"type":"frame","name":"내비게이션 바(inline 제목)","dir":"H","w":"fill","h":"hit-min","pad":[0,"sp-8"],"cross":"center","children":[{"type":"frame","name":"뒤로: 환경설정","dir":"H","w":120,"h":"hit-min","gap":"sp-2","cross":"center","children":[{"type":"icon","icon":"chevronLeft","size":24,"color":"ink"},{"type":"text","text":"환경설정","style":"body","color":"ink"}]},{"type":"text","text":"화면과 테마","style":"body-strong","color":"ink","align":"center","w":"fill"},{"type":"frame","name":"균형 맞춤","w":120,"h":8}]},{"type":"frame","name":"스크롤 영역(inset grouped)","dir":"V","w":"fill","h":"fill","pad":["sp-16","sp-16"],"gap":"sp-8","clip":true,"children":[{"type":"text","text":"테마 모드","style":"caption","weight":600,"color":"muted"},{"type":"frame","name":"모드 목록","dir":"V","w":"fill","fill":"surface","stroke":"line","radius":"r-10","clip":true,"children":[{"type":"ref","ref":"ios-mode-row","args":{"mode":"light","label":"시스템 따르기","on":"","line":"line"}},{"type":"ref","ref":"ios-mode-row","args":{"mode":"light","label":"라이트","on":"1","line":"line"}},{"type":"ref","ref":"ios-mode-row","args":{"mode":"dark","label":"다크","on":"","line":"line"}},{"type":"ref","ref":"ios-mode-row","args":{"mode":"high-contrast","label":"고대비","on":"","line":""}}]},{"type":"text","text":"강조색은 하나로 정해져 있어요. 예전 강조색 설정은 기본값으로 바뀌어요.","style":"caption","color":"muted","w":"fill"},{"type":"frame","name":"간격","w":8,"h":8},{"type":"text","text":"표시","style":"caption","weight":600,"color":"muted"},{"type":"frame","name":"표시 목록","dir":"V","w":"fill","pad":[0,"sp-16"],"fill":"surface","stroke":"line","radius":"r-10","children":[{"type":"frame","name":"글자 크기","dir":"H","w":"fill","h":"row-h","cross":"center","strokeBottom":"line","children":[{"type":"text","text":"글자 크기","style":"body","color":"ink","w":"fill"},{"type":"text","text":"시스템 따르기","style":"body","color":"muted"},{"type":"icon","icon":"chevronRight","size":16,"color":"muted"}]},{"type":"instance","component":"Switch/State=Off","w":"fill","texts":{"Label":"동작 줄이기"}}]},{"type":"frame","name":"간격","w":8,"h":8},{"type":"instance","component":"InlineNotice/Tone=Local","w":"fill"}]},{"type":"instance","component":"BottomTabBar/Platform=iOS, Selected=더보기","w":"fill"}]}}]},{"name":"06 Android","frames":[{"name":"Android 412 · 오늘 (compact, Extended FAB)","w":412,"h":915,"node":{"type":"frame","fill":"canvas","clip":true,"children":[{"type":"frame","name":"화면","dir":"V","w":412,"h":915,"fill":"canvas","abs":{"x":0,"y":0},"children":[{"type":"ref","ref":"status-android"},{"type":"frame","name":"상단 앱 바(M3 small, 왼쪽 정렬 제목)","dir":"H","w":"fill","h":"topbar-h","pad":[0,"sp-4",0,"sp-16"],"gap":"sp-8","cross":"center","children":[{"type":"text","text":"오늘","style":"title-2","color":"ink","w":"fill"},{"type":"frame","dir":"H","w":"hit-min-android","h":"hit-min-android","align":"center","cross":"center","children":[{"type":"icon","icon":"search","size":24,"color":"ink"}]},{"type":"frame","dir":"H","w":"hit-min-android","h":"hit-min-android","align":"center","cross":"center","children":[{"type":"icon","icon":"bell","size":24,"color":"ink"}]},{"type":"frame","dir":"H","w":"hit-min-android","h":"hit-min-android","align":"center","cross":"center","children":[{"type":"icon","icon":"plus","size":24,"color":"ink"}]}]},{"type":"frame","name":"스크롤 영역","dir":"V","w":"fill","h":"fill","pad":["sp-8","sp-16"],"clip":true,"children":[{"type":"ref","ref":"today-compact","args":{"tw":380,"bw":320,"aw":312,"rec":"","hit":"hit-min-android"}}]},{"type":"instance","component":"BottomTabBar/Platform=Android, Selected=오늘","w":"fill"},{"type":"ref","ref":"gesture-android"}]},{"type":"frame","name":"FAB 자리(오른쪽 아래, 탐색 막대 위)","dir":"V","w":412,"h":915,"align":"end","cross":"end","pad":[0,"sp-16",120,0],"abs":{"x":0,"y":0},"children":[{"type":"instance","component":"Fab/Type=Extended","name":"지금부터 기록(Extended FAB)"}]}]}},{"name":"Android 840 · 기록 (expanded 시작점, 레일 + 목록·상세)","w":840,"h":900,"node":{"type":"frame","dir":"V","fill":"canvas","clip":true,"children":[{"type":"ref","ref":"status-android"},{"type":"frame","name":"몸체","dir":"H","w":"fill","h":"fill","children":[{"type":"instance","component":"NavRail/Platform=Android, Selected=기록","h":"fill"},{"type":"frame","name":"목록","dir":"V","w":344,"h":"fill","pad":[0,"sp-16"],"gap":"sp-8","strokeRight":"line","children":[{"type":"frame","name":"상단 앱 바","dir":"H","w":"fill","h":"topbar-h","cross":"center","children":[{"type":"text","text":"기록","style":"title-2","color":"ink","w":"fill"},{"type":"frame","dir":"H","w":"hit-min-android","h":"hit-min-android","align":"center","cross":"center","children":[{"type":"icon","icon":"search","size":24,"color":"ink"}]}]},{"type":"instance","component":"Tabs/Platform=Android, Selected=할 일","w":"fill"},{"type":"frame","name":"할 일 목록","dir":"V","w":"fill","children":[{"type":"instance","component":"ListRow/State=Selected","w":"fill","texts":{"Title":"주간 보고서 작성","Meta":"오늘 17:00까지 · 업무"}},{"type":"instance","component":"ListRow/State=Default","w":"fill","texts":{"Title":"디자인 검토 메모 정리","Meta":"오늘 · 업무"}},{"type":"instance","component":"ListRow/State=Default","w":"fill","texts":{"Title":"장보기","Meta":"오늘 · 개인"}},{"type":"instance","component":"ListRow/State=Default","w":"fill","texts":{"Title":"독서 기록 남기기","Meta":"내일 · 개인"}}]}]},{"type":"frame","name":"상세","dir":"V","w":"fill","h":"fill","pad":["sp-24","sp-24"],"gap":"sp-16","children":[{"type":"text","text":"주간 보고서 작성","style":"title-1-compact","color":"ink"},{"type":"instance","component":"Chip/Variant=Category","texts":{"Label":"업무"}},{"type":"frame","name":"속성","dir":"V","w":"fill","children":[{"type":"ref","ref":"kv-row","args":{"k":"기한","v":"오늘 17:00"}},{"type":"ref","ref":"kv-row","args":{"k":"예상 시간","v":"1시간"}},{"type":"ref","ref":"kv-row","args":{"k":"반복","v":"없음"}}]},{"type":"frame","dir":"H","gap":"sp-8","children":[{"type":"instance","component":"Button/Variant=Record, State=Default, Size=44","h":"hit-min-android","texts":{"Label":"이 할 일로 기록 시작"}},{"type":"instance","component":"Button/Variant=Secondary, State=Default, Size=44","h":"hit-min-android","texts":{"Label":"편집"}}]},{"type":"instance","component":"InlineNotice/Tone=Local","w":"fill"}]}]},{"type":"ref","ref":"gesture-android"}]}}]}]};
/* @generated-data:end */

const MODES = ['light', 'dark', 'high-contrast'];
const PREFIX = 'TD 재설계';
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;

const S = {
  collection: null,
  modeIds: {},        // 모드 → modeId (요금제 제한으로 만들지 못한 모드는 없다)
  colorVars: {},      // 'canvas' · 'cat-slate' → Variable
  strokeVars: {},     // 'plan' → Variable
  numVars: {},        // 'space/sp-16' → Variable
  textStyles: {},
  effectStyles: {},
  fonts: {},          // 400 → FontName
  fontFamily: '',
  components: {},     // 'Button/Variant=Primary, State=Default, Size=44' → ComponentNode
  componentSpecs: {}, // 같은 키 → 명세(모드 고정 색으로 다시 그릴 때 쓴다)
  notes: [],
};
let T = null;

// ---------- 토큰 펼치기(DTCG → 렌더러 값) ----------
function px(v) { return typeof v === 'number' ? v : parseFloat(String(v)); }
function flatten(src) {
  const t = { colors: {}, strokes: {}, spacing: {}, radius: {}, size: {}, typography: {}, shadow: {}, modeLabels: src.$metadata.modeLabels, src: src };
  for (const m of MODES) {
    const set = src[m];
    t.colors[m] = {};
    t.strokes[m] = {};
    for (const k of Object.keys(set.color)) t.colors[m][k] = set.color[k].$value;
    for (const k of Object.keys(set.category)) t.colors[m]['cat-' + k] = set.category[k].$value;
    for (const k of Object.keys(set.stroke)) t.strokes[m][k] = px(set.stroke[k].$value);
  }
  const dim = src.dimension;
  for (const k of Object.keys(dim.spacing)) if (k.charAt(0) !== '$') t.spacing[k] = px(dim.spacing[k].$value);
  for (const k of Object.keys(dim.radius)) if (k.charAt(0) !== '$') t.radius[k] = px(dim.radius[k].$value);
  for (const k of Object.keys(dim.size)) if (k.charAt(0) !== '$') t.size[k] = px(dim.size[k].$value);
  for (const k of Object.keys(src.typography)) {
    const tok = src.typography[k];
    if (tok.$type !== 'typography') continue;
    const ext = tok.$extensions['kr.timebar'];
    t.typography[k] = { size: px(tok.$value.fontSize), weight: tok.$value.fontWeight, lineHeightPx: ext.lineHeightPx, letterSpacingEm: ext.letterSpacingEm, tnum: !!ext.tabularNums, desc: tok.$description || '' };
  }
  for (const k of Object.keys(src.shadow)) {
    const v = src.shadow[k].$value;
    t.shadow[k] = { x: px(v.offsetX), y: px(v.offsetY), blur: px(v.blur), spread: px(v.spread), color: v.color, desc: src.shadow[k].$description || '' };
  }
  return t;
}

// ---------- 색 ----------
function hexToRgba(hex) {
  const h = hex.replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16) / 255, g: parseInt(h.slice(2, 4), 16) / 255, b: parseInt(h.slice(4, 6), 16) / 255, a: h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
}
function colorHex(token, mode) {
  const hex = T.colors[mode][token];
  if (!hex) throw new Error('알 수 없는 색 토큰: ' + token);
  return hex;
}
// 색 지정: 'canvas' 같은 토큰 이름(모드가 있으면 변수 연결) 또는 '#rrggbb[aa]'(고정 색)
function paintFor(token, ctx, opacity) {
  if (token === undefined || token === null || token === '' || token === 'none') return null;
  let hex;
  let variable = null;
  if (token.charAt(0) === '#') hex = token;
  else {
    hex = colorHex(token, ctx.surface);
    if (S.modeIds[ctx.surface] && S.colorVars[token]) variable = S.colorVars[token];
  }
  const c = hexToRgba(hex);
  // 변수는 알파를 값에 담는다. 변수에 연결하지 않을 때만 알파를 칠 투명도로 옮긴다.
  const base = typeof opacity === 'number' ? opacity : 1;
  let paint = { type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity: variable ? base : base * c.a };
  if (variable) paint = figma.variables.setBoundVariableForPaint(paint, 'color', variable);
  return paint;
}

// ---------- 치수 ----------
function tokenNumber(v, table, kind) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && Object.prototype.hasOwnProperty.call(table, v)) return table[v];
  const n = Number(v);
  if (v !== '' && !isNaN(n)) return n;
  throw new Error('알 수 없는 ' + kind + ' 값: ' + v);
}
function spaceValue(v) { return tokenNumber(v, T.spacing, '간격'); }
function radiusValue(v) { return tokenNumber(v, T.radius, '모서리'); }
function sizeValue(v) {
  if (typeof v !== 'string' || v === 'fill' || v === 'hug') return v;
  // 오타·빠진 템플릿 인자로 생긴 크기 이름을 조용히 넘기면 대상이 줄어든 채 그려지므로 바로 멈춘다
  if (!Object.prototype.hasOwnProperty.call(T.size, v)) throw new Error('알 수 없는 크기 토큰: "' + v + '"');
  return T.size[v];
}
function bindNumber(node, field, token, group) {
  if (typeof token !== 'string') return;
  const variable = S.numVars[group + '/' + token];
  if (!variable) return;
  try { node.setBoundVariable(field, variable); } catch (e) { /* 연결할 수 없는 필드면 값만 둔다 */ }
}

// ---------- 글꼴 ----------
const WEIGHT_STYLES = {
  400: ['Regular', 'Normal', 'Book'],
  500: ['Medium', 'Regular'],
  600: ['SemiBold', 'Semi Bold', 'Semibold', 'DemiBold', 'Demi Bold', 'Bold'],
  700: ['Bold', 'ExtraBold', 'Extra Bold', 'SemiBold'],
};
async function resolveFonts() {
  const list = await figma.listAvailableFontsAsync();
  const families = {};
  for (const f of list) {
    if (!families[f.fontName.family]) families[f.fontName.family] = [];
    families[f.fontName.family].push(f.fontName.style);
  }
  let family = null;
  for (const c of ['Pretendard', 'Pretendard Variable', 'Noto Sans KR', 'Inter']) if (families[c]) { family = c; break; }
  if (!family) throw new Error('쓸 수 있는 글꼴(Pretendard·Noto Sans KR·Inter)을 찾지 못했습니다');
  if (family.indexOf('Pretendard') < 0) S.notes.push('Pretendard가 설치되어 있지 않아 ' + family + '로 그렸습니다. Pretendard를 설치한 뒤 다시 실행하면 앱과 같은 글꼴로 바뀝니다.');
  S.fontFamily = family;
  const styles = families[family];
  for (const weight of [400, 500, 600, 700]) {
    let style = null;
    for (const s of WEIGHT_STYLES[weight]) if (styles.indexOf(s) >= 0) { style = s; break; }
    if (!style) style = styles.indexOf('Regular') >= 0 ? 'Regular' : styles[0];
    const fontName = { family: family, style: style };
    await figma.loadFontAsync(fontName);
    S.fonts[weight] = fontName;
  }
}
// 650(title-2)은 정적 글꼴에 없어 600으로 그린다
function fontFor(weight) { return S.fonts[weight >= 700 ? 700 : weight >= 600 ? 600 : weight >= 500 ? 500 : 400]; }

// ---------- 변수·스타일 ----------
async function findCollection(name) {
  const list = await figma.variables.getLocalVariableCollectionsAsync();
  for (const c of list) if (c.name === name) return c;
  return null;
}
async function variablesOf(collection) {
  const all = await figma.variables.getLocalVariablesAsync();
  const map = {};
  for (const v of all) if (v.variableCollectionId === collection.id) map[v.name] = v;
  return map;
}
function ensureVariable(existing, name, collection, type) {
  return existing[name] || figma.variables.createVariable(name, collection, type);
}
function colorVarName(token) { return token.indexOf('cat-') === 0 ? 'category/' + token.slice(4) : 'color/' + token; }

async function buildVariables() {
  const colorName = PREFIX + ' · 색';
  let collection = await findCollection(colorName);
  try {
    if (!collection) collection = figma.variables.createVariableCollection(colorName);
  } catch (e) {
    S.notes.push('이 파일에서는 변수 컬렉션을 만들 수 없어 모든 색을 고정 색으로 그렸습니다(' + (e && e.message ? e.message : e) + ').');
    return;
  }
  S.collection = collection;
  const first = collection.modes[0];
  collection.renameMode(first.modeId, T.modeLabels.light);
  S.modeIds.light = first.modeId;
  for (const mode of MODES.slice(1)) {
    const label = T.modeLabels[mode];
    let found = null;
    for (const m of collection.modes) if (m.name === label) found = m;
    if (found) { S.modeIds[mode] = found.modeId; continue; }
    try {
      S.modeIds[mode] = collection.addMode(label);
    } catch (e) {
      S.notes.push('이 파일의 요금제에서는 변수 모드를 더 만들 수 없어 ' + label + ' 모드는 변수 대신 고정 색으로 그렸습니다. 모드 전환 대신 ' + label + ' 사본 화면을 보세요.');
    }
  }
  const existing = await variablesOf(collection);
  for (const token of Object.keys(T.colors.light)) {
    const v = ensureVariable(existing, colorVarName(token), collection, 'COLOR');
    v.scopes = ['ALL_FILLS', 'STROKE_COLOR', 'EFFECT_COLOR'];
    v.setVariableCodeSyntax('WEB', 'var(--c-' + token + ')');
    for (const mode of MODES) {
      if (!S.modeIds[mode]) continue;
      const c = hexToRgba(T.colors[mode][token]);
      v.setValueForMode(S.modeIds[mode], { r: c.r, g: c.g, b: c.b, a: c.a });
    }
    S.colorVars[token] = v;
  }
  for (const key of Object.keys(T.strokes.light)) {
    const v = ensureVariable(existing, 'stroke/' + key, collection, 'FLOAT');
    v.scopes = ['STROKE_FLOAT'];
    for (const mode of MODES) if (S.modeIds[mode]) v.setValueForMode(S.modeIds[mode], T.strokes[mode][key]);
    S.strokeVars[key] = v;
  }

  // 간격·모서리·치수는 모드와 무관해 모드 하나짜리 컬렉션에 둔다
  const dimName = PREFIX + ' · 치수';
  let dims = await findCollection(dimName);
  try {
    if (!dims) dims = figma.variables.createVariableCollection(dimName);
  } catch (e) {
    S.notes.push('치수 변수 컬렉션을 만들 수 없어 간격·모서리를 값으로만 넣었습니다.');
    return;
  }
  const dimMode = dims.modes[0].modeId;
  dims.renameMode(dimMode, '기본');
  const dimExisting = await variablesOf(dims);
  const groups = [['space', T.spacing, ['GAP'], '--'], ['radius', T.radius, ['CORNER_RADIUS'], '--'], ['size', T.size, ['WIDTH_HEIGHT'], '--']];
  for (const g of groups) {
    for (const key of Object.keys(g[1])) {
      const v = ensureVariable(dimExisting, g[0] + '/' + key, dims, 'FLOAT');
      v.scopes = g[2];
      v.setVariableCodeSyntax('WEB', 'var(--' + key + ')');
      v.setValueForMode(dimMode, g[1][key]);
      S.numVars[g[0] + '/' + key] = v;
    }
  }
}

async function buildStyles() {
  const textStyles = await figma.getLocalTextStylesAsync();
  const byName = {};
  for (const s of textStyles) byName[s.name] = s;
  for (const role of Object.keys(T.typography)) {
    const t = T.typography[role];
    const name = PREFIX + '/' + role;
    const style = byName[name] || figma.createTextStyle();
    style.name = name;
    style.fontName = fontFor(t.weight);
    style.fontSize = t.size;
    style.lineHeight = { unit: 'PIXELS', value: t.lineHeightPx };
    style.letterSpacing = { unit: 'PERCENT', value: Math.round(t.letterSpacingEm * 1000) / 10 };
    style.description = 'Pretendard ' + t.weight + ' · ' + t.size + '/' + t.lineHeightPx + ' · ' + t.letterSpacingEm + 'em' + (t.weight === 650 ? ' (정적 글꼴은 600으로 대신)' : '') + (t.tnum ? ' · 탭형 숫자(tnum) 필수: 플러그인이 켤 수 없어 글자 패널에서 손으로 켠다' : '') + ' · ' + t.desc;
    S.textStyles[role] = style;
  }
  const effectStyles = await figma.getLocalEffectStylesAsync();
  const effectByName = {};
  for (const s of effectStyles) effectByName[s.name] = s;
  for (const key of Object.keys(T.shadow)) {
    const sh = T.shadow[key];
    const name = PREFIX + '/shadow-' + key;
    const style = effectByName[name] || figma.createEffectStyle();
    style.name = name;
    const c = hexToRgba(sh.color);
    style.effects = [{ type: 'DROP_SHADOW', color: { r: c.r, g: c.g, b: c.b, a: c.a }, offset: { x: sh.x, y: sh.y }, radius: sh.blur, spread: sh.spread, visible: true, blendMode: 'NORMAL' }];
    style.description = '--shadow-' + key + ' · ' + sh.desc;
    S.effectStyles[key] = style;
  }
}

// ---------- 명세 전개 ----------
function substitute(value, args) {
  if (typeof value === 'string') {
    const whole = value.match(/^\{\{(\w+)\}\}$/);
    if (whole) return Object.prototype.hasOwnProperty.call(args, whole[1]) ? args[whole[1]] : '';
    return value.replace(/\{\{(\w+)\}\}/g, function (_, k) { return args[k] === undefined || args[k] === null ? '' : String(args[k]); });
  }
  if (Array.isArray(value)) return value.map(function (v) { return substitute(v, args); });
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value)) out[k] = substitute(value[k], args);
    return out;
  }
  return value;
}
function templateOf(name) {
  const t = (SCREENS.templates && SCREENS.templates[name]) || (SCREENS.fragments && SCREENS.fragments[name]);
  if (!t) throw new Error('알 수 없는 템플릿: ' + name);
  return t;
}
function truthy(v) { return !(v === undefined || v === null || v === false || v === '' || v === 'false' || v === 0); }
function assign(target, source) { for (const k of Object.keys(source || {})) target[k] = source[k]; return target; }

// componentMatrix: 축 값마다 인자를 겹쳐 쌓아 모든 조합의 변형을 만든다. 인자가 다른 인자({{label}})를 가리키면 한 번 더 채운다.
function expandComponents() {
  const out = [];
  for (const c of SCREENS.components) {
    if (!c.matrix) { out.push(c); continue; }
    let combos = [{ names: [], args: assign({}, c.matrix.args) }];
    for (const axis of c.matrix.axes) {
      const next = [];
      for (const combo of combos) for (const v of axis.values) {
        next.push({ names: combo.names.concat([axis.name + '=' + v.value]), args: assign(assign({}, combo.args), v.args) });
      }
      combos = next;
    }
    for (const combo of combos) {
      let args = combo.args;
      for (let i = 0; i < 3; i++) args = substitute(args, args);
      out.push({ set: c.set, variant: combo.names.join(', '), description: c.description, node: substitute(templateOf(c.matrix.template), args) });
    }
  }
  return out;
}

// ---------- 노드 생성 ----------
function isAutoLayout(node) { return !!node && 'layoutMode' in node && node.layoutMode !== 'NONE'; }

function applySize(node, spec, parent) {
  const w = spec.w === '' ? undefined : sizeValue(spec.w), h = spec.h === '' ? undefined : sizeValue(spec.h);
  const autoParent = isAutoLayout(parent) && !spec.abs;
  if (typeof w === 'number' || typeof h === 'number') {
    node.resize(Math.max(1, typeof w === 'number' ? w : node.width), Math.max(1, typeof h === 'number' ? h : node.height));
  }
  if (isAutoLayout(node)) {
    if (w === undefined || w === 'hug') node.layoutSizingHorizontal = 'HUG';
    if (h === undefined || h === 'hug') node.layoutSizingVertical = 'HUG';
  }
  if (w === 'fill' && autoParent) node.layoutSizingHorizontal = 'FILL';
  if (h === 'fill' && autoParent) node.layoutSizingVertical = 'FILL';
  if (typeof spec.w === 'string' && T.size[spec.w] !== undefined) bindNumber(node, 'width', spec.w, 'size');
  if (typeof spec.h === 'string' && T.size[spec.h] !== undefined) bindNumber(node, 'height', spec.h, 'size');
}

function placeAbsolute(node, spec, parent) {
  if (!spec.abs) return;
  if (isAutoLayout(parent)) node.layoutPositioning = 'ABSOLUTE';
  node.x = Number(spec.abs.x) || 0;
  node.y = Number(spec.abs.y) || 0;
}

// 선 두께: 숫자 또는 모드별 선 토큰('plan'·'focus'·'hairline')
function strokeWeightOf(spec, ctx) {
  const w = spec.strokeW;
  if (typeof w === 'string' && T.strokes[ctx.surface][w] !== undefined) return T.strokes[ctx.surface][w];
  return Number(w) || 1;
}
function applyStrokes(node, spec, ctx) {
  const sides = [['strokeTop', 'strokeTopWeight'], ['strokeBottom', 'strokeBottomWeight'], ['strokeLeftSide', 'strokeLeftWeight'], ['strokeRight', 'strokeRightWeight']];
  let sideToken = null;
  for (const s of sides) if (spec[s[0]]) sideToken = spec[s[0]];
  if (spec.stroke) {
    node.strokes = [paintFor(spec.stroke, ctx)];
    node.strokeWeight = strokeWeightOf(spec, ctx);
    node.strokeAlign = spec.strokeAlign || 'INSIDE';
    if (typeof spec.strokeW === 'string' && S.modeIds[ctx.surface] && S.strokeVars[spec.strokeW]) {
      try { node.setBoundVariable('strokeWeight', S.strokeVars[spec.strokeW]); } catch (e) { /* 값만 둔다 */ }
    }
    if (truthy(spec.dash)) node.dashPattern = [4, 3];
  } else if (sideToken) {
    node.strokes = [paintFor(sideToken, ctx)];
    node.strokeAlign = 'INSIDE';
    for (const s of sides) node[s[1]] = spec[s[0]] ? (Number(spec.sideW) || 1) : 0;
  } else {
    node.strokes = [];
  }
}

function applyFrame(node, spec, ctx) {
  if (spec.name) node.name = spec.name;
  const dir = spec.dir === 'H' ? 'HORIZONTAL' : spec.dir === 'V' ? 'VERTICAL' : 'NONE';
  node.layoutMode = dir;
  if (dir !== 'NONE') {
    node.primaryAxisSizingMode = 'AUTO';
    node.counterAxisSizingMode = 'AUTO';
    if (spec.gap !== undefined) { node.itemSpacing = spaceValue(spec.gap); bindNumber(node, 'itemSpacing', spec.gap, 'space'); }
    if (spec.pad !== undefined) {
      const p = Array.isArray(spec.pad) ? spec.pad : [spec.pad];
      const t = p[0], r = p.length > 1 ? p[1] : p[0], b = p.length > 2 ? p[2] : p[0], l = p.length > 3 ? p[3] : (p.length > 1 ? p[1] : p[0]);
      const fields = [['paddingTop', t], ['paddingRight', r], ['paddingBottom', b], ['paddingLeft', l]];
      for (const f of fields) { node[f[0]] = spaceValue(f[1]); bindNumber(node, f[0], f[1], 'space'); }
    }
    node.primaryAxisAlignItems = { start: 'MIN', center: 'CENTER', end: 'MAX', between: 'SPACE_BETWEEN' }[spec.align || 'start'];
    node.counterAxisAlignItems = { start: 'MIN', center: 'CENTER', end: 'MAX', baseline: 'BASELINE' }[spec.cross || 'start'];
    if (spec.wrap && dir === 'HORIZONTAL') {
      node.layoutWrap = 'WRAP';
      node.counterAxisSpacing = spec.gap !== undefined ? spaceValue(spec.gap) : 0;
    }
  }
  const fills = [];
  const fill = paintFor(spec.fill, ctx, spec.fillOpacity);
  if (fill) fills.push(fill);
  // 상태 덧칠(hover 6%·pressed 10%): 바탕 칠 위에 한 겹 더 칠한다
  const overlay = paintFor(spec.overlay, ctx, Number(spec.overlayOpacity) || 0.06);
  if (overlay) fills.push(overlay);
  node.fills = fills;
  applyStrokes(node, spec, ctx);
  if (spec.radius !== undefined && spec.radius !== '') {
    node.cornerRadius = radiusValue(spec.radius);
    for (const corner of ['topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius']) bindNumber(node, corner, spec.radius, 'radius');
  }
  if (spec.radiusTop !== undefined) {
    node.topLeftRadius = radiusValue(spec.radiusTop);
    node.topRightRadius = radiusValue(spec.radiusTop);
    node.bottomLeftRadius = 0;
    node.bottomRightRadius = 0;
    bindNumber(node, 'topLeftRadius', spec.radiusTop, 'radius');
    bindNumber(node, 'topRightRadius', spec.radiusTop, 'radius');
  }
  node.clipsContent = !!spec.clip;
  if (spec.opacity !== undefined) node.opacity = Number(spec.opacity);
}

async function makeText(spec, ctx) {
  const roleName = spec.style || 'body';
  const role = T.typography[roleName];
  if (!role) throw new Error('알 수 없는 글자 스타일: ' + roleName);
  const text = String(spec.text === undefined ? '' : spec.text);
  const weight = spec.weight || role.weight;
  const t = figma.createText();
  t.fontName = fontFor(weight);
  t.characters = text.length ? text : ' ';
  if (spec.weight === undefined && S.textStyles[roleName]) {
    await t.setTextStyleIdAsync(S.textStyles[roleName].id);
  } else {
    t.fontSize = role.size;
    t.lineHeight = { unit: 'PIXELS', value: role.lineHeightPx };
    t.letterSpacing = { unit: 'PERCENT', value: Math.round(role.letterSpacingEm * 1000) / 10 };
  }
  t.name = spec.name || text.slice(0, 40);
  const fill = paintFor(spec.color || 'ink', ctx);
  t.fills = fill ? [fill] : [];
  if (truthy(spec.strike)) t.textDecoration = 'STRIKETHROUGH';
  if (truthy(spec.underline)) t.textDecoration = 'UNDERLINE';
  if (spec.align) t.textAlignHorizontal = { left: 'LEFT', center: 'CENTER', right: 'RIGHT' }[spec.align];
  return t;
}

function sizeText(t, spec, parent) {
  if (spec.w === 'fill' && isAutoLayout(parent) && !spec.abs) {
    t.textAutoResize = 'HEIGHT';
    t.layoutSizingHorizontal = 'FILL';
  } else if (typeof spec.w === 'number') {
    t.resize(spec.w, t.height);
    t.textAutoResize = 'HEIGHT';
  }
  if (spec.truncate) {
    t.textTruncation = 'ENDING';
    t.maxLines = 1;
  }
}

function svgNode(svg, colorToken, ctx, size, name) {
  const node = figma.createNodeFromSvg(svg);
  node.name = name;
  node.fills = [];
  node.clipsContent = false;
  const paint = paintFor(colorToken, ctx);
  const parts = node.findAll(function () { return true; });
  for (const n of parts) {
    if ('strokes' in n && n.strokes.length) n.strokes = [paint];
    if ('fills' in n && n.fills !== figma.mixed && n.fills.length) n.fills = [paint];
  }
  if (size && node.width) node.rescale(size / node.width);
  return node;
}
// 아이콘 모양 문법: 'M…' 경로, 'c:cx,cy,r' 원, 'r:x,y,w,h,rx' 사각형. 앞에 '!'를 붙이면 선이 아니라 채운 모양이다.
function iconSvg(name, weight) {
  const shapes = SCREENS.icons[name];
  if (!shapes) throw new Error('알 수 없는 아이콘: ' + name);
  const body = shapes.map(function (raw) {
    const filled = raw.charAt(0) === '!';
    const s = filled ? raw.slice(1) : raw;
    const paint = filled ? ' fill="#000000" stroke="none"' : '';
    if (s.indexOf('c:') === 0) { const a = s.slice(2).split(','); return '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="' + a[2] + '"' + paint + '/>'; }
    if (s.indexOf('r:') === 0) { const a = s.slice(2).split(','); return '<rect x="' + a[0] + '" y="' + a[1] + '" width="' + a[2] + '" height="' + a[3] + '" rx="' + a[4] + '"' + paint + '/>'; }
    return '<path d="' + s + '"' + paint + '/>';
  }).join('');
  // 24 격자, 선 1.5px(설계 핵심 결정), 둥근 끝·이음. 선택된 탭 아이콘은 weight 2로 굵게 그린다.
  return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="' + (weight || 1.5) + '" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
}

// 포커스 링: 2px 바깥 간격을 둔 ink 링. 그림자 대신 절대 배치 사각형으로 그려 채움 없는 버튼에도 같은 모양이 나온다.
function addFocusRing(node, spec, ctx) {
  const ring = figma.createRectangle();
  ring.name = '포커스 링';
  node.appendChild(ring);
  if (isAutoLayout(node)) ring.layoutPositioning = 'ABSOLUTE';
  ring.resize(node.width + 4, node.height + 4);
  ring.x = -2;
  ring.y = -2;
  ring.fills = [];
  ring.strokes = [paintFor('ink', ctx)];
  ring.strokeAlign = 'OUTSIDE';
  ring.strokeWeight = T.strokes[ctx.surface].focus;
  if (S.modeIds[ctx.surface] && S.strokeVars.focus) { try { ring.setBoundVariable('strokeWeight', S.strokeVars.focus); } catch (e) { /* 값만 둔다 */ } }
  const r = spec.radius !== undefined && spec.radius !== '' ? radiusValue(spec.radius) : 0;
  ring.cornerRadius = r > 999 ? r : r + 2;
  ring.constraints = { horizontal: 'STRETCH', vertical: 'STRETCH' };
}
// 카테고리 막대: 블록 왼쪽 4px 사용자 색 막대
function addCategoryBar(node, spec, ctx) {
  const band = figma.createRectangle();
  band.name = '카테고리 막대';
  node.appendChild(band);
  if (isAutoLayout(node)) band.layoutPositioning = 'ABSOLUTE';
  band.resize(Number(spec.categoryBar), Math.max(1, node.height));
  band.x = 0;
  band.y = 0;
  band.constraints = { horizontal: 'MIN', vertical: 'STRETCH' };
  band.fills = [paintFor(spec.categoryColor || 'cat-slate', ctx)];
}

async function renderChildren(node, spec, ctx) {
  for (const child of spec.children || []) await render(child, node, ctx);
  if (spec.categoryBar) addCategoryBar(node, spec, ctx);
  if (truthy(spec.focusRing)) addFocusRing(node, spec, ctx);
}

function applyInstanceOverrides(node, spec, ctx) {
  const texts = spec.texts || {};
  for (const key of Object.keys(texts)) {
    const target = node.findOne(function (n) { return n.type === 'TEXT' && n.name === key; });
    if (!target) throw new Error('인스턴스 ' + spec.component + '에 글자 레이어 "' + key + '"가 없습니다');
    target.characters = String(texts[key]);
  }
  const fills = spec.fills || {};
  for (const key of Object.keys(fills)) {
    const target = node.findOne(function (n) { return n.name === key; });
    if (target && 'fills' in target) target.fills = [paintFor(fills[key], ctx)];
  }
  for (const key of spec.hide || []) {
    const target = node.findOne(function (n) { return n.name === key; });
    if (target) target.visible = false;
  }
}

async function render(spec, parent, ctx) {
  if (!spec) return null;
  if (spec.if !== undefined && !truthy(spec.if)) return null;

  if (spec.type === 'ref') return render(substitute(templateOf(spec.ref), spec.args || {}), parent, ctx);
  if (spec.type === 'each') {
    for (const item of spec.items) await render(substitute(templateOf(spec.ref), item), parent, ctx);
    return null;
  }

  let node;
  const childCtx = { surface: ctx.surface };
  if (spec.mode && T.colors[spec.mode]) childCtx.surface = spec.mode;

  if (spec.type === 'frame') {
    node = figma.createFrame();
    applyFrame(node, spec, childCtx);
    parent.appendChild(node);
    applySize(node, spec, parent);
    placeAbsolute(node, spec, parent);
    if (spec.mode && S.collection && S.modeIds[spec.mode]) node.setExplicitVariableModeForCollection(S.collection, S.modeIds[spec.mode]);
    if (spec.shadow && S.effectStyles[spec.shadow] && childCtx.surface !== 'dark') await node.setEffectStyleIdAsync(S.effectStyles[spec.shadow].id);
    await renderChildren(node, spec, childCtx);
    return node;
  }
  if (spec.type === 'text') {
    node = await makeText(spec, ctx);
    parent.appendChild(node);
    sizeText(node, spec, parent);
    placeAbsolute(node, spec, parent);
    return node;
  }
  if (spec.type === 'icon') {
    node = svgNode(iconSvg(spec.icon, spec.weight), spec.color || 'ink', ctx, spec.size || 20, spec.name || 'icon/' + spec.icon);
    parent.appendChild(node);
    placeAbsolute(node, spec, parent);
    return node;
  }
  if (spec.type === 'rect' || spec.type === 'ellipse') {
    node = spec.type === 'rect' ? figma.createRectangle() : figma.createEllipse();
    node.name = spec.name || spec.type;
    const fill = paintFor(spec.fill, ctx, spec.fillOpacity);
    node.fills = fill ? [fill] : [];
    applyStrokes(node, spec, ctx);
    if (spec.radius !== undefined && spec.type === 'rect') { node.cornerRadius = radiusValue(spec.radius); bindNumber(node, 'cornerRadius', spec.radius, 'radius'); }
    if (spec.arc && spec.type === 'ellipse') {
      // 각도는 도(0 = 오른쪽, 시계 방향). inner는 안쪽 구멍 비율(0~1)
      node.arcData = { startingAngle: spec.arc.start * Math.PI / 180, endingAngle: spec.arc.end * Math.PI / 180, innerRadius: spec.arc.inner || 0 };
    }
    parent.appendChild(node);
    const w = spec.w === 'fill' ? 1 : Number(sizeValue(spec.w)), h = spec.h === 'fill' ? 1 : Number(sizeValue(spec.h));
    node.resize(Math.max(0.01, w), Math.max(0.01, h));
    if (spec.w === 'fill' && isAutoLayout(parent) && !spec.abs) node.layoutSizingHorizontal = 'FILL';
    if (spec.h === 'fill' && isAutoLayout(parent) && !spec.abs) node.layoutSizingVertical = 'FILL';
    placeAbsolute(node, spec, parent);
    if (spec.stretch) node.constraints = { horizontal: 'STRETCH', vertical: 'MIN' };
    return node;
  }
  if (spec.type === 'instance') {
    const component = S.components[spec.component];
    if (!component) throw new Error('알 수 없는 컴포넌트: ' + spec.component);
    // 모드 변수를 만들지 못한 파일에서 다크·고대비 화면은 인스턴스 대신 같은 명세를 고정 색으로 다시 그린다
    if (ctx.surface !== 'light' && !S.modeIds[ctx.surface]) {
      node = await render(assign(assign({}, S.componentSpecs[spec.component]), { abs: spec.abs, w: spec.w !== undefined ? spec.w : S.componentSpecs[spec.component].w, h: spec.h !== undefined ? spec.h : S.componentSpecs[spec.component].h, name: spec.component }), parent, ctx);
      applyInstanceOverrides(node, spec, ctx);
      return node;
    }
    node = component.createInstance();
    parent.appendChild(node);
    applyInstanceOverrides(node, spec, ctx);
    const w = sizeValue(spec.w), h = sizeValue(spec.h);
    if (spec.abs) {
      placeAbsolute(node, spec, parent);
      node.resize(typeof w === 'number' ? w : node.width, typeof h === 'number' ? h : node.height);
    } else {
      if (typeof w === 'number' || typeof h === 'number') node.resize(typeof w === 'number' ? w : node.width, typeof h === 'number' ? h : node.height);
      if (spec.w === 'fill' && isAutoLayout(parent)) node.layoutSizingHorizontal = 'FILL';
      if (spec.h === 'fill' && isAutoLayout(parent)) node.layoutSizingVertical = 'FILL';
    }
    if (spec.name) node.name = spec.name;
    return node;
  }
  throw new Error('알 수 없는 노드 종류: ' + spec.type);
}

// ---------- 페이지 ----------
function uniquePageName(name) {
  const names = figma.root.children.map(function (p) { return p.name; });
  if (names.indexOf(name) < 0) return name;
  let i = 2;
  while (names.indexOf(name + ' (' + i + ')') >= 0) i++;
  return name + ' (' + i + ')';
}
// 페이지를 더 만들 수 없을 때 페이지 대신 쓰는 묶음. 섹션을 만들 수 없으면 채움 없는 프레임으로 대신한다.
function createContainer(page, name) {
  let box;
  try { box = figma.createSection(); } catch (e) {
    box = figma.createFrame();
    box.fills = [];
    box.clipsContent = false;
  }
  page.appendChild(box);
  box.name = name;
  return box;
}
// 묶음 안의 내용을 여백만큼 옮기고, 내용에 맞게 크기를 정한 뒤, 기존 내용 오른쪽에 위에서 아래로 쌓는다.
function layoutContainers(page, boxes) {
  const PAD = 80, TOP = 120, GAP = 240;
  let startX = 0;
  for (const n of page.children) if (boxes.indexOf(n) < 0) startX = Math.max(startX, n.x + n.width + GAP);
  let y = 0;
  for (const box of boxes) {
    let w = 0, h = 0;
    for (const c of box.children) {
      c.x += PAD;
      c.y += TOP;
      w = Math.max(w, c.x + c.width);
      h = Math.max(h, c.y + c.height);
    }
    const width = Math.max(400, w + PAD), height = Math.max(200, h + PAD);
    if (box.type === 'SECTION') box.resizeWithoutConstraints(width, height);
    else box.resize(width, height);
    box.x = startX;
    box.y = y;
    y += height + GAP;
  }
}

async function rootFrame(page, spec, entry, ctx, x, y) {
  // 화면 루트가 조각 참조면 먼저 펼쳐야 프레임 이름·크기를 화면 항목 값으로 바꿀 수 있다
  if (spec.type === 'ref') spec = substitute(templateOf(spec.ref), spec.args || {});
  const node = await render(assign(assign({}, spec), { w: entry.w, h: entry.h === 'hug' ? undefined : entry.h, name: entry.name }), page, ctx);
  node.x = x;
  node.y = y;
  return node;
}

async function buildComponents(page) {
  const sets = {};
  const order = [];
  let y = 0;
  for (const c of expandComponents()) {
    const key = c.set + '/' + c.variant;
    if (S.components[key]) throw new Error('컴포넌트 변형 이름이 겹칩니다: ' + key);
    const comp = figma.createComponent();
    applyFrame(comp, c.node, { surface: 'light' });
    page.appendChild(comp);
    applySize(comp, c.node, page);
    await renderChildren(comp, c.node, { surface: 'light' });
    comp.name = c.variant;
    comp.x = 0;
    comp.y = y;
    y += comp.height + 24;
    S.components[key] = comp;
    S.componentSpecs[key] = c.node;
    if (!sets[c.set]) { sets[c.set] = { items: [], description: c.description }; order.push(c.set); }
    sets[c.set].items.push(comp);
  }
  let setY = 0;
  for (const name of order) {
    const set = figma.combineAsVariants(sets[name].items, page);
    set.name = name;
    if (sets[name].description) set.description = sets[name].description;
    set.layoutMode = 'HORIZONTAL';
    set.itemSpacing = 24;
    set.paddingTop = 32;
    set.paddingRight = 32;
    set.paddingBottom = 32;
    set.paddingLeft = 32;
    // 줄바꿈이 되도록 가로 폭은 고정하고 세로는 내용에 맞춘다(크기 변경 뒤 축 크기 방식과 줄바꿈을 정한다)
    set.resizeWithoutConstraints(1600, Math.max(1, set.height));
    set.primaryAxisSizingMode = 'FIXED';
    set.counterAxisSizingMode = 'AUTO';
    set.layoutWrap = 'WRAP';
    set.counterAxisSpacing = 32;
    set.counterAxisAlignItems = 'CENTER';
    set.x = 0;
    set.y = setY;
    setY += set.height + 96;
  }
}

async function buildCover(page) {
  const m = SCREENS.meta;
  const lines = [
    { type: 'text', text: m.title, style: 'title-1', color: 'ink' },
    { type: 'text', text: '상태: ' + m.status + ' · 기준일 ' + m.date, style: 'body-strong', color: 'ink', w: 'fill' },
    { type: 'text', text: m.concept, style: 'body', color: 'ink-2', w: 'fill' },
  ];
  for (const p of m.principles) {
    lines.push({ type: 'frame', dir: 'H', w: 'fill', gap: 'sp-16', pad: ['sp-12', 0], strokeTop: 'line', children: [
      { type: 'text', text: p.id, style: 'label', color: 'muted', w: 40 },
      { type: 'frame', dir: 'V', w: 'fill', gap: 'sp-4', children: [
        { type: 'text', text: p.name, style: 'title-3', color: 'ink' },
        { type: 'text', text: 'Do · ' + p.do, style: 'label', color: 'ink-2', w: 'fill' },
        { type: 'text', text: "Don't · " + p.dont, style: 'label', color: 'muted', w: 'fill' } ] } ] });
  }
  for (const n of m.notes) lines.push({ type: 'text', text: n, style: 'label', color: 'ink-2', w: 'fill' });
  lines.push({ type: 'text', text: '이번 실행에 쓴 글꼴: ' + S.fontFamily + ' (' + [400, 500, 600, 700].map(function (w) { return S.fonts[w].style; }).join(' · ') + ')', style: 'label', color: 'muted', w: 'fill' });
  for (const note of S.notes) lines.push({ type: 'text', text: '알림: ' + note, style: 'label', color: 'warning', w: 'fill' });
  await rootFrame(page, { type: 'frame', dir: 'V', pad: 'sp-48', gap: 'sp-16', fill: 'surface', stroke: 'line', radius: 'r-10', children: lines }, { name: '00 원칙 · 상태와 기준', w: 1040, h: 'hug' }, { surface: 'light' }, 0, 0);
}

async function buildTokens(page) {
  let x = 0;
  const colorNames = Object.keys(T.colors.light);
  for (const mode of MODES) {
    const swatches = colorNames.map(function (name) {
      return { type: 'frame', name: 'swatch/' + name, dir: 'V', w: 140, gap: 'sp-4', children: [
        { type: 'rect', w: 140, h: 48, fill: name, stroke: 'line', radius: 'r-4' },
        { type: 'text', text: name, style: 'label', color: 'ink' },
        { type: 'text', text: T.colors[mode][name], style: 'caption', color: 'muted' } ] };
    });
    const frame = await rootFrame(page, { type: 'frame', dir: 'V', pad: 'sp-32', gap: 'sp-16', fill: 'canvas', stroke: 'line', radius: 'r-10', mode: mode, children: [
      { type: 'text', text: '색 · ' + T.modeLabels[mode] + (S.modeIds[mode] ? ' (변수 모드)' : ' (고정 색)'), style: 'title-2', color: 'ink' },
      { type: 'frame', dir: 'H', w: 'fill', gap: 'sp-16', wrap: true, children: swatches } ] }, { name: '색 · ' + T.modeLabels[mode], w: 660, h: 'hug' }, { surface: mode }, x, 0);
    x += frame.width + 80;
  }
  const typeRows = Object.keys(T.typography).map(function (role) {
    const t = T.typography[role];
    return { type: 'frame', dir: 'H', w: 'fill', gap: 'sp-24', cross: 'center', pad: ['sp-8', 0], strokeBottom: 'line', children: [
      { type: 'text', text: role, style: 'label', color: 'muted', w: 140 },
      { type: 'text', text: t.tnum ? '10:40 · 09:10–10:05' : '오늘 계획과 실제 기록', style: role, color: 'ink', w: 'fill' },
      { type: 'text', text: t.size + '/' + t.lineHeightPx + ' · ' + t.weight + ' · ' + t.letterSpacingEm + 'em' + (t.tnum ? ' · tnum' : ''), style: 'caption', color: 'muted' } ] };
  });
  const spaceRows = Object.keys(T.spacing).map(function (k) {
    return { type: 'frame', dir: 'H', gap: 'sp-16', cross: 'center', children: [
      { type: 'text', text: k + ' · ' + T.spacing[k], style: 'caption', color: 'muted', w: 96 },
      { type: 'rect', w: Math.max(1, T.spacing[k]), h: 12, fill: 'ink', radius: 'r-4' } ] };
  });
  const radiusItems = Object.keys(T.radius).map(function (k) {
    return { type: 'frame', dir: 'V', gap: 'sp-4', cross: 'center', children: [
      { type: 'frame', w: 64, h: 64, fill: 'surface', stroke: 'line-strong', radius: k },
      { type: 'text', text: k, style: 'caption', color: 'muted' } ] };
  });
  const shadowItems = Object.keys(T.shadow).map(function (k) {
    return { type: 'frame', dir: 'V', w: 200, h: 96, pad: 'sp-16', fill: 'surface', radius: 'r-10', shadow: k, children: [
      { type: 'text', text: 'shadow-' + k, style: 'label', color: 'ink' },
      { type: 'text', text: '다크: 그림자 없음', style: 'caption', color: 'muted' } ] };
  });
  const iconItems = Object.keys(SCREENS.icons).map(function (k) {
    return { type: 'frame', name: 'icon/' + k, dir: 'V', w: 88, gap: 'sp-4', cross: 'center', children: [
      { type: 'icon', icon: k, size: 24, color: 'ink' },
      { type: 'text', text: k, style: 'caption', color: 'muted' } ] };
  });
  const tableRows = SCREENS.meta.tokenTables.map(function (row) {
    return { type: 'frame', dir: 'H', w: 'fill', gap: 'sp-16', pad: ['sp-8', 0], strokeBottom: 'line', children: [
      { type: 'text', text: row[0], style: 'label', color: 'ink', w: 200 },
      { type: 'text', text: row[1], style: 'label', color: 'ink-2', w: 'fill' } ] };
  });
  await rootFrame(page, { type: 'frame', dir: 'V', pad: 'sp-32', gap: 'sp-24', fill: 'canvas', stroke: 'line', radius: 'r-10', children: [
    { type: 'text', text: '글자 · Pretendard 하나, 시각·수치는 탭형 숫자', style: 'title-2', color: 'ink' },
    { type: 'frame', dir: 'V', w: 'fill', children: typeRows },
    { type: 'text', text: '간격 · 이름 = px 값', style: 'title-2', color: 'ink' },
    { type: 'frame', dir: 'V', gap: 'sp-8', children: spaceRows },
    { type: 'text', text: '모서리', style: 'title-2', color: 'ink' },
    { type: 'frame', dir: 'H', gap: 'sp-24', children: radiusItems },
    { type: 'text', text: '그림자 · 떠 있는 요소만', style: 'title-2', color: 'ink' },
    { type: 'frame', dir: 'H', gap: 'sp-32', pad: ['sp-8', 0, 'sp-32', 0], children: shadowItems },
    { type: 'text', text: '선·모션·창 크기 등급·쌓임 순서', style: 'title-2', color: 'ink' },
    { type: 'frame', dir: 'V', w: 'fill', children: tableRows },
    { type: 'text', text: '선 아이콘 · 24 격자, 선 1.5px', style: 'title-2', color: 'ink' },
    { type: 'frame', dir: 'H', w: 'fill', gap: 'sp-16', wrap: true, children: iconItems },
  ] }, { name: '글자 · 간격 · 모서리 · 그림자 · 아이콘', w: 1180, h: 'hug' }, { surface: 'light' }, 0, 1400);
}

async function buildScreens(page, def) {
  let x = 0;
  for (const entry of def.frames) {
    const frame = await rootFrame(page, entry.node, entry, { surface: 'light' }, x, 0);
    let y = frame.height + 160;
    for (const mode of entry.themeVariants || []) {
      const label = T.modeLabels[mode];
      let variant;
      if (S.collection && S.modeIds[mode]) {
        variant = frame.clone();
        page.appendChild(variant);
        variant.setExplicitVariableModeForCollection(S.collection, S.modeIds[mode]);
      } else {
        variant = await rootFrame(page, entry.node, entry, { surface: mode }, x, y);
      }
      variant.name = entry.name + ' · ' + label;
      variant.x = x;
      variant.y = y;
      y += variant.height + 160;
    }
    x += frame.width + 160;
  }
}

const COMMANDS = {
  all: { pages: null, label: '전체 시안' },
  screens: { pages: function (def) { return def.builtin !== 'cover' && def.builtin !== 'tokens'; }, label: '화면' },
};

async function run(command) {
  if (!TOKENS_SRC || !SCREENS) throw new Error('생성 데이터가 비어 있습니다. node docs/ui-redesign/figma/generate.mjs를 먼저 실행하세요.');
  T = flatten(TOKENS_SRC);
  const what = command === 'tokens' || command === 'screens' ? command : 'all';

  await resolveFonts();
  await buildVariables();
  await buildStyles();
  if (what === 'tokens') {
    const extraT = S.notes.length ? ' 알림: ' + S.notes.join(' ') : '';
    return '변수와 글자·그림자 스타일을 만들었습니다(모드 ' + Object.keys(S.modeIds).length + '개).' + extraT;
  }

  const defs = SCREENS.pages.filter(function (d) { return !COMMANDS[what].pages || COMMANDS[what].pages(d); });
  // Starter 요금제처럼 페이지 수가 제한된 파일이면 이번 실행에서 만든 빈 페이지를 지우고, 현재 페이지에 섹션으로 나눠 그린다.
  const hosts = [];
  let singlePage = false;
  for (const def of defs) {
    let page = null;
    try { page = figma.createPage(); } catch (e) { singlePage = true; break; }
    page.name = uniquePageName(def.name);
    hosts.push({ def: def, host: page });
  }
  let target = null;
  if (singlePage) {
    for (const h of hosts) h.host.remove();
    hosts.length = 0;
    target = figma.currentPage;
    S.notes.push('이 파일의 요금제는 페이지 수가 제한되어 있어 시안을 현재 페이지("' + target.name + '")의 섹션으로 나눠 만들었습니다.');
    for (const def of defs) hosts.push({ def: def, host: createContainer(target, def.name) });
  }
  // 컴포넌트를 먼저 만들어야 화면이 인스턴스를 쓸 수 있고, 표지는 알림이 다 모인 뒤 마지막에 그린다.
  const rank = function (p) { return p.def.builtin === 'components' ? 0 : p.def.builtin === 'cover' ? 2 : 1; };
  const order = hosts.slice().sort(function (a, b) { return rank(a) - rank(b); });
  let first = null;
  for (const item of order) {
    if (!singlePage) await figma.setCurrentPageAsync(item.host);
    if (item.def.builtin === 'components') await buildComponents(item.host);
    else if (item.def.builtin === 'cover') { await buildCover(item.host); first = item.host; }
    else if (item.def.builtin === 'tokens') await buildTokens(item.host);
    else await buildScreens(item.host, item.def);
    if (!first && item.def.builtin === 'components') first = item.host;
  }
  if (singlePage) {
    layoutContainers(target, hosts.map(function (h) { return h.host; }));
    figma.viewport.scrollAndZoomIntoView([first]);
    const where = what === 'all' ? '은 00 원칙에 적었습니다.' : ': ' + S.notes.join(' ');
    return COMMANDS[what].label + '을 만들었습니다(현재 페이지에 섹션 ' + hosts.length + '개). 알림 ' + S.notes.length + '건' + where;
  }
  await figma.setCurrentPageAsync(first);
  figma.viewport.scrollAndZoomIntoView(first.children);
  const extra = S.notes.length ? ' 알림 ' + S.notes.length + '건' + (what === 'all' ? '은 00 원칙 페이지에 적었습니다.' : ': ' + S.notes.join(' ')) : '';
  return COMMANDS[what].label + '을 만들었습니다(페이지 ' + hosts.length + '개).' + extra;
}

run(figma.command).then(function (message) {
  figma.closePlugin(message);
}, function (error) {
  figma.closePlugin('시안을 만들지 못했습니다: ' + (error && error.message ? error.message : String(error)));
});

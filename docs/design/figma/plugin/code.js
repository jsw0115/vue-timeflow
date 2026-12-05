// Timebar Diary 목업 생성 Figma 플러그인. 토큰·화면 명세(JSON)로 변수·텍스트 스타일·컴포넌트·웹/모바일 화면을 그린다.
// TOKENS·SCREENS는 docs/design/figma/generate-figma-data.mjs가 아래 표시 구간에 넣는다. 이 파일의 다른 부분이 렌더러다.
// Figma 플러그인 실행 환경 호환을 위해 옵셔널 체이닝(?.)·널 병합(??)·객체 전개(...obj)를 쓰지 않는다.

/* @generated-data:start — generate-figma-data.mjs가 덮어쓴다. 직접 고치지 않는다. */
const TOKENS = {"$description":"Timebar Diary Figma 목업용 토큰. generate-figma-data.mjs가 frontend 소스에서 만든다. 직접 고치지 말고 소스를 고친 뒤 다시 생성한다.","meta":{"generator":"docs/design/figma/generate-figma-data.mjs","sources":["frontend/src/design-system/tokens.css","frontend/src/store/theme.js","frontend/src/utils/colorTheme.mjs","frontend/src/components/icons/iconPaths.mjs","frontend/src/components/brand/BrandMark.vue","frontend/src/router/index.js","frontend/src/router/settingsSections.js","frontend/src/features/start/personas.mjs","DESIGN.md"],"defaultSurface":"light","defaultAccent":"forest"},"surfaces":{"light":{"label":"라이트","desc":"따뜻한 종이색 바탕의 기본 화면"},"dark":{"label":"다크","desc":"어두운 곳에서 눈부심을 줄여요"},"sepia":{"label":"세피아","desc":"종이와 잉크처럼 따뜻한 화면"},"contrast":{"label":"고대비","desc":"글자와 경계를 가장 또렷하게"}},"accents":{"forest":{"label":"포레스트","desc":"차분함 · 성장 · 균형","seed":"#2f5d46"},"ink":{"label":"잉크","desc":"집중 · 신뢰 · 절제","seed":"#243b53"},"plum":{"label":"플럼","desc":"사색 · 창의 · 개성","seed":"#5b2f4d"},"clay":{"label":"클레이","desc":"따뜻함 · 안정 · 온기","seed":"#7a4327"},"moss":{"label":"모스","desc":"자연 · 고요 · 지속성","seed":"#3f4d24"}},"themes":{"forest":{"light":{"adjusted":false,"color":{"canvas":"#faf9f6","surface":"#f3f0e9","card":"#ffffff","foreground":"#242721","body":"#41463f","muted":"#62675f","hairline":"#e1ddd4","control-border":"#767b72","accent":"#2f5d46","accent-hover":"#254a38","on-accent":"#ffffff","data":"#4e7963","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#eaefed","divider":"#e1ddd4","text-disabled":"#62675f","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"dark":{"adjusted":true,"color":{"canvas":"#171b18","surface":"#222822","card":"#292f29","foreground":"#f4f2ec","body":"#d7dbd3","muted":"#b8c0b7","hairline":"#3b443d","control-border":"#7e8c80","accent":"#6ab48f","accent-hover":"#7dbe9e","on-accent":"#171b18","data":"#62997d","on-data":"#171b18","status-success":"#52a571","status-warning":"#c08c39","status-danger":"#d17e7a","status-info":"#6d99b8","accent-soft":"#303c33","divider":"#3b443d","text-disabled":"#b8c0b7","content-sage":"#8fb5a0","content-slate":"#9db1c2","content-steel":"#a3b8cb","content-ochre":"#cfae7c","content-rose":"#d69bb0"}},"sepia":{"adjusted":true,"color":{"canvas":"#f4ebdd","surface":"#ebddca","card":"#fbf6ed","foreground":"#30291f","body":"#4b4133","muted":"#685847","hairline":"#d4c3ab","control-border":"#82715d","accent":"#2c5641","accent-hover":"#224332","on-accent":"#ffffff","data":"#4a735e","on-data":"#ffffff","status-success":"#356b49","status-warning":"#7f5d25","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#e6e6dc","divider":"#d4c3ab","text-disabled":"#685847","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"contrast":{"adjusted":false,"color":{"canvas":"#ffffff","surface":"#f0f0f0","card":"#ffffff","foreground":"#000000","body":"#1f1f1f","muted":"#404040","hairline":"#bdbdbd","control-border":"#767676","accent":"#2f5d46","accent-hover":"#254a38","on-accent":"#ffffff","data":"#476e5a","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#eaefed","divider":"#bdbdbd","text-disabled":"#404040","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}}},"ink":{"light":{"adjusted":false,"color":{"canvas":"#faf9f6","surface":"#f3f0e9","card":"#ffffff","foreground":"#242721","body":"#41463f","muted":"#62675f","hairline":"#e1ddd4","control-border":"#767b72","accent":"#243b53","accent-hover":"#1b2d3f","on-accent":"#ffffff","data":"#415870","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#e9ebee","divider":"#e1ddd4","text-disabled":"#62675f","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"dark":{"adjusted":true,"color":{"canvas":"#171b18","surface":"#222822","card":"#292f29","foreground":"#f4f2ec","body":"#d7dbd3","muted":"#b8c0b7","hairline":"#3b443d","control-border":"#7e8c80","accent":"#87a8cb","accent-hover":"#9bb7d4","on-accent":"#171b18","data":"#728fad","on-data":"#171b18","status-success":"#52a571","status-warning":"#c08c39","status-danger":"#d17e7a","status-info":"#6d99b8","accent-soft":"#323b39","divider":"#3b443d","text-disabled":"#b8c0b7","content-sage":"#8fb5a0","content-slate":"#9db1c2","content-steel":"#a3b8cb","content-ochre":"#cfae7c","content-rose":"#d69bb0"}},"sepia":{"adjusted":false,"color":{"canvas":"#f4ebdd","surface":"#ebddca","card":"#fbf6ed","foreground":"#30291f","body":"#4b4133","muted":"#685847","hairline":"#d4c3ab","control-border":"#82715d","accent":"#243b53","accent-hover":"#1b2d3f","on-accent":"#ffffff","data":"#415870","on-data":"#ffffff","status-success":"#356b49","status-warning":"#7f5d25","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#e6e3de","divider":"#d4c3ab","text-disabled":"#685847","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"contrast":{"adjusted":false,"color":{"canvas":"#ffffff","surface":"#f0f0f0","card":"#ffffff","foreground":"#000000","body":"#1f1f1f","muted":"#404040","hairline":"#bdbdbd","control-border":"#767676","accent":"#243b53","accent-hover":"#1b2d3f","on-accent":"#ffffff","data":"#415870","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#e9ebee","divider":"#bdbdbd","text-disabled":"#404040","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}}},"plum":{"light":{"adjusted":false,"color":{"canvas":"#faf9f6","surface":"#f3f0e9","card":"#ffffff","foreground":"#242721","body":"#41463f","muted":"#62675f","hairline":"#e1ddd4","control-border":"#767b72","accent":"#5b2f4d","accent-hover":"#48253d","on-accent":"#ffffff","data":"#774d6a","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#efeaed","divider":"#e1ddd4","text-disabled":"#62675f","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"dark":{"adjusted":true,"color":{"canvas":"#171b18","surface":"#222822","card":"#292f29","foreground":"#f4f2ec","body":"#d7dbd3","muted":"#b8c0b7","hairline":"#3b443d","control-border":"#7e8c80","accent":"#c895b8","accent-hover":"#d2a8c5","on-accent":"#171b18","data":"#ab7f9e","on-data":"#171b18","status-success":"#52a571","status-warning":"#c08c39","status-danger":"#d17e7a","status-info":"#6d99b8","accent-soft":"#393937","divider":"#3b443d","text-disabled":"#b8c0b7","content-sage":"#8fb5a0","content-slate":"#9db1c2","content-steel":"#a3b8cb","content-ochre":"#cfae7c","content-rose":"#d69bb0"}},"sepia":{"adjusted":false,"color":{"canvas":"#f4ebdd","surface":"#ebddca","card":"#fbf6ed","foreground":"#30291f","body":"#4b4133","muted":"#685847","hairline":"#d4c3ab","control-border":"#82715d","accent":"#5b2f4d","accent-hover":"#48253d","on-accent":"#ffffff","data":"#774d6a","on-data":"#ffffff","status-success":"#356b49","status-warning":"#7f5d25","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#ebe2dd","divider":"#d4c3ab","text-disabled":"#685847","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"contrast":{"adjusted":false,"color":{"canvas":"#ffffff","surface":"#f0f0f0","card":"#ffffff","foreground":"#000000","body":"#1f1f1f","muted":"#404040","hairline":"#bdbdbd","control-border":"#767676","accent":"#5b2f4d","accent-hover":"#48253d","on-accent":"#ffffff","data":"#774d6a","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#efeaed","divider":"#bdbdbd","text-disabled":"#404040","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}}},"clay":{"light":{"adjusted":false,"color":{"canvas":"#faf9f6","surface":"#f3f0e9","card":"#ffffff","foreground":"#242721","body":"#41463f","muted":"#62675f","hairline":"#e1ddd4","control-border":"#767b72","accent":"#7a4327","accent-hover":"#643720","on-accent":"#ffffff","data":"#946148","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#f2ece9","divider":"#e1ddd4","text-disabled":"#62675f","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"dark":{"adjusted":true,"color":{"canvas":"#171b18","surface":"#222822","card":"#292f29","foreground":"#f4f2ec","body":"#d7dbd3","muted":"#b8c0b7","hairline":"#3b443d","control-border":"#7e8c80","accent":"#d49778","accent-hover":"#dba88e","on-accent":"#171b18","data":"#b58167","on-data":"#171b18","status-success":"#52a571","status-warning":"#c08c39","status-danger":"#d17e7a","status-info":"#6d99b8","accent-soft":"#3a3931","divider":"#3b443d","text-disabled":"#b8c0b7","content-sage":"#8fb5a0","content-slate":"#9db1c2","content-steel":"#a3b8cb","content-ochre":"#cfae7c","content-rose":"#d69bb0"}},"sepia":{"adjusted":true,"color":{"canvas":"#f4ebdd","surface":"#ebddca","card":"#fbf6ed","foreground":"#30291f","body":"#4b4133","muted":"#685847","hairline":"#d4c3ab","control-border":"#82715d","accent":"#744025","accent-hover":"#5e341e","on-accent":"#ffffff","data":"#8e5e45","on-data":"#ffffff","status-success":"#356b49","status-warning":"#7f5d25","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#eee4d9","divider":"#d4c3ab","text-disabled":"#685847","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"contrast":{"adjusted":false,"color":{"canvas":"#ffffff","surface":"#f0f0f0","card":"#ffffff","foreground":"#000000","body":"#1f1f1f","muted":"#404040","hairline":"#bdbdbd","control-border":"#767676","accent":"#7a4327","accent-hover":"#643720","on-accent":"#ffffff","data":"#8b5b44","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#f2ece9","divider":"#bdbdbd","text-disabled":"#404040","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}}},"moss":{"light":{"adjusted":false,"color":{"canvas":"#faf9f6","surface":"#f3f0e9","card":"#ffffff","foreground":"#242721","body":"#41463f","muted":"#62675f","hairline":"#e1ddd4","control-border":"#767b72","accent":"#3f4d24","accent-hover":"#2f391b","on-accent":"#ffffff","data":"#5c6b41","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#ecede9","divider":"#e1ddd4","text-disabled":"#62675f","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"dark":{"adjusted":true,"color":{"canvas":"#171b18","surface":"#222822","card":"#292f29","foreground":"#f4f2ec","body":"#d7dbd3","muted":"#b8c0b7","hairline":"#3b443d","control-border":"#7e8c80","accent":"#90af54","accent-hover":"#9db868","on-accent":"#171b18","data":"#81955a","on-data":"#171b18","status-success":"#52a571","status-warning":"#c08c39","status-danger":"#d17e7a","status-info":"#6d99b8","accent-soft":"#333c2d","divider":"#3b443d","text-disabled":"#b8c0b7","content-sage":"#8fb5a0","content-slate":"#9db1c2","content-steel":"#a3b8cb","content-ochre":"#cfae7c","content-rose":"#d69bb0"}},"sepia":{"adjusted":false,"color":{"canvas":"#f4ebdd","surface":"#ebddca","card":"#fbf6ed","foreground":"#30291f","body":"#4b4133","muted":"#685847","hairline":"#d4c3ab","control-border":"#82715d","accent":"#3f4d24","accent-hover":"#2f391b","on-accent":"#ffffff","data":"#5c6b41","on-data":"#ffffff","status-success":"#356b49","status-warning":"#7f5d25","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#e8e5d9","divider":"#d4c3ab","text-disabled":"#685847","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}},"contrast":{"adjusted":false,"color":{"canvas":"#ffffff","surface":"#f0f0f0","card":"#ffffff","foreground":"#000000","body":"#1f1f1f","muted":"#404040","hairline":"#bdbdbd","control-border":"#767676","accent":"#3f4d24","accent-hover":"#2f391b","on-accent":"#ffffff","data":"#5c6b41","on-data":"#ffffff","status-success":"#356b49","status-warning":"#815e26","status-danger":"#a83f3a","status-info":"#3c617b","accent-soft":"#ecede9","divider":"#bdbdbd","text-disabled":"#404040","content-sage":"#4e7963","content-slate":"#43596b","content-steel":"#5c7891","content-ochre":"#8a6a3c","content-rose":"#a15a72"}}}},"spacing":{"xxs":{"value":4,"cssVar":"--space-xs"},"xs":{"value":8,"cssVar":"--space-sm"},"sm":{"value":12,"cssVar":"--space-lg"},"md":{"value":16,"cssVar":"--space-xl"},"lg":{"value":24,"cssVar":"--space-xxl"},"xl":{"value":32,"cssVar":"--space-block"},"xxl":{"value":48,"cssVar":"--space-gutter"},"section":{"value":64,"cssVar":"--space-section"}},"radius":{"xs":{"value":4,"cssVar":"--radius-xs"},"sm":{"value":8,"cssVar":"--radius-sm"},"md":{"value":10,"cssVar":"--radius-md"},"lg":{"value":14,"cssVar":"--radius-lg"},"xl":{"value":18,"cssVar":"--radius-xl"},"full":{"value":9999,"cssVar":"--radius-full"}},"size":{"control-height":{"value":42,"cssVar":"--control-height"},"input-height":{"value":44,"cssVar":"--input-height"},"icon-button-size":{"value":40,"cssVar":"--icon-button-size"},"tab-height":{"value":36,"cssVar":"--tab-height"},"row-height":{"value":48,"cssVar":"--row-height"},"nav-item-height":{"value":36,"cssVar":"--nav-item-height"},"sidebar-width":{"value":248,"cssVar":"--sidebar-width"},"content-max":{"value":1240,"cssVar":"--content-max"},"page-padding-x":{"value":40,"cssVar":"--page-padding-x"},"page-padding-y":{"value":32,"cssVar":"--page-padding-y"}},"shadow":{"popover":{"x":0,"y":8,"blur":24,"color":"#242721","alpha":0.08,"cssVar":"--shadow-popover","darkSurface":"none"},"overlay":{"x":0,"y":24,"blur":70,"color":"#242721","alpha":0.14,"cssVar":"--shadow-overlay","darkSurface":"none"}},"typography":{"display-lg":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":36,"weight":600,"lineHeight":1.2,"letterSpacing":-0.8},"display-md":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":30,"weight":600,"lineHeight":1.25,"letterSpacing":-0.6},"title-lg":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":22,"weight":600,"lineHeight":1.35,"letterSpacing":-0.3},"title-md":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":18,"weight":600,"lineHeight":1.4,"letterSpacing":-0.2},"body-md":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":15,"weight":400,"lineHeight":1.6,"letterSpacing":0},"body-sm":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":14,"weight":400,"lineHeight":1.55,"letterSpacing":0},"caption":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":12,"weight":500,"lineHeight":1.45,"letterSpacing":0},"button":{"family":"Pretendard Variable","fallbacks":["Pretendard","sans-serif"],"size":14,"weight":600,"lineHeight":1,"letterSpacing":0},"time":{"family":"JetBrains Mono","fallbacks":["ui-monospace","monospace"],"size":13,"weight":500,"lineHeight":1.4,"letterSpacing":0}},"icons":{"home":["M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"],"bell":["M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z","M10 20.5a2 2 0 0 0 4 0"],"calendar":["r:3.5,5,17,15.5,2","M3.5 9.5h17","M8 3v4","M16 3v4"],"flag":["M5.5 21V4","M5.5 4.5h11.5l-2.2 4 2.2 4H5.5"],"at":["c:12,12,3.5","M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.4 6.8"],"timeline":["M5 4v16","M9 8h10","M9 16h6.5","c:18.5,16,1.6"],"layers":["M12 4 3.5 8.5 12 13l8.5-4.5z","M3.5 13 12 17.5l8.5-4.5"],"board":["r:3.5,4.5,17,15,2","M9.2 4.5v15","M14.8 4.5v9"],"target":["c:12,12,8.5","c:12,12,4.5","c:12,12,1"],"users":["c:9,8.5,3","M3.5 19.5a5.5 5.5 0 0 1 11 0","c:17,9.5,2.5","M15.8 14.3a4.5 4.5 0 0 1 4.7 5.2"],"clock":["c:12,12,8.5","M12 7.5V12l3 2"],"check":["r:4,4,16,16,3","M8.5 12.2l2.5 2.5 4.5-5"],"repeat":["M17 3.5 20 6.5l-3 3","M20 6.5H9a5 5 0 0 0-5 5","M7 20.5l-3-3 3-3","M4 17.5h11a5 5 0 0 0 5-5"],"history":["M3.5 12a8.5 8.5 0 1 0 2.5-6","M3.5 4.5V9H8","M12 8v4.5l3 1.5"],"book":["M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2z","M5 20a1 1 0 0 0 1 1h13","M9 7.5h6"],"doc":["M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z","M14 3v5h5","M9 13h6","M9 17h4"],"note":["M5 4h14v10.5L14.5 19H5z","M14.5 19v-4.5H19"],"hash":["M9.5 4 8 20","M16 4l-1.5 16","M4.5 9h15.5","M4 15h15.5"],"list":["M9 6h11","M9 12h11","M9 18h11","M4.5 6h.01","M4.5 12h.01","M4.5 18h.01"],"wallet":["r:3.5,6,17,13,2","M3.5 10h17","M15.5 14.5h2"],"bars":["M4 20h16","M7.5 16.5v-5","M12 16.5v-10","M16.5 16.5v-7"],"pie":["M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z","M15 3.9A8.5 8.5 0 0 1 20.1 9H15z"],"pulse":["M3 12h4l2.5-6 5 12 2.5-6h4"],"compare":["M7 4 3.5 7.5 7 11","M3.5 7.5H17","M17 13l3.5 3.5L17 20","M20.5 16.5H7"],"star":["M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"],"sparkle":["M12 3.5v4","M12 16.5v4","M3.5 12h4","M16.5 12h4","M6.3 6.3l2.4 2.4","M15.3 15.3l2.4 2.4","M6.3 17.7l2.4-2.4","M15.3 8.7l2.4-2.4"],"briefcase":["r:3.5,7,17,12.5,2","M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7","M3.5 12.5h17"],"archive":["r:3.5,4,17,4.5,1","M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5","M10 12.5h4"],"calculator":["r:5,3,14,18,2","M8.5 7h7","M8.5 11.5h.01","M12 11.5h.01","M15.5 11.5h.01","M8.5 15.5h.01","M12 15.5h.01","M15.5 15.5h.01"],"tree":["r:9,3,6,4.5,1","r:3.5,16.5,6,4.5,1","r:14.5,16.5,6,4.5,1","M12 7.5v4.5","M6.5 16.5V12h11v4.5"],"bookOpen":["M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z","M12 6.5V20"],"lock":["r:5,10.5,14,10,2","M8 10.5v-3a4 4 0 0 1 8 0v3"],"share":["c:6,12,2.5","c:18,6,2.5","c:18,18,2.5","M8.2 10.8l7.6-3.6","M8.2 13.2l7.6 3.6"],"eye":["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z","c:12,12,3"],"clip":["M20 11.5l-7.8 7.8a5 5 0 0 1-7-7l8.3-8.3a3.3 3.3 0 0 1 4.7 4.7l-8.3 8.3a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6"],"image":["r:3.5,4.5,17,15,2","c:9,10,1.5","M20.5 16 15.5 11 7 19.5"],"ban":["c:12,12,8.5","M6 6l12 12"],"contacts":["r:4.5,3.5,15,17,2","c:12,10,2.5","M8 17a4 4 0 0 1 8 0"],"message":["M4.5 5h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-4.5 3.5V17h-1a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"],"globe":["c:12,12,8.5","M3.5 12h17","M12 3.5c2.4 2.4 3.5 5.5 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.5-3.5-8.5s1.1-6.1 3.5-8.5z"],"plusSquare":["r:4,4,16,16,3","M12 8.5v7","M8.5 12h7"],"trophy":["M8 4h8v5a4 4 0 0 1-8 0z","M8 6H5.5a2.5 2.5 0 0 0 2.6 3.4","M16 6h2.5a2.5 2.5 0 0 1-2.6 3.4","M12 13v4","M8.5 20h7","M10 17h4"],"medal":["c:12,14.5,5","M9 3.5l3 5.5 3-5.5"],"sync":["M20 11a8 8 0 0 0-14.5-4.5L4 8","M4 4v4h4","M4 13a8 8 0 0 0 14.5 4.5L20 16","M20 20v-4h-4"],"sliders":["M4 7h9","M17 7h3","c:15,7,2","M4 17h3","M11 17h9","c:9,17,2"],"shield":["M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6z"],"user":["c:12,8.5,3.5","M5 20a7 7 0 0 1 14 0"],"droplet":["M12 3.5c3 3.5 6 6.8 6 10a6 6 0 0 1-12 0c0-3.2 3-6.5 6-10z"],"grid":["r:4,4,7,7,1.5","r:13,4,7,7,1.5","r:4,13,7,7,1.5","r:13,13,7,7,1.5"],"pen":["M15.5 4.5l4 4L9 19H5v-4z","M13 7l4 4"],"zap":["M13 3 5 13.5h6L10 21l9-11h-6z"],"tag":["M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.2 7.2a1 1 0 0 1-1.4 0z","c:8,8,1.2"],"link":["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1","M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],"database":["e:12,6,7,2.5","M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6","M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"],"trash":["M4.5 7h15","M9.5 7V4.5h5V7","M6.5 7l1 13h9l1-13"],"help":["c:12,12,8.5","M9.6 9.5a2.5 2.5 0 0 1 4.9.7c0 1.7-2.5 2.2-2.5 3.8","M12 17h.01"],"search":["c:10.5,10.5,6","M15 15l5 5"],"menu":["M4 7h16","M4 12h16","M4 17h16"],"external":["M14 4h6v6","M20 4l-9 9","M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],"plus":["M12 5v14","M5 12h14"],"close":["M6.5 6.5l11 11","M17.5 6.5l-11 11"],"mic":["r:9,3.5,6,11,3","M5.5 11.5a6.5 6.5 0 0 0 13 0","M12 18v3","M8.5 21h7"],"tool":["M14.5 4.2a4.6 4.6 0 0 0-4.2 6.3l-5.6 5.6a2 2 0 0 0 2.8 2.8l5.6-5.6a4.6 4.6 0 0 0 6.3-4.2l-2.9 2.1-2.6-.8-.8-2.6z"],"mail":["r:3.5,5.5,17,13,2","M4 7.5l8 5.5 8-5.5"],"sun":["c:12,12,4","M12 3v2","M12 19v2","M3 12h2","M19 12h2","M5.6 5.6 7 7","M17 17l1.4 1.4","M5.6 18.4 7 17","M17 7l1.4-1.4"],"chevronLeft":["M15 5l-7 7 7 7"],"chevronRight":["M9 5l7 7-7 7"],"chevronDown":["M6 9l6 6 6-6"]},"navIcons":{"/":"home","/notifications":"bell","/calendar":"calendar","/dday":"flag","/mentions":"at","/career":"briefcase","/career/activities":"pen","/career/applications":"mail","/planner":"timeline","/planner/templates":"layers","/planner/canvas":"board","/focus":"target","/focus/together":"users","/events":"clock","/events/dday":"flag","/events/templates":"layers","/tasks":"check","/routines":"repeat","/routines/history":"history","/diary":"book","/diary/summary":"doc","/memos":"note","/tags":"hash","/my-posts":"list","/money":"wallet","/stats":"bars","/stats/daily":"pulse","/stats/category":"pie","/stats/compare":"compare","/stats/godlife":"star","/insight":"sparkle","/work":"briefcase","/work/history":"archive","/work/labor":"calculator","/work/wbs":"tree","/work/wiki":"bookOpen","/work/career":"lock","/share":"share","/share/groups":"users","/share/visibility":"eye","/share/files":"clip","/share/preview":"image","/share/blocked":"ban","/address":"contacts","/chat":"message","/community":"globe","/community/new":"plusSquare","/community/ranking":"trophy","/community/challenge":"medal","/sync":"sync","/admin":"user","/admin/cs":"message","/admin/billing":"wallet","/admin/moderation":"ban","/admin/content":"grid","/admin/notices":"bell","/admin/stats":"bars","/admin/logs":"pulse","/admin/audit":"history","/admin/settings":"sliders","/sitemap":"grid"},"settingsIcons":{"profile":"user","security":"shield","billing":"star","env":"sliders","forms":"pen","theme":"droplet","widgets":"grid","notifications":"bell","automation":"zap","category":"tag","integrations":"link","data":"database","trash":"trash","support":"help"},"brandSvg":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"24\" height=\"24\"><path d=\"M5 4.5v15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><path d=\"M9 8h10\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-dasharray=\"2.2 2.2\"/><path d=\"M9 16h6.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><circle cx=\"18\" cy=\"16\" r=\"2\" fill=\"currentColor\"/></svg>","nav":[{"label":"메인","items":[{"path":"/","name":"홈","title":"오늘의 리듬을 시작해요"},{"path":"/notifications","name":"알림","title":"초대·승인·시스템 알림을 확인해요"},{"path":"/calendar","name":"캘린더","title":"일정·D-Day·기록을 한눈에"},{"path":"/dday","name":"D-Day","title":"기다리는 순간을 모아봐요"},{"path":"/mentions","name":"멘션함","title":"나를 언급한 글을 모아봐요"}]},{"label":"커리어","items":[{"path":"/career","name":"커리어 대시보드","title":"목표와 다음 마감, 최근 활동을 한눈에"},{"path":"/career/activities","name":"활동 타임라인","title":"업무·학습·프로젝트 활동을 경력 자산으로 남겨요"},{"path":"/work/career","name":"경력·포트폴리오","title":"나만 보는 경력 기록이에요"},{"path":"/career/applications","name":"취업·이직 지원","title":"공고와 지원 단계, 마감·면접을 관리해요"}]},{"label":"플래너","items":[{"path":"/planner","name":"플래너","title":"계획과 실제를 나란히"},{"path":"/planner/templates","name":"템플릿 관리","title":"자주 쓰는 하루를 저장해요"},{"path":"/planner/canvas","name":"프로젝트 캔버스","title":"프로젝트를 보드로 관리해요"},{"path":"/focus","name":"집중 모드","title":"지금 이 순간에 몰입해요"},{"path":"/focus/together","name":"같이 집중","title":"함께라서 더 잘 되는 집중"}]},{"label":"업무·프로젝트","items":[{"path":"/work/wbs","name":"WBS","title":"작업을 분해하고 진척을 굴려요"},{"path":"/work","name":"업무 리포트","title":"업무 시간을 정리해요"},{"path":"/work/wiki","name":"업무 위키","title":"업무 지식을 문서로 쌓아요"},{"path":"/work/labor","name":"공수 계산","title":"인원·기간·투입률로 공수를 계산해요"}]},{"label":"기록","items":[{"path":"/events","name":"일정","title":"일정을 한눈에 관리해요"},{"path":"/events/dday","name":"D-Day 관리","title":"중요한 날짜를 관리해요"},{"path":"/events/templates","name":"일정 템플릿","title":"자주 쓰는 일정을 저장해요"},{"path":"/tasks","name":"할 일","title":"오늘 해야 할 일"},{"path":"/routines","name":"루틴","title":"작은 반복을 쌓아가요"},{"path":"/routines/history","name":"루틴 히스토리","title":"꾸준함의 기록"},{"path":"/diary","name":"다이어리","title":"오늘을 기록해요"},{"path":"/diary/summary","name":"기간 요약","title":"지난 기록을 요약해요"},{"path":"/memos","name":"메모","title":"생각을 놓치지 마세요 · 작성/변환은 모달로 열려요"},{"path":"/tags","name":"태그 모아보기","title":"해시태그로 모든 글을 모아봐요"},{"path":"/my-posts","name":"내 글","title":"내가 쓴 글을 모아봐요"},{"path":"/money","name":"머니로그","title":"수입과 지출을 기록해요"}]},{"label":"인사이트","items":[{"path":"/stats","name":"통계 보드","title":"포틀릿으로 내 통계를 구성해요"},{"path":"/stats/daily","name":"일간 통계","title":"내 리듬을 돌아봐요"},{"path":"/stats/category","name":"카테고리 통계","title":"카테고리별 추이를 봐요"},{"path":"/stats/compare","name":"비교 분석","title":"계획 대비 실제를 깊게 비교해요"},{"path":"/stats/godlife","name":"갓생 리포트","title":"이번 주 갓생 점수"},{"path":"/insight","name":"AI 리포트","title":"AI가 발견한 나의 패턴"},{"path":"/work/history","name":"업무 히스토리","title":"업무 인수인계 기록"}]},{"label":"소셜","items":[{"path":"/share","name":"공유","title":"함께 쓰는 캘린더"},{"path":"/share/groups","name":"캘린더 그룹","title":"그룹으로 일정을 공유해요"},{"path":"/share/visibility","name":"공유 가시성","title":"공개 범위를 설정해요"},{"path":"/share/files","name":"공유 첨부","title":"공유된 파일과 다운로드 기간을 관리해요"},{"path":"/share/preview","name":"공유 프리뷰","title":"SNS 공유 이미지를 만들어요"},{"path":"/share/blocked","name":"차단 목록","title":"차단한 사용자를 관리해요"},{"path":"/address","name":"주소록","title":"친구·지인을 관리해요"},{"path":"/chat","name":"채팅","title":"대화를 이어가요"},{"path":"/community","name":"커뮤니티","title":"함께 갓생을 살아봐요"},{"path":"/community/new","name":"커뮤니티 만들기","title":"새 커뮤니티를 만들어요"},{"path":"/community/ranking","name":"랭킹","title":"챌린지 인증 랭킹"},{"path":"/community/challenge","name":"커뮤니티 챌린지","title":"커뮤니티에서 함께하는 챌린지"},{"path":"/sync","name":"동기화","title":"외부 캘린더와 동기화해요"}]}],"settingsNav":[{"label":"내 계정","items":[{"id":"profile","label":"프로필","fallbackIcon":"☺","desc":"닉네임·사진·비밀번호"},{"id":"security","label":"보안 · 계정","fallbackIcon":"⊘","desc":"로그인과 계정 보호"},{"id":"billing","label":"구독 · 멤버십","fallbackIcon":"★","desc":"요금제와 결제"}]},{"label":"화면 · 작성","items":[{"id":"env","label":"환경 설정","fallbackIcon":"⚙","desc":"기본 모드·화면 밀도·표시 언어·기본값"},{"id":"forms","label":"글양식 · 화면 구성","fallbackIcon":"✎","desc":"모드별 작성 항목과 포틀릿"},{"id":"theme","label":"테마 · 디자인","fallbackIcon":"◑","desc":"표면 테마와 포인트 컬러"},{"id":"widgets","label":"위젯 설정","fallbackIcon":"▦","desc":"홈 위젯 표시와 크기"},{"id":"menu","label":"내 메뉴","fallbackIcon":"☆","desc":"사이드바 맨 위에 둘 메뉴와 모든 메뉴 펼치기"}]},{"label":"알림 · 자동화","items":[{"id":"notifications","label":"알림 설정","fallbackIcon":"◈","desc":"채널·카테고리·알림톡"},{"id":"automation","label":"자동화 · AI","fallbackIcon":"⚡","desc":"자동 규칙과 AI 연동"}]},{"label":"데이터","items":[{"id":"category","label":"카테고리","fallbackIcon":"▧","desc":"기록 분류 기준"},{"id":"integrations","label":"연동 설정","fallbackIcon":"⇄","desc":"외부 캘린더 연결"},{"id":"data","label":"데이터 관리","fallbackIcon":"⇅","desc":"백업·내보내기·가져오기"},{"id":"trash","label":"휴지통","fallbackIcon":"⊗","desc":"삭제한 항목 복구"}]},{"label":"도움","items":[{"id":"support","label":"고객지원","fallbackIcon":"♧","desc":"문의와 도움말"}]}],"menuStatus":{"/focus/together":"준비 중","/work":"준비 중","/events/templates":"준비 중","/stats/daily":"준비 중","/stats/category":"준비 중","/stats/compare":"준비 중","/work/history":"준비 중","/insight":"연결 전","/sync":"연결 전"}};
const SCREENS = {"$description":"Timebar Diary Figma 목업 화면 명세. 플러그인(plugin/code.js)이 이 구조를 읽어 프레임을 그린다. 문구와 예시 데이터는 frontend 소스(store/appState.js 시연 시드, 각 화면 템플릿)에서 옮겼다. 로그아웃 상태의 시연 화면이며 서버 저장·실연동 상태를 나타내지 않는다.","meta":{"date":"2026-12-02","state":"로그아웃 · 사용자 유형 고르기 전 · 라이트 + 포레스트","sampleNote":"플래너의 실제 기록 블록(디자인 싱크 미팅 48:00)은 비교 모습을 보여 주려고 넣은 목업 예시다. 앱의 실제 기록은 서버에서 온다."},"templates":{"icon-btn":{"type":"frame","name":"icon-button · {{label}}","dir":"H","w":40,"h":40,"align":"center","cross":"center","fill":"card","stroke":"hairline","radius":"full","children":[{"type":"icon","icon":"{{icon}}","size":20,"color":"foreground"}]},"text-btn":{"type":"frame","name":"button-text · {{label}}","dir":"H","pad":[8,12],"radius":"sm","cross":"center","children":[{"type":"text","text":"{{label}}","style":"button","color":"{{color}}"}]},"page-header":{"type":"frame","name":"header","dir":"H","w":"fill","align":"between","cross":"end","gap":"md","children":[{"type":"frame","name":"page-heading","dir":"V","gap":"xs","w":"fill","children":[{"type":"text","text":"{{eyebrow}}","style":"caption","color":"muted"},{"type":"text","text":"{{title}}","style":"display-md","color":"foreground"},{"if":"{{desc}}","type":"text","text":"{{desc}}","style":"body-sm","color":"body"}]},{"type":"frame","name":"actions","dir":"H","gap":"xs","cross":"center","children":[{"type":"ref","ref":"icon-btn","args":{"icon":"search","label":"통합 검색"}},{"type":"ref","ref":"icon-btn","args":{"icon":"bell","label":"알림"}},{"type":"ref","ref":"icon-btn","args":{"icon":"at","label":"멘션함"}},{"if":"{{primaryCompose}}","type":"instance","component":"Button/Kind=Primary, State=Default","texts":{"Label":"새 글 작성"},"showIcon":true},{"if":"{{secondaryCompose}}","type":"instance","component":"Button/Kind=Secondary, State=Default","texts":{"Label":"새 글 작성"},"showIcon":true}]}]},"mobile-header":{"type":"frame","name":"header · 모바일","dir":"H","w":"fill","cross":"center","gap":"sm","children":[{"type":"frame","name":"hamburger · 메뉴 열기","dir":"H","w":44,"h":44,"align":"center","cross":"center","children":[{"type":"icon","icon":"menu","size":22,"color":"foreground"}]},{"type":"frame","name":"page-heading","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"{{eyebrow}}","style":"caption","color":"muted"},{"type":"text","text":"{{title}}","style":"display-md","size":24,"color":"foreground"},{"if":"{{desc}}","type":"text","text":"{{desc}}","style":"body-sm","color":"body","w":"fill"}]},{"if":"{{primaryCompose}}","type":"instance","component":"Button/Kind=Primary, State=Default","texts":{"Label":"새 글 작성"},"showIcon":true}]},"card-head":{"type":"frame","name":"head","dir":"H","w":"fill","align":"between","cross":"start","gap":"sm","children":[{"type":"frame","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"{{title}}","style":"title-md","color":"foreground"},{"type":"text","text":"{{desc}}","style":"body-sm","color":"muted","w":"fill"}]},{"if":"{{link}}","type":"ref","ref":"text-btn","args":{"label":"{{link}}","color":"accent"}}]},"sample-label":{"type":"text","name":"sample-label","text":"시연용 예시 데이터","style":"caption","color":"muted"},"event-row":{"type":"frame","name":"event · {{title}}","dir":"H","w":"fill","gap":"sm","cross":"center","pad":[12,0],"strokeBottom":"hairline","children":[{"type":"text","text":"{{time}}","style":"time","color":"muted","w":44},{"type":"rect","w":3,"h":32,"fill":"data","radius":"xs"},{"type":"frame","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"{{title}}","style":"body-md","weight":600,"color":"foreground"},{"type":"text","text":"{{meta}}","style":"caption","color":"muted"}]}]},"check-row":{"type":"frame","name":"check · {{title}}","dir":"H","w":"fill","gap":"sm","cross":"center","pad":[8,0],"children":[{"if":"{{done}}","type":"instance","component":"Checkbox/State=On"},{"if":"{{todo}}","type":"instance","component":"Checkbox/State=Off"},{"type":"frame","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"{{title}}","style":"body-md","color":"{{titleColor}}","strike":"{{done}}","w":"fill"},{"type":"text","text":"{{meta}}","style":"caption","color":"muted"}]}]},"metric":{"type":"frame","name":"widget · {{label}}","dir":"V","w":"fill","h":132,"pad":"lg","gap":"xs","fill":"card","stroke":"hairline","radius":"lg","children":[{"if":"{{sample}}","type":"ref","ref":"sample-label"},{"type":"text","text":"{{label}}","style":"body-sm","weight":500,"color":"body"},{"type":"frame","dir":"H","gap":"xxs","cross":"baseline","children":[{"type":"text","text":"{{value}}","style":"time","size":28,"color":"foreground"},{"type":"text","text":"{{unit}}","style":"body-sm","color":"foreground"}]},{"if":"{{progress}}","type":"frame","name":"progress","w":"fill","h":6,"fill":"surface","radius":"full","clip":true,"children":[{"type":"rect","w":"{{progress}}","h":6,"fill":"{{progressColor}}","radius":"full","abs":{"x":0,"y":0}}]},{"type":"text","text":"{{note}}","style":"body-sm","color":"body"}]},"segmented":{"type":"frame","name":"segmented-tab","dir":"H","gap":"xxs","pad":"xxs","fill":"surface","radius":"md","children":[{"type":"frame","name":"{{a}} · 선택됨","dir":"H","pad":[8,14],"fill":"card","stroke":"hairline","radius":"sm","cross":"center","children":[{"type":"text","text":"{{a}}","style":"button","color":"foreground"}]},{"type":"frame","name":"{{b}}","dir":"H","pad":[8,14],"radius":"sm","cross":"center","children":[{"type":"text","text":"{{b}}","style":"button","color":"body"}]},{"if":"{{c}}","type":"frame","name":"{{c}}","dir":"H","pad":[8,14],"radius":"sm","cross":"center","children":[{"type":"text","text":"{{c}}","style":"button","color":"body"}]}]},"bar-pair":{"type":"frame","name":"bar · {{label}}","dir":"V","w":"fill","gap":"xxs","cross":"center","children":[{"type":"frame","dir":"H","gap":"xxs","h":96,"cross":"end","children":[{"type":"rect","name":"계획","w":14,"h":"{{plan}}","fill":"card","stroke":"control-border","dash":true,"radius":"xs"},{"type":"rect","name":"실제 기록","w":14,"h":"{{actual}}","fill":"data","radius":"xs"}]},{"type":"text","text":"{{label}}","style":"caption","color":"muted"}]},"legend":{"type":"frame","name":"범례","dir":"H","gap":"md","cross":"center","children":[{"type":"frame","dir":"H","gap":"xxs","cross":"center","children":[{"type":"rect","w":14,"h":10,"fill":"card","stroke":"control-border","dash":true,"radius":"xs"},{"type":"text","text":"계획","style":"caption","color":"body"}]},{"type":"frame","dir":"H","gap":"xxs","cross":"center","children":[{"type":"rect","w":14,"h":10,"fill":"data","radius":"xs"},{"type":"text","text":"실제 기록","style":"caption","color":"body"}]}]},"hour":{"type":"text","text":"{{t}}","style":"time","size":12,"color":"muted"},"field":{"type":"frame","name":"field · {{label}}","dir":"V","w":"fill","gap":"xxs","children":[{"type":"text","text":"{{label}}","style":"body-sm","size":13,"weight":600,"color":"foreground"},{"type":"frame","name":"input","dir":"H","w":"fill","h":44,"pad":[0,12],"cross":"center","fill":"card","stroke":"hairline","radius":"sm"}]},"option-card":{"type":"frame","name":"option-card · {{label}}","dir":"H","w":"fill","gap":"sm","pad":"md","cross":"center","fill":"{{fill}}","stroke":"{{stroke}}","strokeW":"{{strokeW}}","radius":"lg","children":[{"type":"frame","name":"surface-swatch","mode":"{{mode}}","dir":"H","w":56,"h":40,"pad":6,"gap":"xxs","cross":"end","fill":"canvas","stroke":"hairline","radius":"sm","children":[{"type":"frame","dir":"V","w":"fill","h":28,"pad":4,"gap":3,"fill":"card","stroke":"hairline","radius":"xs","children":[{"type":"rect","w":18,"h":3,"fill":"foreground","radius":"xs"},{"type":"rect","w":12,"h":3,"fill":"muted","radius":"xs"}]},{"type":"rect","w":12,"h":8,"fill":"accent","radius":"xs"}]},{"type":"frame","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"{{label}}","style":"body-md","weight":600,"color":"foreground"},{"type":"text","text":"{{desc}}","style":"caption","color":"muted","w":"fill"}]},{"if":"{{selected}}","type":"icon","icon":"check","size":18,"color":"accent"}]},"accent-card":{"type":"frame","name":"accent-card · {{label}}","dir":"H","w":"fill","gap":"sm","pad":"md","cross":"center","fill":"{{fill}}","stroke":"{{stroke}}","strokeW":"{{strokeW}}","radius":"lg","children":[{"type":"frame","name":"accent-chips","dir":"H","gap":"xxs","children":[{"type":"ellipse","w":18,"h":18,"fill":"@{{key}}.accent"},{"type":"ellipse","w":18,"h":18,"fill":"@{{key}}.data"}]},{"type":"frame","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"{{label}}","style":"body-md","weight":600,"color":"foreground"},{"type":"text","text":"{{desc}}","style":"caption","color":"muted"}]},{"if":"{{selected}}","type":"icon","icon":"check","size":18,"color":"accent"}]}},"components":[{"set":"Button","variant":"Kind=Primary, State=Default","node":{"type":"frame","dir":"H","h":42,"pad":[0,24],"gap":"xs","align":"center","cross":"center","fill":"accent","radius":"md","children":[{"type":"icon","name":"Icon","icon":"plus","size":16,"color":"on-accent","hidden":true},{"type":"text","name":"Label","text":"버튼","style":"button","color":"on-accent"}]}},{"set":"Button","variant":"Kind=Primary, State=Hover","node":{"type":"frame","dir":"H","h":42,"pad":[0,24],"align":"center","cross":"center","fill":"accent-hover","radius":"md","children":[{"type":"text","name":"Label","text":"버튼","style":"button","color":"on-accent"}]}},{"set":"Button","variant":"Kind=Primary, State=Focus","node":{"type":"frame","dir":"H","pad":4,"stroke":"accent","strokeW":2,"radius":14,"children":[{"type":"frame","dir":"H","h":42,"pad":[0,24],"align":"center","cross":"center","fill":"accent","radius":"md","children":[{"type":"text","name":"Label","text":"버튼","style":"button","color":"on-accent"}]}]}},{"set":"Button","variant":"Kind=Primary, State=Disabled","node":{"type":"frame","dir":"H","h":42,"pad":[0,24],"align":"center","cross":"center","fill":"accent","radius":"md","opacity":0.5,"children":[{"type":"text","name":"Label","text":"버튼","style":"button","color":"on-accent"}]}},{"set":"Button","variant":"Kind=Primary, State=Loading","node":{"type":"frame","dir":"H","h":42,"pad":[0,24],"align":"center","cross":"center","fill":"accent","radius":"md","children":[{"type":"text","name":"Label","text":"로그인하는 중…","style":"button","color":"on-accent"}]}},{"set":"Button","variant":"Kind=Secondary, State=Default","node":{"type":"frame","dir":"H","h":42,"pad":[0,24],"gap":"xs","align":"center","cross":"center","fill":"card","stroke":"control-border","radius":"md","children":[{"type":"icon","name":"Icon","icon":"plus","size":16,"color":"foreground","hidden":true},{"type":"text","name":"Label","text":"버튼","style":"button","color":"foreground"}]}},{"set":"Button","variant":"Kind=Secondary, State=Hover","node":{"type":"frame","dir":"H","h":42,"pad":[0,24],"align":"center","cross":"center","fill":"surface","stroke":"control-border","radius":"md","children":[{"type":"text","name":"Label","text":"버튼","style":"button","color":"foreground"}]}},{"set":"Button","variant":"Kind=Secondary, State=Disabled","node":{"type":"frame","dir":"H","h":42,"pad":[0,24],"align":"center","cross":"center","fill":"card","stroke":"control-border","radius":"md","opacity":0.5,"children":[{"type":"text","name":"Label","text":"버튼","style":"button","color":"foreground"}]}},{"set":"Button","variant":"Kind=Text, State=Default","node":{"type":"frame","dir":"H","pad":[8,12],"align":"center","cross":"center","radius":"sm","children":[{"type":"text","name":"Label","text":"버튼","style":"button","color":"accent"}]}},{"set":"Input","variant":"State=Default","node":{"type":"frame","dir":"V","w":320,"gap":"xxs","children":[{"type":"text","name":"Label","text":"라벨","style":"body-sm","weight":600,"color":"foreground"},{"type":"frame","dir":"H","w":"fill","h":44,"pad":[0,12],"cross":"center","fill":"card","stroke":"control-border","radius":"md","children":[{"type":"text","name":"Value","text":"입력값","style":"body-md","color":"foreground"}]},{"type":"text","name":"Help","text":"도움말","style":"caption","color":"muted"}]}},{"set":"Input","variant":"State=Focus","node":{"type":"frame","dir":"V","w":320,"gap":"xxs","children":[{"type":"text","name":"Label","text":"라벨","style":"body-sm","weight":600,"color":"foreground"},{"type":"frame","dir":"H","w":"fill","pad":2,"stroke":"accent","strokeW":2,"radius":14,"children":[{"type":"frame","dir":"H","w":"fill","h":44,"pad":[0,12],"cross":"center","fill":"card","stroke":"control-border","radius":"md","children":[{"type":"text","name":"Value","text":"입력값","style":"body-md","color":"foreground"}]}]},{"type":"text","name":"Help","text":"도움말","style":"caption","color":"muted"}]}},{"set":"Input","variant":"State=Error","node":{"type":"frame","dir":"V","w":320,"gap":"xxs","children":[{"type":"text","name":"Label","text":"라벨","style":"body-sm","weight":600,"color":"foreground"},{"type":"frame","dir":"H","w":"fill","h":44,"pad":[0,12],"cross":"center","fill":"card","stroke":"status-danger","radius":"md","children":[{"type":"text","name":"Value","text":"입력값","style":"body-md","color":"foreground"}]},{"type":"frame","dir":"H","gap":"xxs","cross":"center","children":[{"type":"icon","icon":"help","size":16,"color":"status-danger"},{"type":"text","name":"Help","text":"오류 문구","style":"caption","color":"status-danger"}]}]}},{"set":"Checkbox","variant":"State=Off","node":{"type":"frame","dir":"H","w":20,"h":20,"fill":"card","stroke":"control-border","radius":"xs"}},{"set":"Checkbox","variant":"State=On","node":{"type":"frame","dir":"H","w":20,"h":20,"align":"center","cross":"center","fill":"accent","radius":"xs","children":[{"type":"svg","svg":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 16 16\" width=\"14\" height=\"14\"><path d=\"M3.5 8.5l3 3 6-7\" fill=\"none\" stroke=\"#000000\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>","color":"on-accent"}]}},{"set":"TimeBlock","variant":"Type=Plan","node":{"type":"frame","dir":"H","w":240,"h":31,"pad":[4,8],"gap":"xs","cross":"center","fill":"card","stroke":"control-border","dash":true,"radius":"sm","children":[{"type":"text","name":"Title","text":"계획","style":"body-sm","color":"body"}]}},{"set":"TimeBlock","variant":"Type=Actual","node":{"type":"frame","dir":"H","w":240,"h":31,"pad":[4,8],"gap":"xs","cross":"center","fill":"card","stroke":"hairline","strokeLeft":3,"strokeLeftColor":"data","radius":"sm","children":[{"type":"text","name":"Title","text":"실제 기록","style":"body-sm","size":13,"weight":600,"color":"foreground"},{"type":"text","name":"Time","text":"00:00","style":"time","size":12,"color":"muted"}]}}],"pages":[{"name":"00 안내","builtin":"cover"},{"name":"01 토큰","builtin":"tokens"},{"name":"02 컴포넌트","builtin":"components"},{"name":"03 웹 1440","frames":[{"name":"웹 · 로그인 (/auth/login)","w":1440,"h":900,"node":{"type":"frame","dir":"H","fill":"canvas","children":[{"type":"frame","name":"auth-side","dir":"V","w":"fill","h":"fill","pad":48,"align":"between","fill":"foreground","children":[{"type":"frame","name":"auth-brand","dir":"H","gap":"xs","cross":"center","children":[{"type":"brand","size":28,"color":"on-accent"},{"type":"text","text":"Timebar Diary","style":"body-md","weight":600,"color":"on-accent"}]},{"type":"frame","dir":"V","w":400,"gap":"md","children":[{"type":"text","text":"계획과 실제 기록","style":"caption","weight":600,"color":"on-accent"},{"type":"text","text":"계획한 하루와\n실제로 산 하루,\n같은 타임라인 위에서.","style":"display-lg","lineHeight":1.25,"color":"on-accent","w":"fill"},{"type":"text","text":"타임바 다이어리는 당신의 계획과 실행 사이의 간격을 시각화해 더 나은 내일을 계획하도록 돕습니다.","style":"body-md","color":"on-accent","opacity":0.7,"w":"fill"}]},{"type":"text","text":"© 2026 Timebar Diary","style":"body-sm","color":"on-accent","opacity":0.6}]},{"type":"frame","name":"auth-form","dir":"V","w":"fill","h":"fill","pad":48,"align":"center","cross":"center","children":[{"type":"ref","ref":"login-form"}]}]}},{"name":"웹 · 홈 (/)","w":1440,"h":1360,"themeVariants":["dark","sepia","contrast"],"node":{"type":"frame","dir":"H","fill":"canvas","children":[{"type":"sidebar","active":"/","open":["메인"]},{"type":"frame","name":"main","dir":"V","w":"fill","h":"fill","pad":[32,40,64,40],"gap":"xl","clip":true,"children":[{"type":"ref","ref":"page-header","args":{"eyebrow":"메인","title":"오늘","desc":"2026년 12월 2일 수요일","primaryCompose":true}},{"type":"frame","name":"home 위쪽","dir":"V","w":"fill","gap":"xxl","children":[{"type":"ref","ref":"persona-hint"},{"type":"ref","ref":"today-band"}]},{"type":"ref","ref":"dashboard-toolbar"},{"type":"frame","name":"widget-grid · 1~2행","dir":"H","w":"fill","gap":"md","children":[{"type":"ref","ref":"events-widget","args":{"h":280}},{"type":"frame","dir":"V","w":"fill","gap":"md","children":[{"type":"ref","ref":"career-widget","args":{"h":132}},{"type":"ref","ref":"routine-widget","args":{"h":132}}]}]},{"type":"frame","name":"widget-grid · 3행","dir":"H","w":"fill","gap":"md","children":[{"type":"ref","ref":"metric","args":{"label":"할 일 진행","value":"33","unit":"%","progress":72,"progressColor":"accent","note":"1/3 완료"}},{"type":"ref","ref":"metric","args":{"label":"루틴 달성률","value":"33","unit":"%","progress":72,"progressColor":"data","note":"1/3 완료"}},{"type":"ref","ref":"metric","args":{"label":"집중 시간","value":"2","unit":"h 40m","note":"어제보다 24분 더 집중했어요","sample":true}},{"type":"ref","ref":"metric","args":{"label":"갓생 점수","value":"33","unit":"점","note":"루틴 50% + 할 일 50%"}}]},{"type":"frame","name":"widget-grid · 4행","dir":"H","w":"fill","gap":"md","children":[{"type":"ref","ref":"dday-widget","args":{"h":132}},{"type":"ref","ref":"donut-widget","args":{"h":132}}]}]}]}},{"name":"웹 · 일간 플래너 (/planner/daily)","w":1440,"h":1240,"node":{"type":"frame","dir":"H","fill":"canvas","children":[{"type":"sidebar","active":"/planner","open":["메인","플래너"]},{"type":"frame","name":"main","dir":"V","w":"fill","h":"fill","pad":[32,40,64,40],"gap":"xl","clip":true,"children":[{"type":"ref","ref":"page-header","args":{"eyebrow":"플래너","title":"일간 플래너","secondaryCompose":true}},{"type":"ref","ref":"planner-controls"},{"type":"frame","name":"planner planner-day","dir":"H","w":"fill","gap":"md","cross":"start","children":[{"type":"ref","ref":"timebar-card","args":{"w":"fill","gridW":668,"midX":334,"planX":8,"laneW":322,"actualX":338,"recordDir":"H","recordPad":"md"}},{"type":"ref","ref":"planner-side","args":{"w":340}}]}]}]}},{"name":"웹 · 환경설정 > 테마 · 디자인 (/settings/theme)","w":1440,"h":1100,"node":{"type":"frame","dir":"H","fill":"canvas","children":[{"type":"sidebar","active":"/settings","open":["메인"]},{"type":"frame","name":"main","dir":"V","w":"fill","h":"fill","pad":[32,40,64,40],"gap":"xl","clip":true,"children":[{"type":"ref","ref":"page-header","args":{"eyebrow":"환경설정","title":"환경설정","secondaryCompose":true}},{"type":"frame","name":"settings","dir":"H","w":"fill","gap":"lg","cross":"start","children":[{"type":"settingsMenu","active":"theme","w":248},{"type":"ref","ref":"theme-settings","args":{"controlsW":360}}]}]}]}}]},{"name":"04 모바일 390","frames":[{"name":"모바일 · 로그인","w":390,"h":"hug","node":{"type":"frame","dir":"V","fill":"canvas","children":[{"type":"frame","name":"auth-side","dir":"V","w":"fill","pad":32,"gap":"lg","fill":"foreground","children":[{"type":"frame","name":"auth-brand","dir":"H","gap":"xs","cross":"center","children":[{"type":"brand","size":28,"color":"on-accent"},{"type":"text","text":"Timebar Diary","style":"body-md","weight":600,"color":"on-accent"}]},{"type":"frame","dir":"V","w":"fill","gap":"md","children":[{"type":"text","text":"계획과 실제 기록","style":"caption","weight":600,"color":"on-accent"},{"type":"text","text":"계획한 하루와\n실제로 산 하루,\n같은 타임라인 위에서.","style":"display-lg","size":30,"lineHeight":1.25,"color":"on-accent","w":"fill"},{"type":"text","text":"타임바 다이어리는 당신의 계획과 실행 사이의 간격을 시각화해 더 나은 내일을 계획하도록 돕습니다.","style":"body-md","color":"on-accent","opacity":0.7,"w":"fill"}]},{"type":"text","text":"© 2026 Timebar Diary","style":"body-sm","color":"on-accent","opacity":0.6}]},{"type":"frame","name":"auth-form","dir":"V","w":"fill","pad":[32,16,48,16],"cross":"center","children":[{"type":"ref","ref":"login-form"}]}]}},{"name":"모바일 · 홈","w":390,"h":"hug","node":{"type":"frame","dir":"V","pad":[16,16,64,16],"gap":"xl","fill":"canvas","children":[{"type":"ref","ref":"mobile-header","args":{"eyebrow":"메인","title":"오늘","desc":"2026년 12월 2일 수요일","primaryCompose":true}},{"type":"frame","name":"home 위쪽","dir":"V","w":"fill","gap":"xxl","children":[{"type":"ref","ref":"persona-hint"},{"type":"ref","ref":"today-band-mobile"}]},{"type":"ref","ref":"dashboard-toolbar"},{"type":"frame","name":"widget-grid · 1열","dir":"V","w":"fill","gap":"md","children":[{"type":"ref","ref":"events-widget"},{"type":"ref","ref":"career-widget"},{"type":"ref","ref":"routine-widget"},{"type":"ref","ref":"metric","args":{"label":"할 일 진행","value":"33","unit":"%","progress":102,"progressColor":"accent","note":"1/3 완료"}},{"type":"ref","ref":"metric","args":{"label":"루틴 달성률","value":"33","unit":"%","progress":102,"progressColor":"data","note":"1/3 완료"}},{"type":"ref","ref":"metric","args":{"label":"집중 시간","value":"2","unit":"h 40m","note":"어제보다 24분 더 집중했어요","sample":true}},{"type":"ref","ref":"dday-widget"},{"type":"ref","ref":"donut-widget"},{"type":"ref","ref":"metric","args":{"label":"갓생 점수","value":"33","unit":"점","note":"루틴 50% + 할 일 50%"}}]}]}},{"name":"모바일 · 일간 플래너","w":390,"h":"hug","node":{"type":"frame","dir":"V","pad":[16,16,64,16],"gap":"xl","fill":"canvas","children":[{"type":"ref","ref":"mobile-header","args":{"eyebrow":"플래너","title":"일간 플래너"}},{"type":"ref","ref":"planner-controls-mobile"},{"type":"ref","ref":"timebar-card","args":{"w":"fill","gridW":270,"midX":135,"planX":8,"laneW":123,"actualX":139,"recordDir":"V","recordPad":"sm","recordW":"fill"}},{"type":"ref","ref":"planner-side","args":{"w":"fill"}}]}},{"name":"모바일 · 메뉴 열림","w":390,"h":844,"node":{"type":"frame","fill":"canvas","clip":true,"children":[{"type":"frame","name":"본문(가려짐)","dir":"V","w":390,"pad":16,"gap":"xl","fill":"canvas","abs":{"x":0,"y":0},"children":[{"type":"ref","ref":"mobile-header","args":{"eyebrow":"메인","title":"오늘","desc":"2026년 12월 2일 수요일","primaryCompose":true}},{"type":"ref","ref":"persona-hint"},{"type":"ref","ref":"today-band-mobile"}]},{"type":"rect","name":"scrim","w":390,"h":844,"fill":"#000000","fillOpacity":0.4,"abs":{"x":0,"y":0}},{"type":"sidebar","active":"/","open":["메인"],"h":844,"abs":{"x":0,"y":0}}]}}]}],"fragments":{"login-form":{"type":"frame","name":"auth-form-inner","dir":"V","w":358,"gap":"md","children":[{"type":"text","text":"로그인","style":"title-lg","color":"foreground"},{"type":"ref","ref":"field","args":{"label":"이메일"}},{"type":"frame","name":"field · 비밀번호","dir":"V","w":"fill","gap":"xxs","children":[{"type":"frame","dir":"H","w":"fill","align":"between","cross":"center","children":[{"type":"text","text":"비밀번호","style":"body-sm","size":13,"weight":600,"color":"foreground"},{"type":"text","text":"비밀번호를 잊으셨나요?","style":"body-sm","size":13,"color":"accent"}]},{"type":"frame","name":"input","dir":"H","w":"fill","h":44,"pad":[0,12],"cross":"center","fill":"card","stroke":"hairline","radius":"sm"},{"type":"text","text":"이 탭을 사용하는 동안 로그인 상태를 유지해요.","style":"caption","color":"muted","w":"fill"}]},{"type":"instance","component":"Button/Kind=Primary, State=Default","texts":{"Label":"로그인"},"w":"fill"},{"type":"frame","name":"또는","dir":"H","w":"fill","gap":"xs","cross":"center","children":[{"type":"rect","w":"fill","h":1,"fill":"hairline"},{"type":"text","text":"또는","style":"caption","color":"muted"},{"type":"rect","w":"fill","h":1,"fill":"hairline"}]},{"type":"frame","name":"auth-social","dir":"H","w":"fill","gap":"xs","children":[{"type":"frame","name":"Google","dir":"H","w":"fill","h":42,"align":"center","cross":"center","fill":"card","stroke":"hairline","radius":"sm","children":[{"type":"text","text":"Google","style":"body-sm","size":13,"weight":600,"color":"foreground"}]},{"type":"frame","name":"Kakao","dir":"H","w":"fill","h":42,"align":"center","cross":"center","fill":"card","stroke":"hairline","radius":"sm","children":[{"type":"text","text":"Kakao","style":"body-sm","size":13,"weight":600,"color":"foreground"}]}]},{"type":"frame","dir":"H","w":"fill","gap":"xxs","align":"center","children":[{"type":"text","text":"아직 계정이 없으신가요?","style":"body-sm","color":"body"},{"type":"text","text":"회원가입","style":"body-sm","weight":600,"color":"accent"}]}]},"today-band":{"type":"frame","name":"today-band","dir":"H","w":"fill","pad":[24,32],"gap":"xl","cross":"center","fill":"surface","radius":"xl","children":[{"type":"frame","name":"quick-capture","dir":"V","w":"fill","gap":"md","children":[{"type":"text","text":"중요한 한 가지에\n집중해 볼까요?","style":"title-lg","color":"foreground"},{"type":"ref","ref":"quick-capture-form","args":{"rowDir":"H"}}]},{"type":"frame","name":"today-side","dir":"V","w":440,"gap":"md","pad":[0,0,0,32],"strokeLeftOnly":"hairline","children":[{"type":"ref","ref":"today-glance"},{"type":"ref","ref":"today-links"}]}]},"today-band-mobile":{"type":"frame","name":"today-band","dir":"V","w":"fill","pad":16,"gap":"md","fill":"surface","radius":"xl","children":[{"type":"text","text":"중요한 한 가지에\n집중해 볼까요?","style":"title-lg","color":"foreground"},{"type":"ref","ref":"quick-capture-form","args":{"rowDir":"V","btnW":"fill"}},{"type":"rect","w":"fill","h":1,"fill":"hairline"},{"type":"ref","ref":"today-glance"},{"type":"ref","ref":"today-links"}]},"quick-capture-form":{"type":"frame","name":"quick-capture-form","dir":"V","w":"fill","gap":"xs","children":[{"type":"text","text":"빠른 기록","style":"body-sm","weight":600,"color":"foreground"},{"type":"frame","name":"quick-row","dir":"{{rowDir}}","w":"fill","gap":"md","children":[{"type":"frame","name":"input","dir":"H","w":"fill","h":44,"pad":[0,12],"cross":"center","fill":"card","stroke":"control-border","radius":"md","clip":true,"children":[{"type":"text","text":"작지만 확실한 진전을 만들기","style":"body-md","color":"muted"}]},{"type":"instance","component":"Button/Kind=Secondary, State=Disabled","texts":{"Label":"저장"},"w":"{{btnW}}"}]},{"type":"text","text":"\"내일 오후 3시 치과\"처럼 적으면 날짜·시간을 찾아 미리 보여 줘요. 확인하고 저장하세요.","style":"caption","color":"muted","w":"fill"}]},"today-glance":{"type":"frame","name":"today-glance","dir":"H","w":"fill","gap":"md","children":[{"type":"frame","dir":"V","w":"fill","gap":"xxs","children":[{"type":"text","text":"오늘 일정","style":"body-sm","color":"body"},{"type":"text","text":"2","style":"time","size":28,"lineHeight":1.2,"color":"foreground"}]},{"type":"frame","dir":"V","w":"fill","gap":"xxs","children":[{"type":"text","text":"남은 할 일","style":"body-sm","color":"body"},{"type":"text","text":"2","style":"time","size":28,"lineHeight":1.2,"color":"foreground"}]},{"type":"frame","dir":"V","w":"fill","gap":"xxs","children":[{"type":"text","text":"오늘 루틴","style":"body-sm","color":"body"},{"type":"frame","dir":"H","cross":"baseline","children":[{"type":"text","text":"1","style":"time","size":28,"lineHeight":1.2,"color":"foreground"},{"type":"text","text":"/3","style":"body-sm","color":"muted"}]}]}]},"today-links":{"type":"frame","name":"today-links","dir":"H","gap":"xxs","wrap":true,"w":"fill","children":[{"type":"ref","ref":"text-btn","args":{"label":"일정 추가","color":"accent"}},{"type":"ref","ref":"text-btn","args":{"label":"루틴 확인","color":"accent"}},{"type":"ref","ref":"text-btn","args":{"label":"하루 회고","color":"accent"}}]},"dashboard-toolbar":{"type":"frame","name":"widget-toolbar","dir":"H","w":"fill","gap":"xs","cross":"center","children":[{"type":"frame","dir":"V","w":"fill","gap":"xxs","children":[{"type":"text","text":"나의 대시보드","style":"title-md","color":"foreground"},{"type":"text","text":"오늘의 할 일을 한눈에 보고 바로 실행하세요.","style":"body-sm","color":"body","w":"fill"}]},{"type":"ref","ref":"segmented","args":{"a":"보기","b":"화면 편집"}}]},"persona-hint":{"type":"frame","name":"persona-hint","dir":"H","w":"fill","wrap":true,"align":"between","cross":"center","gap":"sm","pad":[16,24],"fill":"surface","stroke":"hairline","radius":"md","children":[{"type":"text","text":"사용자 유형을 고르면 사이드바와 홈에 필요한 것만 남겨 보여 줘요.","style":"body-sm","color":"foreground"},{"type":"frame","name":"persona-hint-actions","dir":"H","gap":"md","cross":"center","children":[{"type":"text","text":"유형 고르기","style":"body-sm","color":"accent"},{"type":"ref","ref":"text-btn","args":{"label":"닫기","color":"accent"}}]}]},"events-widget":{"type":"frame","name":"widget · 오늘의 흐름 (lg)","dir":"V","w":"fill","h":"{{h}}","clip":true,"pad":"lg","gap":"xs","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"ref","ref":"card-head","args":{"title":"오늘의 흐름","desc":"계획과 실제 기록을 확인하세요","link":"플래너 열기 →"}},{"type":"ref","ref":"event-row","args":{"time":"11:00","title":"디자인 싱크 미팅","meta":"업무 · 12:00까지"}},{"type":"ref","ref":"event-row","args":{"time":"19:00","title":"저녁 운동","meta":"건강 · 20:00까지"}}]},"career-widget":{"type":"frame","name":"widget · 커리어 요약 (md)","dir":"V","w":"fill","h":"{{h}}","clip":true,"pad":"lg","gap":"xs","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"ref","ref":"card-head","args":{"title":"커리어 요약","desc":"14일 안 지원 마감·면접과 최근 활동","link":"커리어 대시보드 →"}},{"type":"text","name":"empty-state","text":"로그인하면 지원 마감과 최근 활동을 볼 수 있어요. 로그아웃 상태에서는 커리어 기록을 저장하지 않아요.","style":"body-sm","color":"body","w":"fill"}]},"dday-widget":{"type":"frame","name":"widget · 다가오는 날 (md)","dir":"V","w":"fill","h":"{{h}}","clip":true,"pad":"lg","gap":"xs","fill":"surface","stroke":"hairline","radius":"lg","children":[{"type":"ref","ref":"sample-label"},{"type":"text","text":"다가오는 날","style":"caption","color":"muted"},{"type":"text","text":"엄마 생신까지","style":"title-md","color":"foreground"},{"type":"text","text":"D-7","style":"time","size":36,"lineHeight":1.2,"color":"foreground"},{"type":"text","text":"8월 22일 · 저녁 식사","style":"body-sm","color":"body"},{"type":"text","text":"일정 보기 →","style":"body-sm","size":13,"weight":600,"color":"accent"}]},"donut-widget":{"type":"frame","name":"widget · 카테고리 비중 (md)","dir":"V","w":"fill","h":"{{h}}","clip":true,"pad":"lg","gap":"xs","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"ref","ref":"sample-label"},{"type":"ref","ref":"card-head","args":{"title":"카테고리 비중","desc":"이번 주 기록 시간","link":"통계 →"}},{"type":"frame","name":"donut-wrap","dir":"H","w":"fill","gap":20,"cross":"center","children":[{"type":"frame","name":"donut","w":118,"h":118,"children":[{"type":"ellipse","name":"업무 42%","w":118,"h":118,"fill":"data","arc":{"start":-90,"end":61.2,"inner":0},"abs":{"x":0,"y":0}},{"type":"ellipse","name":"공부 22%","w":118,"h":118,"fill":"foreground","arc":{"start":61.2,"end":140.4,"inner":0},"abs":{"x":0,"y":0}},{"type":"ellipse","name":"건강 18%","w":118,"h":118,"fill":"control-border","arc":{"start":140.4,"end":205.2,"inner":0},"abs":{"x":0,"y":0}},{"type":"ellipse","name":"휴식 18%","w":118,"h":118,"fill":"hairline","arc":{"start":205.2,"end":270,"inner":0},"abs":{"x":0,"y":0}},{"type":"frame","name":"donut 가운데","dir":"H","w":74,"h":74,"align":"center","cross":"center","fill":"card","radius":"full","abs":{"x":22,"y":22},"children":[{"type":"text","text":"10h","style":"time","size":15,"weight":600,"color":"foreground"}]}]},{"type":"frame","name":"donut-legend","dir":"V","w":"fill","gap":"xs","children":[{"type":"ref","ref":"legend-row","args":{"label":"업무","color":"data","pct":"42%"}},{"type":"ref","ref":"legend-row","args":{"label":"공부","color":"foreground","pct":"22%"}},{"type":"ref","ref":"legend-row","args":{"label":"건강","color":"control-border","pct":"18%"}},{"type":"ref","ref":"legend-row","args":{"label":"휴식","color":"hairline","pct":"18%"}}]}]}]},"legend-row":{"type":"frame","name":"legend · {{label}}","dir":"H","w":"fill","gap":"xs","cross":"center","children":[{"type":"rect","w":10,"h":10,"fill":"{{color}}","radius":"sm"},{"type":"text","text":"{{label}}","style":"body-sm","size":13,"color":"foreground","w":"fill"},{"type":"text","text":"{{pct}}","style":"time","size":13,"weight":600,"color":"foreground"}]},"routine-widget":{"type":"frame","name":"widget · 오늘의 루틴 (md)","dir":"V","w":"fill","h":"{{h}}","clip":true,"pad":"lg","gap":"xs","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"ref","ref":"card-head","args":{"title":"오늘의 루틴","desc":"작은 반복이 하루를 만들어요","link":"전체 보기 →"}},{"type":"ref","ref":"check-row","args":{"title":"물 2L 마시기","meta":"08:00 · 12일 연속","done":true,"todo":false,"titleColor":"muted"}},{"type":"ref","ref":"check-row","args":{"title":"영어 단어 20개","meta":"21:00 · 30일 연속","done":false,"todo":true,"titleColor":"foreground"}},{"type":"ref","ref":"check-row","args":{"title":"하루 회고 5분","meta":"22:30 · 3일 연속","done":false,"todo":true,"titleColor":"foreground"}}]},"plan-actual-widget":{"type":"frame","name":"widget · 계획 대비 실제 (md)","dir":"V","w":"fill","pad":"lg","gap":"sm","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"ref","ref":"sample-label"},{"type":"ref","ref":"card-head","args":{"title":"계획 대비 실제","desc":"이번 주 카테고리별","link":"비교 분석 →"}},{"type":"frame","name":"chart","dir":"H","w":"fill","gap":"md","cross":"end","children":[{"type":"ref","ref":"bar-pair","args":{"label":"업무","plan":67,"actual":58}},{"type":"ref","ref":"bar-pair","args":{"label":"건강","plan":38,"actual":46}},{"type":"ref","ref":"bar-pair","args":{"label":"공부","plan":29,"actual":17}},{"type":"ref","ref":"bar-pair","args":{"label":"휴식","plan":19,"actual":21}}]},{"type":"ref","ref":"legend"}]},"planner-controls":{"type":"frame","name":"planner-view-controls","dir":"H","w":"fill","align":"between","cross":"center","gap":"md","children":[{"type":"ref","ref":"planner-period"},{"type":"ref","ref":"planner-view-switch"}]},"planner-controls-mobile":{"type":"frame","name":"planner-view-controls","dir":"V","w":"fill","gap":"sm","children":[{"type":"ref","ref":"planner-period"},{"type":"ref","ref":"planner-view-switch"}]},"planner-period":{"type":"frame","name":"planner-period","dir":"H","gap":"xs","cross":"center","children":[{"type":"ref","ref":"icon-btn","args":{"icon":"chevronLeft","label":"이전 날"}},{"type":"text","text":"12월 2일 (수)","style":"title-md","color":"foreground"},{"type":"ref","ref":"icon-btn","args":{"icon":"chevronRight","label":"다음 날"}},{"type":"ref","ref":"text-btn","args":{"label":"오늘","color":"accent"}}]},"planner-view-switch":{"type":"frame","name":"planner-view-switch","dir":"H","gap":"xs","cross":"center","children":[{"type":"frame","name":"planner-mode-switch","dir":"H","gap":"xxs","pad":"xxs","fill":"surface","radius":"md","children":[{"type":"frame","name":"일간 · 현재","dir":"H","pad":[8,12],"fill":"card","stroke":"hairline","radius":"sm","children":[{"type":"text","text":"일간","style":"button","color":"foreground"}]},{"type":"frame","dir":"H","pad":[8,12],"radius":"sm","children":[{"type":"text","text":"주간","style":"button","color":"body"}]},{"type":"frame","dir":"H","pad":[8,12],"radius":"sm","children":[{"type":"text","text":"월간","style":"button","color":"body"}]},{"type":"frame","dir":"H","pad":[8,12],"radius":"sm","children":[{"type":"text","text":"연간","style":"button","color":"body"}]}]},{"type":"instance","component":"Button/Kind=Secondary, State=Disabled","texts":{"Label":"기본 보기"}}]},"timebar-card":{"type":"frame","name":"card planner-timebar","dir":"V","w":"{{w}}","pad":"lg","gap":"lg","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"frame","name":"head","dir":"H","w":"fill","align":"between","cross":"start","gap":"sm","wrap":true,"children":[{"type":"frame","dir":"V","gap":"xxs","children":[{"type":"text","text":"오늘의 타임바","style":"title-md","color":"foreground"},{"type":"text","text":"점선은 계획, 실선은 실제 기록이에요","style":"body-sm","color":"muted"}]},{"type":"ref","ref":"segmented","args":{"a":"모두","b":"계획","c":"실제 기록"}}]},{"type":"frame","name":"record-bar","dir":"V","w":"fill","pad":"{{recordPad}}","gap":"sm","fill":"surface","radius":"md","children":[{"type":"text","text":"기록할 활동","style":"body-sm","weight":600,"color":"foreground"},{"type":"frame","name":"record-bar-row","dir":"{{recordDir}}","w":"fill","gap":"md","children":[{"type":"frame","name":"input","dir":"H","w":"fill","h":44,"pad":[0,12],"cross":"center","fill":"card","stroke":"control-border","radius":"md"},{"type":"frame","name":"record · 지금부터 기록","dir":"H","w":"{{recordW}}","h":44,"pad":[0,24],"align":"center","cross":"center","fill":"card","stroke":"control-border","radius":"md","children":[{"type":"text","text":"지금부터 기록","style":"button","color":"accent"}]}]}]},{"type":"frame","name":"timeline-tools","dir":"H","w":"fill","align":"between","cross":"center","gap":"sm","wrap":true,"children":[{"type":"ref","ref":"segmented","args":{"a":"08~23시","b":"24시간"}},{"type":"ref","ref":"legend"}]},{"type":"frame","name":"timeline two-lanes","dir":"H","w":"fill","h":465,"children":[{"type":"frame","name":"hours","dir":"V","w":40,"h":465,"align":"between","children":[{"type":"each","ref":"hour","items":[{"t":"08:00"},{"t":"09:00"},{"t":"10:00"},{"t":"11:00"},{"t":"12:00"},{"t":"13:00"},{"t":"14:00"},{"t":"15:00"},{"t":"16:00"},{"t":"17:00"},{"t":"18:00"},{"t":"19:00"},{"t":"20:00"},{"t":"21:00"},{"t":"22:00"}]}]},{"type":"frame","name":"grid","w":"{{gridW}}","h":465,"strokeLeftOnly":"hairline","clip":true,"children":[{"type":"hlines","count":15,"step":31,"w":"{{gridW}}","color":"hairline"},{"type":"rect","name":"두 줄 구분선","w":1,"h":465,"stroke":"hairline","dash":true,"abs":{"x":"{{midX}}","y":0}},{"type":"instance","component":"TimeBlock/Type=Plan","texts":{"Title":"디자인 싱크 미팅"},"w":"{{laneW}}","h":31,"abs":{"x":"{{planX}}","y":93}},{"type":"instance","component":"TimeBlock/Type=Plan","texts":{"Title":"저녁 운동"},"w":"{{laneW}}","h":31,"abs":{"x":"{{planX}}","y":341}},{"type":"instance","component":"TimeBlock/Type=Actual","texts":{"Title":"디자인 싱크 미팅","Time":"48:00"},"w":"{{laneW}}","h":25,"abs":{"x":"{{actualX}}","y":96}}]}]},{"type":"frame","name":"actual-list","dir":"V","w":"fill","gap":"xs","children":[{"type":"frame","dir":"H","gap":"xs","cross":"center","children":[{"type":"text","text":"실제 기록","style":"body-md","weight":600,"color":"foreground"},{"type":"text","text":"1","style":"time","color":"muted"}]},{"type":"frame","name":"row","dir":"H","w":"fill","h":48,"align":"between","cross":"center","strokeBottom":"hairline","children":[{"type":"text","text":"디자인 싱크 미팅","style":"body-md","color":"accent"},{"type":"text","text":"48:00","style":"time","color":"foreground"}]}]}]},"planner-side":{"type":"frame","name":"card planner-side","dir":"V","w":"{{w}}","pad":"lg","gap":"sm","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"frame","name":"head","dir":"H","w":"fill","align":"between","cross":"start","children":[{"type":"frame","dir":"V","gap":"xxs","children":[{"type":"text","text":"오늘의 할 일","style":"title-md","color":"foreground"},{"type":"text","text":"완료하면 리듬이 기록돼요","style":"body-sm","color":"muted"}]},{"type":"ref","ref":"icon-btn","args":{"icon":"plus","label":"할 일 추가"}}]},{"type":"ref","ref":"check-row","args":{"title":"서비스 API 명세 검토","meta":"업무","done":false,"todo":true,"titleColor":"foreground"}},{"type":"ref","ref":"check-row","args":{"title":"Spring Security 인증 흐름 설계","meta":"공부","done":false,"todo":true,"titleColor":"foreground"}},{"type":"ref","ref":"check-row","args":{"title":"헬스장 예약하기","meta":"건강","done":true,"todo":false,"titleColor":"muted"}},{"type":"frame","name":"day-review 위 여백","w":"fill","h":12},{"type":"frame","name":"day-review","dir":"V","w":"fill","gap":"sm","pad":[16,0,0,0],"strokeTop":"hairline","children":[{"type":"text","text":"하루 회고","style":"body-md","weight":600,"color":"foreground"},{"type":"text","text":"잘한 점, 아쉬운 점, 내일을 위해...","style":"body-sm","color":"body","w":"fill"},{"type":"instance","component":"Button/Kind=Secondary, State=Default","texts":{"Label":"회고 작성"}}]}]},"theme-settings":{"type":"frame","name":"card setting-content theme-settings","dir":"V","w":"fill","pad":"lg","gap":"lg","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"frame","name":"setting-head","dir":"H","w":"fill","align":"between","cross":"start","gap":"md","children":[{"type":"frame","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"화면 테마","style":"title-lg","color":"foreground"},{"type":"text","text":"배경과 포인트 색을 조합해 나에게 편한 화면을 만들어 보세요.","style":"body-sm","color":"body","w":"fill"}]},{"type":"frame","name":"tag applied","dir":"H","pad":[4,10],"fill":"accent-soft","radius":"full","children":[{"type":"text","text":"지금 적용 중 · 라이트 · 포레스트","style":"caption","color":"foreground"}]}]},{"type":"frame","name":"theme-layout","dir":"H","w":"fill","gap":"lg","cross":"start","children":[{"type":"frame","name":"theme-controls","dir":"V","w":"{{controlsW}}","gap":"lg","children":[{"type":"frame","name":"표면 모드","dir":"V","w":"fill","gap":"xs","children":[{"type":"text","text":"표면 모드","style":"body-sm","weight":600,"color":"foreground"},{"type":"ref","ref":"option-card","args":{"label":"라이트","desc":"따뜻한 종이색 바탕의 기본 화면","mode":"light","selected":true,"fill":"accent-soft","stroke":"accent","strokeW":2}},{"type":"ref","ref":"option-card","args":{"label":"다크","desc":"어두운 곳에서 눈부심을 줄여요","mode":"dark","selected":false,"fill":"card","stroke":"hairline","strokeW":1}},{"type":"ref","ref":"option-card","args":{"label":"세피아","desc":"종이와 잉크처럼 따뜻한 화면","mode":"sepia","selected":false,"fill":"card","stroke":"hairline","strokeW":1}},{"type":"ref","ref":"option-card","args":{"label":"고대비","desc":"글자와 경계를 가장 또렷하게","mode":"contrast","selected":false,"fill":"card","stroke":"hairline","strokeW":1}},{"type":"frame","name":"follow-system","dir":"H","w":"fill","gap":"xs","cross":"start","pad":[8,0],"children":[{"type":"instance","component":"Checkbox/State=Off"},{"type":"frame","dir":"V","gap":"xxs","w":"fill","children":[{"type":"text","text":"기기의 다크 모드 설정 따르기","style":"body-sm","color":"foreground","w":"fill"},{"type":"text","text":"켜면 기기가 다크 모드일 때 다크 표면을 써요.","style":"caption","color":"muted","w":"fill"}]}]}]},{"type":"frame","name":"색상 분위기","dir":"V","w":"fill","gap":"xs","children":[{"type":"text","text":"색상 분위기","style":"body-sm","weight":600,"color":"foreground"},{"type":"ref","ref":"accent-card","args":{"key":"forest","label":"포레스트","desc":"차분함 · 성장 · 균형","selected":true,"fill":"accent-soft","stroke":"accent","strokeW":2}},{"type":"ref","ref":"accent-card","args":{"key":"ink","label":"잉크","desc":"집중 · 신뢰 · 절제","selected":false,"fill":"card","stroke":"hairline","strokeW":1}},{"type":"ref","ref":"accent-card","args":{"key":"plum","label":"플럼","desc":"사색 · 창의 · 개성","selected":false,"fill":"card","stroke":"hairline","strokeW":1}},{"type":"ref","ref":"accent-card","args":{"key":"clay","label":"클레이","desc":"따뜻함 · 안정 · 온기","selected":false,"fill":"card","stroke":"hairline","strokeW":1}},{"type":"ref","ref":"accent-card","args":{"key":"moss","label":"모스","desc":"자연 · 고요 · 지속성","selected":false,"fill":"card","stroke":"hairline","strokeW":1}},{"type":"text","text":"고급 설정 · 직접 고른 색","style":"body-sm","color":"accent"}]}]},{"type":"frame","name":"live-col","dir":"V","w":"fill","gap":"sm","children":[{"type":"text","text":"지금 적용 중인 테마예요.","style":"body-sm","color":"body"},{"type":"ref","ref":"live-preview"}]}]},{"type":"frame","name":"theme-actions","dir":"H","w":"fill","align":"between","cross":"center","pad":[16,0,0,0],"strokeTop":"hairline","children":[{"type":"ref","ref":"text-btn","args":{"label":"기본값으로 복원","color":"accent"}},{"type":"frame","name":"theme-action-buttons","dir":"H","gap":"xs","children":[{"type":"instance","component":"Button/Kind=Secondary, State=Disabled","texts":{"Label":"취소"}},{"type":"instance","component":"Button/Kind=Primary, State=Disabled","texts":{"Label":"적용하기"}}]}]},{"type":"text","text":"로그아웃 상태라 이 브라우저에만 저장돼요. 로그인하면 계정에 저장할 수 있어요.","style":"caption","color":"muted","w":"fill"}]},"live-preview":{"type":"frame","name":"live-preview","dir":"H","w":"fill","h":360,"fill":"canvas","stroke":"hairline","radius":"xl","clip":true,"children":[{"type":"frame","name":"pv-side","dir":"V","w":132,"h":"fill","pad":"sm","gap":"xxs","fill":"surface","children":[{"type":"brand","size":20,"color":"accent"},{"type":"frame","dir":"H","w":"fill","pad":[6,8],"fill":"accent-soft","radius":"sm","children":[{"type":"text","text":"오늘","style":"caption","weight":600,"color":"foreground"}]},{"type":"frame","dir":"H","w":"fill","pad":[6,8],"radius":"sm","children":[{"type":"text","text":"일간 플래너","style":"caption","color":"body"}]},{"type":"frame","dir":"H","w":"fill","pad":[6,8],"radius":"sm","children":[{"type":"text","text":"할 일","style":"caption","color":"body"}]}]},{"type":"frame","name":"pv-main","dir":"V","w":"fill","h":"fill","pad":"md","gap":"sm","children":[{"type":"frame","name":"pv-head","dir":"H","w":"fill","align":"between","cross":"end","children":[{"type":"frame","dir":"V","children":[{"type":"text","text":"메인","style":"caption","color":"muted"},{"type":"text","text":"오늘","style":"title-md","color":"foreground"}]},{"type":"frame","dir":"H","pad":[6,12],"fill":"accent","radius":"md","children":[{"type":"text","text":"새 글 작성","style":"caption","weight":600,"color":"on-accent"}]}]},{"type":"frame","name":"pv-card","dir":"V","w":"fill","pad":"sm","gap":"xs","fill":"card","stroke":"hairline","radius":"lg","children":[{"type":"frame","dir":"H","w":"fill","align":"between","cross":"center","children":[{"type":"text","text":"오늘의 흐름","style":"body-sm","weight":600,"color":"foreground"},{"type":"frame","dir":"H","pad":[2,8],"fill":"surface","radius":"full","children":[{"type":"text","text":"진행 중","style":"caption","color":"body"}]}]},{"type":"text","text":"계획과 실제 기록을 같은 시간축에서 비교해요.","style":"caption","color":"body","w":"fill"},{"type":"frame","dir":"H","w":"fill","pad":[4,8],"align":"between","fill":"card","stroke":"control-border","dash":true,"radius":"sm","children":[{"type":"text","text":"계획 · 디자인 리뷰","style":"caption","color":"body"},{"type":"text","text":"10:00","style":"time","size":12,"color":"muted"}]},{"type":"frame","dir":"H","w":"fill","pad":[4,8],"align":"between","fill":"card","stroke":"hairline","strokeLeft":3,"strokeLeftColor":"data","radius":"sm","children":[{"type":"text","text":"실제 기록 · 디자인 리뷰","style":"caption","color":"foreground"},{"type":"text","text":"48분","style":"time","size":12,"color":"muted"}]},{"type":"frame","name":"pv-progress","w":"fill","h":6,"fill":"surface","radius":"full","clip":true,"children":[{"type":"rect","w":120,"h":6,"fill":"data","radius":"full","abs":{"x":0,"y":0}}]},{"type":"frame","dir":"H","w":"fill","gap":"xs","children":[{"type":"frame","dir":"H","w":"fill","pad":[6,8],"fill":"card","stroke":"control-border","radius":"md","children":[{"type":"text","text":"메모를 적어 주세요","style":"caption","color":"muted"}]},{"type":"frame","dir":"H","pad":[6,10],"fill":"card","stroke":"control-border","radius":"md","children":[{"type":"text","text":"취소","style":"caption","weight":600,"color":"foreground"}]}]},{"type":"frame","dir":"H","w":"fill","gap":"xs","cross":"center","wrap":true,"children":[{"type":"frame","dir":"H","pad":2,"fill":"surface","radius":"md","children":[{"type":"frame","dir":"H","pad":[2,8],"fill":"card","radius":"sm","children":[{"type":"text","text":"오늘","style":"caption","color":"foreground"}]},{"type":"frame","dir":"H","pad":[2,8],"children":[{"type":"text","text":"이번 주","style":"caption","color":"body"}]}]},{"type":"text","text":"자세히 보기","style":"caption","color":"accent"},{"type":"text","text":"저장 실패 · 다시 시도","style":"caption","color":"status-danger"}]}]}]}]}}};
/* @generated-data:end */

const SURFACE_ORDER = ['light', 'dark', 'sepia', 'contrast'];
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;

const S = {
  accent: 'forest',
  collection: null,
  modeIds: {},        // surface → modeId (요금제 제한으로 만들지 못한 모드는 없다)
  colorVars: {},      // 'canvas' → Variable
  numVars: {},        // 'space/md' → Variable
  textStyles: {},     // 'body-md' → TextStyle
  effectStyles: {},   // 'popover' → EffectStyle
  fonts: { sans: {}, mono: {} },
  fontFamilies: { sans: '', mono: '' },
  components: {},     // 'Button/Kind=Primary, State=Default' → ComponentNode
  notes: [],
};

// ---------- 색 ----------
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16) / 255, g: parseInt(h.slice(2, 4), 16) / 255, b: parseInt(h.slice(4, 6), 16) / 255 };
}
function themeColors(surface, accent) {
  const byAccent = TOKENS.themes[accent || S.accent];
  return (byAccent[surface] || byAccent.light).color;
}
// 색 지정: 'canvas' 같은 토큰 이름(변수 연결), '#rrggbb'(고정 색), '@ink.accent'(다른 색상 분위기의 고정 색)
function paintFor(token, ctx, opacity) {
  if (token === undefined || token === null || token === '' || token === 'none') return null;
  let hex = null;
  let variable = null;
  if (token.charAt(0) === '#') hex = token;
  else if (token.charAt(0) === '@') {
    const parts = token.slice(1).split('.');
    hex = themeColors(ctx.surface, parts[0])[parts[1]];
  } else {
    hex = themeColors(ctx.surface)[token];
    if (!hex) throw new Error('알 수 없는 색 토큰: ' + token);
    // 이 표면 모드가 컬렉션에 있으면 변수에 연결한다. 없으면(요금제 모드 제한) 고정 색으로 그린다.
    if (S.modeIds[ctx.surface] && S.colorVars[token]) variable = S.colorVars[token];
  }
  if (!hex) throw new Error('색 값을 찾지 못했습니다: ' + token);
  let paint = { type: 'SOLID', color: hexToRgb(hex) };
  if (typeof opacity === 'number') paint.opacity = opacity;
  if (variable) paint = figma.variables.setBoundVariableForPaint(paint, 'color', variable);
  return paint;
}

// ---------- 치수 ----------
function spaceValue(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && TOKENS.spacing[v]) return TOKENS.spacing[v].value;
  const n = Number(v);
  if (!isNaN(n)) return n;
  throw new Error('알 수 없는 간격 값: ' + v);
}
function radiusValue(v) {
  if (typeof v === 'number') return v;
  if (TOKENS.radius[v]) return TOKENS.radius[v].value;
  const n = Number(v);
  if (!isNaN(n)) return n;
  throw new Error('알 수 없는 모서리 값: ' + v);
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
};
async function resolveFonts() {
  const list = await figma.listAvailableFontsAsync();
  const families = {};
  for (const f of list) {
    if (!families[f.fontName.family]) families[f.fontName.family] = [];
    families[f.fontName.family].push(f.fontName.style);
  }
  function pick(candidates) {
    for (const c of candidates) if (families[c]) return c;
    return null;
  }
  const sansFamily = pick(['Pretendard', 'Pretendard Variable', 'Noto Sans KR', 'Inter']);
  const monoFamily = pick(['JetBrains Mono', 'Roboto Mono']) || sansFamily;
  if (!sansFamily) throw new Error('쓸 수 있는 글꼴을 찾지 못했습니다');
  if (sansFamily !== 'Pretendard' && sansFamily !== 'Pretendard Variable') {
    S.notes.push('Pretendard가 설치되어 있지 않아 ' + sansFamily + '로 그렸습니다. Pretendard를 설치한 뒤 다시 실행하면 앱과 같은 글꼴로 바뀝니다.');
  }
  S.fontFamilies.sans = sansFamily;
  S.fontFamilies.mono = monoFamily;
  for (const kind of ['sans', 'mono']) {
    const family = S.fontFamilies[kind];
    const styles = families[family];
    for (const weight of [400, 500, 600]) {
      let style = null;
      for (const s of WEIGHT_STYLES[weight]) if (styles.indexOf(s) >= 0) { style = s; break; }
      if (!style) style = styles.indexOf('Regular') >= 0 ? 'Regular' : styles[0];
      const fontName = { family: family, style: style };
      await figma.loadFontAsync(fontName);
      S.fonts[kind][weight] = fontName;
    }
  }
}
function fontFor(kind, weight) {
  const w = weight >= 600 ? 600 : weight >= 500 ? 500 : 400;
  return S.fonts[kind][w];
}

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

async function buildVariables() {
  const accentLabel = TOKENS.accents[S.accent].label;
  const colorName = 'Timebar · 색상 (' + accentLabel + ')';
  let collection = await findCollection(colorName);
  if (!collection) collection = figma.variables.createVariableCollection(colorName);
  S.collection = collection;

  // 표면 모드: 첫 모드는 라이트. 나머지는 요금제가 허용하는 만큼만 만든다.
  const first = collection.modes[0];
  collection.renameMode(first.modeId, TOKENS.surfaces.light.label);
  S.modeIds.light = first.modeId;
  for (const surface of SURFACE_ORDER.slice(1)) {
    const label = TOKENS.surfaces[surface].label;
    let found = null;
    for (const m of collection.modes) if (m.name === label) found = m;
    if (found) { S.modeIds[surface] = found.modeId; continue; }
    try {
      S.modeIds[surface] = collection.addMode(label);
    } catch (e) {
      S.notes.push('이 파일의 요금제에서는 변수 모드를 더 만들 수 없어 ' + label + ' 표면은 변수 대신 고정 색으로 그렸습니다.');
    }
  }

  const existing = await variablesOf(collection);
  const names = Object.keys(themeColors('light'));
  for (const name of names) {
    const v = ensureVariable(existing, 'color/' + name, collection, 'COLOR');
    v.scopes = ['ALL_FILLS', 'STROKE_COLOR', 'EFFECT_COLOR'];
    v.setVariableCodeSyntax('WEB', 'var(--color-' + name + ')');
    for (const surface of SURFACE_ORDER) {
      if (!S.modeIds[surface]) continue;
      const rgb = hexToRgb(themeColors(surface)[name]);
      v.setValueForMode(S.modeIds[surface], { r: rgb.r, g: rgb.g, b: rgb.b, a: 1 });
    }
    S.colorVars[name] = v;
  }

  // 간격·모서리·치수는 표면과 무관해 모드 하나짜리 컬렉션에 둔다
  const dimName = 'Timebar · 치수';
  let dims = await findCollection(dimName);
  if (!dims) dims = figma.variables.createVariableCollection(dimName);
  const dimMode = dims.modes[0].modeId;
  dims.renameMode(dimMode, '기본');
  const dimExisting = await variablesOf(dims);
  const groups = [['space', TOKENS.spacing, ['GAP']], ['radius', TOKENS.radius, ['CORNER_RADIUS']], ['size', TOKENS.size, ['WIDTH_HEIGHT']]];
  for (const g of groups) {
    for (const key of Object.keys(g[1])) {
      const token = g[1][key];
      const v = ensureVariable(dimExisting, g[0] + '/' + key, dims, 'FLOAT');
      v.scopes = g[2];
      v.setVariableCodeSyntax('WEB', 'var(' + token.cssVar + ')');
      v.setValueForMode(dimMode, token.value);
      S.numVars[g[0] + '/' + key] = v;
    }
  }
}

async function buildStyles() {
  const textStyles = await figma.getLocalTextStylesAsync();
  const byName = {};
  for (const s of textStyles) byName[s.name] = s;
  for (const role of Object.keys(TOKENS.typography)) {
    const t = TOKENS.typography[role];
    const name = 'Timebar/' + role;
    const style = byName[name] || figma.createTextStyle();
    style.name = name;
    style.fontName = fontFor(t.family.indexOf('Mono') >= 0 ? 'mono' : 'sans', t.weight);
    style.fontSize = t.size;
    style.lineHeight = { unit: 'PERCENT', value: Math.round(t.lineHeight * 1000) / 10 };
    style.letterSpacing = { unit: 'PIXELS', value: t.letterSpacing };
    style.description = t.family + ' ' + t.weight + ' · ' + t.size + 'px / ' + t.lineHeight + ' (DESIGN.md typography.' + role + ')';
    S.textStyles[role] = style;
  }
  const effectStyles = await figma.getLocalEffectStylesAsync();
  const effectByName = {};
  for (const s of effectStyles) effectByName[s.name] = s;
  for (const key of Object.keys(TOKENS.shadow)) {
    const sh = TOKENS.shadow[key];
    const name = 'Timebar/shadow-' + key;
    const style = effectByName[name] || figma.createEffectStyle();
    style.name = name;
    const rgb = hexToRgb(sh.color);
    style.effects = [{ type: 'DROP_SHADOW', color: { r: rgb.r, g: rgb.g, b: rgb.b, a: sh.alpha }, offset: { x: sh.x, y: sh.y }, radius: sh.blur, spread: 0, visible: true, blendMode: 'NORMAL' }];
    style.description = sh.cssVar + ' · 다크 표면에서는 그림자 없음';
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

// 사이드바(LNB) 명세를 라우터 메뉴(TOKENS.nav)에서 만든다. App.vue처럼 /chat·/planner 항목은 묶음 목록에서 뺀다.
// 사용자 유형을 고르지 않은 상태(기본)라 '내 메뉴'·'모든 메뉴' 없이 묶음을 모두 보인다.
function navItemSpec(label, icon, active, status) {
  const children = [];
  if (active) children.push({ type: 'rect', name: '현재 위치 표식', w: 2, h: 20, fill: 'accent', radius: 'xs', abs: { x: 0, y: 8 } });
  if (icon) children.push({ type: 'icon', icon: icon, size: 18, color: active ? 'foreground' : 'muted' });
  children.push({ type: 'text', text: label, style: 'body-sm', weight: active ? 600 : 400, color: active ? 'foreground' : 'body', w: status ? 'fill' : undefined });
  // 메뉴 상태 표시(App.vue nav-status): 시연 화면은 '준비 중', 외부 연결이 없는 화면은 '연결 전'
  if (status) children.push({ type: 'frame', name: 'nav-status', dir: 'H', pad: [0, 4], stroke: 'hairline', radius: 'xs', children: [
    { type: 'text', text: status, style: 'caption', color: 'muted' } ] });
  return { type: 'frame', name: 'nav · ' + label + (active ? ' · 현재' : ''), dir: 'H', w: 'fill', h: 36, pad: [4, 8], gap: 'xs', cross: 'center', radius: 'sm', fill: active ? 'accent-soft' : null, children: children };
}
function sidebarSpec(p) {
  const open = p.open || ['메인'];
  const navChildren = [];
  for (const g of TOKENS.nav) {
    const isOpen = open.indexOf(g.label) >= 0;
    navChildren.push({ type: 'frame', name: 'nav-section · ' + g.label, dir: 'H', w: 'fill', align: 'between', cross: 'center', pad: [navChildren.length ? 24 : 0, 8, 8, 8], children: [
      { type: 'text', text: g.label, style: 'caption', weight: 600, color: 'muted' },
      { type: 'icon', icon: isOpen ? 'chevronDown' : 'chevronRight', size: 14, color: 'muted' },
    ] });
    if (!isOpen) continue;
    for (const it of g.items) {
      if (it.path === '/chat' || it.path === '/planner') continue;
      navChildren.push(navItemSpec(it.name, TOKENS.navIcons[it.path], it.path === p.active, (TOKENS.menuStatus || {})[it.path]));
    }
  }
  return {
    type: 'frame', name: 'sidebar (LNB)', dir: 'V', w: 248, h: p.h || 'fill', pad: [24, 12, 12, 12], fill: 'surface', strokeRightOnly: 'hairline', abs: p.abs,
    children: [
      { type: 'frame', name: 'brand', dir: 'H', gap: 'xs', cross: 'center', pad: [0, 8, 24, 8], children: [
        { type: 'brand', size: 28, color: 'accent' },
        { type: 'text', text: 'Timebar Diary', style: 'body-md', size: 17, weight: 600, color: 'foreground' },
      ] },
      { type: 'frame', name: 'nav', dir: 'V', w: 'fill', h: 'fill', gap: 2, clip: true, children: navChildren },
      { type: 'frame', name: 'nav-footer', dir: 'V', w: 'fill', pad: [8, 0], children: [ navItemSpec('환경설정', 'sliders', p.active === '/settings') ] },
      { type: 'frame', name: 'account · 로그아웃', dir: 'H', w: 'fill', pad: [12, 4, 0, 4], gap: 'xs', cross: 'center', strokeTop: 'hairline', children: [
        { type: 'frame', dir: 'H', w: 32, h: 32, align: 'center', cross: 'center', fill: 'accent-soft', radius: 'full', children: [
          { type: 'text', text: '?', style: 'caption', size: 13, weight: 600, color: 'foreground' } ] },
        { type: 'frame', dir: 'V', w: 'fill', gap: 2, children: [
          { type: 'text', text: '로그인', style: 'body-sm', weight: 600, color: 'foreground' },
          { type: 'text', text: '기록을 계정에 저장하려면 로그인하세요', style: 'caption', color: 'muted', w: 'fill', truncate: true } ] },
      ] },
    ],
  };
}
// 환경설정 왼쪽 메뉴(SettingsView.vue setting-menu)
function settingsMenuSpec(p) {
  const children = [
    { type: 'frame', name: 'setting-menu-search', dir: 'H', w: 'fill', h: 36, pad: [0, 10], gap: 'xs', cross: 'center', fill: 'card', stroke: 'control-border', radius: 'md', children: [
      { type: 'icon', icon: 'search', size: 16, color: 'muted' },
      { type: 'text', text: '설정 검색', style: 'body-sm', color: 'muted' } ] },
  ];
  for (const g of TOKENS.settingsNav) {
    children.push({ type: 'frame', name: 'group · ' + g.label, dir: 'H', w: 'fill', pad: [12, 12, 6, 12], children: [
      { type: 'text', text: g.label, style: 'caption', weight: 600, color: 'muted' } ] });
    for (const it of g.items) {
      const active = it.id === p.active;
      const iconColor = active ? 'foreground' : 'muted';
      // 선 아이콘이 없는 항목은 AppIcon.vue처럼 라우터의 글자 아이콘으로 대신 그린다
      const icon = TOKENS.settingsIcons[it.id]
        ? { type: 'icon', icon: TOKENS.settingsIcons[it.id], size: 18, color: iconColor }
        : { type: 'text', text: it.fallbackIcon || '·', style: 'body-sm', color: iconColor, w: 18, align: 'center' };
      children.push({ type: 'frame', name: 'setting · ' + it.label + (active ? ' · 현재' : ''), dir: 'H', w: 'fill', pad: [11, 12], gap: 10, cross: 'center', radius: 'sm', fill: active ? 'surface' : null, children: [
        icon,
        { type: 'text', text: it.label, style: 'body-sm', weight: active ? 600 : 400, color: active ? 'foreground' : 'muted', w: 'fill' },
        { type: 'icon', icon: 'chevronRight', size: 16, color: 'hairline' } ] });
    }
  }
  return { type: 'frame', name: 'setting-menu', dir: 'V', w: p.w || 248, pad: 8, gap: 0, fill: 'card', stroke: 'hairline', radius: 'lg', children: children };
}

// ---------- 노드 생성 ----------
function isAutoLayout(node) { return !!node && 'layoutMode' in node && node.layoutMode !== 'NONE'; }

function applySize(node, spec, parent) {
  // 템플릿 인자를 비워 두면 빈 문자열이 온다. 이때는 내용에 맞춘다(hug)
  const w = spec.w === '' ? undefined : spec.w, h = spec.h === '' ? undefined : spec.h;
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
}

function placeAbsolute(node, spec, parent) {
  if (!spec.abs) return;
  if (isAutoLayout(parent)) node.layoutPositioning = 'ABSOLUTE';
  node.x = Number(spec.abs.x) || 0;
  node.y = Number(spec.abs.y) || 0;
}

function applyStrokes(node, spec, ctx) {
  const sides = [['strokeTop', 'strokeTopWeight'], ['strokeBottom', 'strokeBottomWeight'], ['strokeLeftOnly', 'strokeLeftWeight'], ['strokeRightOnly', 'strokeRightWeight']];
  let sideToken = null;
  for (const s of sides) if (spec[s[0]]) sideToken = spec[s[0]];
  if (spec.stroke) {
    node.strokes = [paintFor(spec.stroke, ctx)];
    node.strokeWeight = Number(spec.strokeW) || 1;
    node.strokeAlign = 'INSIDE';
    if (truthy(spec.dash)) node.dashPattern = [4, 3];
  } else if (sideToken) {
    node.strokes = [paintFor(sideToken, ctx)];
    node.strokeAlign = 'INSIDE';
    for (const s of sides) node[s[1]] = spec[s[0]] ? 1 : 0;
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
  const fill = paintFor(spec.fill, ctx, spec.fillOpacity);
  node.fills = fill ? [fill] : [];
  applyStrokes(node, spec, ctx);
  if (spec.radius !== undefined) {
    node.cornerRadius = radiusValue(spec.radius);
    for (const corner of ['topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius']) bindNumber(node, corner, spec.radius, 'radius');
  }
  node.clipsContent = !!spec.clip || !!spec.strokeLeft;
  if (spec.opacity !== undefined) node.opacity = Number(spec.opacity);
}

async function makeText(spec, ctx) {
  const role = TOKENS.typography[spec.style || 'body-md'];
  if (!role) throw new Error('알 수 없는 글자 스타일: ' + spec.style);
  const text = String(spec.text === undefined ? '' : spec.text);
  const isMono = role.family.indexOf('Mono') >= 0;
  const weight = spec.weight || role.weight;
  const t = figma.createText();
  t.fontName = fontFor(isMono ? 'mono' : 'sans', weight);
  t.characters = text.length ? text : ' ';
  const custom = spec.size !== undefined || spec.weight !== undefined || spec.lineHeight !== undefined;
  const mixedMono = isMono && HANGUL.test(text);
  if (!custom && !mixedMono) {
    await t.setTextStyleIdAsync(S.textStyles[spec.style || 'body-md'].id);
  } else {
    t.fontSize = spec.size || role.size;
    t.lineHeight = { unit: 'PERCENT', value: Math.round((spec.lineHeight || role.lineHeight) * 1000) / 10 };
    t.letterSpacing = { unit: 'PIXELS', value: role.letterSpacing };
  }
  // 모노 서체 스택(--font-mono)처럼 한글은 Pretendard 계열로 그린다
  if (mixedMono) {
    const sans = fontFor('sans', weight);
    for (let i = 0; i < text.length; i++) if (HANGUL.test(text.charAt(i))) t.setRangeFontName(i, i + 1, sans);
  }
  t.name = spec.name || text.slice(0, 40);
  const fill = paintFor(spec.color || 'foreground', ctx);
  t.fills = fill ? [fill] : [];
  if (truthy(spec.strike)) t.textDecoration = 'STRIKETHROUGH';
  if (spec.align) t.textAlignHorizontal = { left: 'LEFT', center: 'CENTER', right: 'RIGHT' }[spec.align];
  if (spec.opacity !== undefined) t.opacity = Number(spec.opacity);
  return t;
}

function sizeText(t, spec, parent) {
  if (spec.w === 'fill' && isAutoLayout(parent)) {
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
  const node = figma.createNodeFromSvg(svg.split('currentColor').join('#000000'));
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
function iconSvg(name) {
  const shapes = TOKENS.icons[name];
  if (!shapes) throw new Error('알 수 없는 아이콘: ' + name);
  const body = shapes.map(function (s) {
    if (s.indexOf('c:') === 0) { const a = s.slice(2).split(','); return '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="' + a[2] + '"/>'; }
    if (s.indexOf('r:') === 0) { const a = s.slice(2).split(','); return '<rect x="' + a[0] + '" y="' + a[1] + '" width="' + a[2] + '" height="' + a[3] + '" rx="' + a[4] + '"/>'; }
    if (s.indexOf('e:') === 0) { const a = s.slice(2).split(','); return '<ellipse cx="' + a[0] + '" cy="' + a[1] + '" rx="' + a[2] + '" ry="' + a[3] + '"/>'; }
    return '<path d="' + s + '"/>';
  }).join('');
  // AppIcon.vue와 같은 속성: 24 격자, 선 1.75, 둥근 끝·이음
  return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
}

// 프레임(또는 컴포넌트)의 자식을 그리고, Actual 블록이면 왼쪽 3px 콘텐츠 띠를 더한다(DESIGN.md 4장 Plan and Actual time blocks)
async function renderChildren(node, spec, ctx) {
  for (const child of spec.children || []) await render(child, node, ctx);
  if (!spec.strokeLeft) return;
  const band = figma.createRectangle();
  band.name = '왼쪽 띠';
  node.appendChild(band);
  if (isAutoLayout(node)) band.layoutPositioning = 'ABSOLUTE';
  band.resize(Number(spec.strokeLeft), Math.max(1, node.height));
  band.x = 0;
  band.y = 0;
  band.constraints = { horizontal: 'MIN', vertical: 'STRETCH' };
  band.fills = [paintFor(spec.strokeLeftColor || 'data', ctx)];
}

async function render(spec, parent, ctx) {
  if (!spec) return null;
  if (spec.if !== undefined && !truthy(spec.if)) return null;

  if (spec.type === 'ref') return render(substitute(templateOf(spec.ref), spec.args || {}), parent, ctx);
  if (spec.type === 'each') {
    for (const item of spec.items) await render(substitute(templateOf(spec.ref), item), parent, ctx);
    return null;
  }
  if (spec.type === 'sidebar') return render(sidebarSpec(spec), parent, ctx);
  if (spec.type === 'settingsMenu') return render(settingsMenuSpec(spec), parent, ctx);
  if (spec.type === 'hlines') {
    const count = Number(spec.count), step = Number(spec.step);
    for (let i = 0; i < count; i++) {
      const line = figma.createRectangle();
      line.name = 'grid-line';
      parent.appendChild(line);
      line.resize(Number(spec.w), 1);
      line.x = 0;
      line.y = i * step;
      line.fills = [paintFor(spec.color || 'hairline', ctx)];
    }
    return null;
  }

  let node;
  const childCtx = { surface: ctx.surface };
  if (spec.mode && TOKENS.surfaces[spec.mode]) childCtx.surface = spec.mode;

  if (spec.type === 'frame') {
    node = figma.createFrame();
    applyFrame(node, spec, childCtx);
    parent.appendChild(node);
    applySize(node, spec, parent);
    placeAbsolute(node, spec, parent);
    if (spec.mode && S.modeIds[spec.mode]) node.setExplicitVariableModeForCollection(S.collection, S.modeIds[spec.mode]);
    if (spec.shadow && S.effectStyles[spec.shadow]) await node.setEffectStyleIdAsync(S.effectStyles[spec.shadow].id);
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
  if (spec.type === 'icon' || spec.type === 'brand' || spec.type === 'svg') {
    const svg = spec.type === 'icon' ? iconSvg(spec.icon) : spec.type === 'brand' ? TOKENS.brandSvg : spec.svg;
    const size = spec.type === 'svg' ? null : (spec.size || 20);
    node = svgNode(svg, spec.color || 'foreground', ctx, size, spec.name || (spec.type === 'icon' ? 'icon/' + spec.icon : spec.type === 'brand' ? 'Timebar mark' : 'svg'));
    parent.appendChild(node);
    placeAbsolute(node, spec, parent);
    if (spec.hidden) node.visible = false;
    return node;
  }
  if (spec.type === 'rect' || spec.type === 'ellipse') {
    node = spec.type === 'rect' ? figma.createRectangle() : figma.createEllipse();
    node.name = spec.name || spec.type;
    const fill = paintFor(spec.fill, ctx, spec.fillOpacity);
    node.fills = fill ? [fill] : [];
    applyStrokes(node, spec, ctx);
    if (spec.radius !== undefined && spec.type === 'rect') node.cornerRadius = radiusValue(spec.radius);
    if (spec.arc && spec.type === 'ellipse') {
      // 각도는 도(0 = 오른쪽, 시계 방향). inner는 안쪽 구멍 비율(0~1)
      node.arcData = { startingAngle: spec.arc.start * Math.PI / 180, endingAngle: spec.arc.end * Math.PI / 180, innerRadius: spec.arc.inner || 0 };
    }
    parent.appendChild(node);
    const w = spec.w === 'fill' ? 1 : Number(spec.w), h = spec.h === 'fill' ? 1 : Number(spec.h);
    node.resize(Math.max(1, w), Math.max(1, h));
    if (spec.w === 'fill' && isAutoLayout(parent)) node.layoutSizingHorizontal = 'FILL';
    if (spec.h === 'fill' && isAutoLayout(parent)) node.layoutSizingVertical = 'FILL';
    placeAbsolute(node, spec, parent);
    return node;
  }
  if (spec.type === 'instance') {
    const component = S.components[spec.component];
    if (!component) throw new Error('알 수 없는 컴포넌트: ' + spec.component);
    node = component.createInstance();
    parent.appendChild(node);
    const texts = spec.texts || {};
    for (const key of Object.keys(texts)) {
      const target = node.findOne(function (n) { return n.type === 'TEXT' && n.name === key; });
      if (target) target.characters = String(texts[key]);
    }
    if (spec.showIcon) {
      const icon = node.findOne(function (n) { return n.name === 'Icon'; });
      if (icon) icon.visible = true;
    }
    if (spec.abs) {
      placeAbsolute(node, spec, parent);
      node.resize(Number(spec.w) || node.width, Number(spec.h) || node.height);
    } else {
      if (typeof spec.w === 'number' || typeof spec.h === 'number') node.resize(typeof spec.w === 'number' ? spec.w : node.width, typeof spec.h === 'number' ? spec.h : node.height);
      if (spec.w === 'fill' && isAutoLayout(parent)) node.layoutSizingHorizontal = 'FILL';
    }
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
  const node = await render(Object.assign({}, spec, { w: entry.w, h: entry.h === 'hug' ? undefined : entry.h, name: entry.name }), page, ctx);
  node.x = x;
  node.y = y;
  return node;
}

async function buildComponents(page) {
  const sets = {};
  const order = [];
  let y = 0;
  for (const c of SCREENS.components) {
    const comp = figma.createComponent();
    applyFrame(comp, c.node, { surface: 'light' });
    page.appendChild(comp);
    applySize(comp, c.node, page);
    await renderChildren(comp, c.node, { surface: 'light' });
    comp.name = c.variant;
    comp.x = 0;
    comp.y = y;
    y += comp.height + 24;
    S.components[c.set + '/' + c.variant] = comp;
    if (!sets[c.set]) { sets[c.set] = []; order.push(c.set); }
    sets[c.set].push(comp);
  }
  let setY = 0;
  for (const name of order) {
    const set = figma.combineAsVariants(sets[name], page);
    set.name = name;
    set.layoutMode = 'HORIZONTAL';
    set.itemSpacing = 24;
    set.paddingTop = 24;
    set.paddingRight = 24;
    set.paddingBottom = 24;
    set.paddingLeft = 24;
    // 줄바꿈이 되도록 가로 폭은 고정하고 세로는 내용에 맞춘다. 컴포넌트 세트는 resizeWithoutConstraints로 크기를 바꾸고(Figma 권장),
    // 크기 변경 뒤에 축 크기 방식과 줄바꿈을 정한다.
    set.resizeWithoutConstraints(1200, Math.max(1, set.height));
    set.primaryAxisSizingMode = 'FIXED';
    set.counterAxisSizingMode = 'AUTO';
    set.layoutWrap = 'WRAP';
    set.counterAxisSpacing = 24;
    set.counterAxisAlignItems = 'CENTER';
    set.x = 0;
    set.y = setY;
    setY += set.height + 80;
  }
}

async function buildCover(page) {
  const accent = TOKENS.accents[S.accent];
  const lines = [
    { type: 'text', text: 'Timebar Diary · Figma 목업', style: 'display-lg', color: 'foreground' },
    { type: 'text', text: '기준 상태: ' + SCREENS.meta.state.replace('포레스트', accent.label) + ' · 기준일 ' + SCREENS.meta.date, style: 'body-md', color: 'body', w: 'fill' },
    { type: 'text', text: '색 값은 frontend/src/utils/colorTheme.mjs와 store/theme.js로 계산한 값이고, 간격·모서리·치수는 design-system/tokens.css, 글자 크기는 DESIGN.md typography를 따릅니다.', style: 'body-md', color: 'body', w: 'fill' },
    { type: 'text', text: '화면 문구와 예시 데이터는 앱 소스의 시연 시드(store/appState.js)와 화면 템플릿에서 옮겼습니다. 로그아웃 상태의 시연 화면이며 서버 저장·실연동을 나타내지 않습니다.', style: 'body-md', color: 'body', w: 'fill' },
    { type: 'text', text: SCREENS.meta.sampleNote, style: 'body-md', color: 'body', w: 'fill' },
    { type: 'text', text: '글꼴: ' + S.fontFamilies.sans + ' / 숫자·시각 ' + S.fontFamilies.mono, style: 'body-sm', color: 'muted', w: 'fill' },
  ];
  for (const note of S.notes) lines.push({ type: 'text', text: '알림: ' + note, style: 'body-sm', color: 'status-warning', w: 'fill' });
  await rootFrame(page, { type: 'frame', dir: 'V', pad: 48, gap: 'md', fill: 'canvas', radius: 'xl', children: lines }, { name: '안내', w: 960, h: 'hug' }, { surface: 'light' }, 0, 0);
}

async function buildTokens(page) {
  let x = 0;
  const colorNames = Object.keys(themeColors('light'));
  for (const surface of SURFACE_ORDER) {
    const swatches = colorNames.map(function (name) {
      return { type: 'frame', name: 'color/' + name, dir: 'V', w: 150, gap: 'xxs', children: [
        { type: 'rect', w: 150, h: 56, fill: name, stroke: 'hairline', radius: 'sm' },
        { type: 'text', text: name, style: 'caption', weight: 600, color: 'foreground' },
        { type: 'text', text: themeColors(surface)[name], style: 'time', size: 12, color: 'muted' },
      ] };
    });
    const label = TOKENS.surfaces[surface];
    const frame = await rootFrame(page, { type: 'frame', dir: 'V', pad: 32, gap: 'md', fill: 'canvas', radius: 'xl', mode: surface, children: [
      { type: 'text', text: '색 · ' + label.label + ' · ' + TOKENS.accents[S.accent].label, style: 'title-lg', color: 'foreground' },
      { type: 'text', text: label.desc, style: 'body-sm', color: 'body' },
      { type: 'frame', dir: 'H', w: 'fill', gap: 'md', wrap: true, children: swatches },
    ] }, { name: '색 · ' + label.label, w: 700, h: 'hug' }, { surface: surface }, x, 0);
    x += frame.width + 80;
  }

  const typeRows = Object.keys(TOKENS.typography).map(function (role) {
    const t = TOKENS.typography[role];
    return { type: 'frame', dir: 'H', w: 'fill', gap: 'lg', cross: 'center', pad: [8, 0], strokeBottom: 'hairline', children: [
      { type: 'text', text: role, style: 'caption', weight: 600, color: 'muted', w: 120 },
      { type: 'text', text: '계획과 실제 기록 09:30', style: role, color: 'foreground', w: 'fill' },
      { type: 'text', text: t.size + 'px · ' + t.weight + ' · ' + t.lineHeight, style: 'time', size: 12, color: 'muted' },
    ] };
  });
  const spaceRows = Object.keys(TOKENS.spacing).map(function (k) {
    return { type: 'frame', dir: 'H', gap: 'md', cross: 'center', children: [
      { type: 'text', text: k + ' · ' + TOKENS.spacing[k].value, style: 'time', size: 12, color: 'muted', w: 110 },
      { type: 'rect', w: TOKENS.spacing[k].value, h: 12, fill: 'data', radius: 'xs' } ] };
  });
  const radiusItems = Object.keys(TOKENS.radius).map(function (k) {
    return { type: 'frame', dir: 'V', gap: 'xxs', cross: 'center', children: [
      { type: 'frame', w: 64, h: 64, fill: 'card', stroke: 'control-border', radius: k },
      { type: 'text', text: k + ' · ' + (TOKENS.radius[k].value > 999 ? 'full' : TOKENS.radius[k].value), style: 'caption', color: 'muted' } ] };
  });
  const iconItems = Object.keys(TOKENS.icons).map(function (k) {
    return { type: 'frame', name: 'icon/' + k, dir: 'V', w: 88, gap: 'xxs', cross: 'center', children: [
      { type: 'icon', icon: k, size: 24, color: 'foreground' },
      { type: 'text', text: k, style: 'caption', color: 'muted' } ] };
  });
  await rootFrame(page, { type: 'frame', dir: 'V', pad: 32, gap: 'lg', fill: 'canvas', radius: 'xl', children: [
    { type: 'text', text: '글자 · DESIGN.md typography', style: 'title-lg', color: 'foreground' },
    { type: 'frame', dir: 'V', w: 'fill', children: typeRows },
    { type: 'text', text: '간격 · tokens.css', style: 'title-lg', color: 'foreground' },
    { type: 'frame', dir: 'V', gap: 'xs', children: spaceRows },
    { type: 'text', text: '모서리 · tokens.css', style: 'title-lg', color: 'foreground' },
    { type: 'frame', dir: 'H', gap: 'lg', children: radiusItems },
    { type: 'text', text: '브랜드 심볼 · BrandMark.vue', style: 'title-lg', color: 'foreground' },
    { type: 'frame', dir: 'H', gap: 'lg', cross: 'center', children: [
      { type: 'brand', size: 16, color: 'foreground' }, { type: 'brand', size: 24, color: 'foreground' }, { type: 'brand', size: 48, color: 'accent' },
      { type: 'frame', dir: 'H', gap: 'xs', cross: 'center', children: [ { type: 'brand', size: 28, color: 'accent' }, { type: 'text', text: 'Timebar Diary', style: 'body-md', size: 17, weight: 600, color: 'foreground' } ] } ] },
    { type: 'text', text: '선 아이콘 · iconPaths.mjs', style: 'title-lg', color: 'foreground' },
    { type: 'frame', dir: 'H', w: 'fill', gap: 'md', wrap: true, children: iconItems },
  ] }, { name: '글자 · 간격 · 모서리 · 아이콘', w: 1100, h: 'hug' }, { surface: 'light' }, 0, 1300);
}

async function buildScreens(page, def) {
  let x = 0;
  for (const entry of def.frames) {
    const frame = await rootFrame(page, entry.node, entry, { surface: 'light' }, x, 0);
    let y = frame.height + 160;
    for (const surface of entry.themeVariants || []) {
      const label = TOKENS.surfaces[surface].label;
      let variant;
      if (S.modeIds[surface]) {
        variant = frame.clone();
        page.appendChild(variant);
        variant.setExplicitVariableModeForCollection(S.collection, S.modeIds[surface]);
      } else {
        variant = await rootFrame(page, entry.node, entry, { surface: surface }, x, y);
      }
      variant.name = entry.name + ' · ' + label;
      variant.x = x;
      variant.y = y;
      y += variant.height + 160;
    }
    x += frame.width + 160;
  }
}

async function run(command) {
  if (!TOKENS || !SCREENS) throw new Error('생성 데이터가 비어 있습니다. node docs/design/figma/generate-figma-data.mjs를 먼저 실행하세요.');
  const parts = String(command || 'all:forest').split(':');
  const what = parts[0];
  S.accent = TOKENS.accents[parts[1]] ? parts[1] : TOKENS.meta.defaultAccent;
  const accentLabel = TOKENS.accents[S.accent].label;

  await resolveFonts();
  await buildVariables();
  await buildStyles();
  if (what === 'tokens') return '변수 컬렉션과 텍스트 스타일을 만들었습니다(' + accentLabel + ').';

  // 컴포넌트를 먼저 만들어야 화면이 인스턴스를 쓸 수 있다. 페이지는 명세 순서대로 만든다.
  // Starter 요금제처럼 페이지 수가 제한된 파일이면 이번 실행에서 만든 빈 페이지를 지우고, 현재 페이지에 섹션으로 나눠 그린다.
  const hosts = [];
  let singlePage = false;
  for (const def of SCREENS.pages) {
    let page = null;
    try { page = figma.createPage(); } catch (e) { singlePage = true; break; }
    page.name = uniquePageName(def.name + ' · ' + accentLabel);
    hosts.push({ def: def, host: page });
  }
  let target = null;
  if (singlePage) {
    for (const h of hosts) h.host.remove();
    hosts.length = 0;
    target = figma.currentPage;
    S.notes.push('이 파일의 요금제는 페이지 수가 제한되어 있어 모든 목업을 현재 페이지("' + target.name + '")의 섹션으로 나눠 만들었습니다.');
    for (const def of SCREENS.pages) hosts.push({ def: def, host: createContainer(target, def.name + ' · ' + accentLabel) });
  }
  const order = hosts.filter(function (p) { return p.def.builtin === 'components'; }).concat(hosts.filter(function (p) { return p.def.builtin !== 'components'; }));
  let first = null;
  for (const item of order) {
    if (!singlePage) await figma.setCurrentPageAsync(item.host);
    if (item.def.builtin === 'components') await buildComponents(item.host);
    else if (item.def.builtin === 'cover') { await buildCover(item.host); first = item.host; }
    else if (item.def.builtin === 'tokens') await buildTokens(item.host);
    else await buildScreens(item.host, item.def);
  }
  if (singlePage) {
    layoutContainers(target, hosts.map(function (h) { return h.host; }));
    if (first) figma.viewport.scrollAndZoomIntoView([first]);
    const extraSingle = ' 알림 ' + S.notes.length + '건은 안내 섹션에 적었습니다.';
    return '목업을 만들었습니다(' + accentLabel + ', 현재 페이지에 섹션 ' + hosts.length + '개).' + extraSingle;
  }
  if (first) {
    await figma.setCurrentPageAsync(first);
    figma.viewport.scrollAndZoomIntoView(first.children);
  }
  const extra = S.notes.length ? ' 알림 ' + S.notes.length + '건은 안내 페이지에 적었습니다.' : '';
  return '목업을 만들었습니다(' + accentLabel + ', 페이지 ' + hosts.length + '개).' + extra;
}

run(figma.command).then(function (message) {
  figma.closePlugin(message);
}, function (error) {
  figma.closePlugin('목업을 만들지 못했습니다: ' + (error && error.message ? error.message : String(error)));
});

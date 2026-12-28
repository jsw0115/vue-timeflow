// 배포 Nginx의 location 정규식이 설정 문법을 깨지 않고, 관리자 API 차단이 그대로인지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const config = readFileSync(new URL('../../infra/deploy/nginx.conf', import.meta.url), 'utf8')
// 첫 server 블록이 일반 입구(80), 둘째가 관리자 입구(81)다. 일반 입구 검사는 publicServer만 본다
const [publicServer, adminServer = ''] = [...config.matchAll(/^server \{\n[\s\S]*?\n\}/gm)].map(([block]) => block)
const regexLocations = [...publicServer.matchAll(/^\s*location\s+(~\*?)\s+(.*?)\s*\{\s*return 404;\s*\}\s*$/gm)].map(([, kind, raw]) => ({ kind, raw }))

test('따옴표 없는 location 정규식에는 ; { }를 쓰지 않는다. Nginx가 지시어 끝으로 읽어 뜨지 않는다', () => {
  assert.ok(regexLocations.length > 0, '정규식 location을 찾지 못했습니다.')
  for (const { raw } of regexLocations) assert.ok(/^".*"$/.test(raw) || !/[;{}]/.test(raw), raw)
})

test('관리자 API 정규식은 대소문자와 경로 매개변수 모양까지 막고 다른 경로는 두지 않는다', () => {
  const [{ kind, raw }] = regexLocations.filter((location) => location.raw.includes('api/admin'))
  const admin = new RegExp(raw.replace(/^"|"$/g, ''), kind === '~*' ? 'i' : '')
  for (const path of ['/api/admin', '/api/admin/users', '/api/admin;x', '/API/Admin/users']) assert.match(path, admin)
  for (const path of ['/api/administrator', '/api/auth/login']) assert.doesNotMatch(path, admin)
})

test('접근 로그 형식은 가린 경로와 요청 번호만 쓴다', () => {
  const [, format] = config.match(/^log_format\s+timebar\s+'([^']*)';/m) ?? []
  assert.ok(format, 'log_format timebar를 찾지 못했습니다.')
  assert.deepEqual([...format.matchAll(/\$(\w+)/g)].map((match) => match[1]),
    ['remote_addr', 'time_iso8601', 'request_method', 'log_path', 'status', 'upstream_status', 'body_bytes_sent', 'request_time', 'request_id'])
  assert.match(config, /^\s*access_log \/var\/log\/nginx\/access\.log timebar;$/m)
  assert.match(config, /^\s*error_log \/var\/log\/nginx\/error\.log crit;$/m)
})

test('공개 링크의 토큰은 ***로 적힌다', () => {
  const [, body] = config.match(/^map \$request_uri \$log_path \{\n([\s\S]*?)\n\}/m) ?? []
  assert.ok(body, '$log_path map을 찾지 못했습니다.')
  const rules = [...body.matchAll(/^\s*"(~\*?)(.*)"\s+"(.*)";$/gm)]
    .map(([, kind, pattern, value]) => ({ regex: new RegExp(pattern, kind === '~*' ? 'i' : ''), value }))
  // map은 적힌 순서대로 처음 맞는 정규식을 쓴다
  const logPath = (uri) => {
    for (const { regex, value } of rules) {
      const match = uri.match(regex)
      if (match) return value.replace(/\$(\w+)/g, (_, name) => match.groups[name])
    }
    return ''
  }
  assert.equal(logPath('/p/abc?x=1'), '/p/***')
  // 웹 라우터가 대소문자를 가리지 않는다
  assert.equal(logPath('/P/abc'), '/P/***')
  assert.equal(logPath('/api/public/portfolios/abc/attachments/7'), '/api/public/portfolios/***/attachments/7')
  assert.equal(logPath('//p//abc'), '//p//***')
  assert.equal(logPath('/planner?date=1'), '/planner')
})

test('API에 요청 번호를 넘긴다', () => {
  const [, api] = publicServer.match(/location \/api\/ \{\n([\s\S]*?)\n {4}\}/) ?? []
  assert.match(api ?? '', /^\s*proxy_set_header X-Request-ID \$request_id;$/m)
})

test('API에 확인한 접속 주소 하나만 넘긴다. 덧붙이면 가입 횟수 제한을 헤더 위조로 피한다(IMP-096)', () => {
  const [, api] = publicServer.match(/location \/api\/ \{\n([\s\S]*?)\n {4}\}/) ?? []
  assert.match(api ?? '', /^\s*proxy_set_header X-Forwarded-For \$remote_addr;$/m)
  assert.doesNotMatch(config, /\$proxy_add_x_forwarded_for/)
  assert.match(config, /^\s*real_ip_header X-Forwarded-For;$/m)
  assert.match(config, /^\s*real_ip_recursive on;$/m)
})

test('상태 주소는 정확히 하나만 열고 actuator는 계속 막는다', () => {
  assert.match(publicServer, /^\s*location \^~ \/actuator\/ \{ return 404; \}$/m)
  const [, health] = publicServer.match(/location = \/healthz\/api \{\n([\s\S]*?)\n {4}\}/) ?? []
  assert.ok(health, 'location = /healthz/api를 찾지 못했습니다.')
  for (const line of ['access_log off;', 'resolver 127.0.0.11 valid=10s ipv6=off;', 'set $api_upstream api:8080;',
    'proxy_connect_timeout 3s;', 'proxy_read_timeout 10s;', 'proxy_pass http://$api_upstream/actuator/health;']) {
    assert.ok(health.includes(line), line)
  }
  // API의 다른 actuator 주소로 가는 길은 없다
  assert.equal([...publicServer.matchAll(/proxy_pass[^;]*actuator/g)].length, 1)
})

test('화면 응답에 보안 헤더를 붙이고, 안쪽 location이 지우지 않는다(IMP-097)', () => {
  const web = publicServer.slice(publicServer.indexOf('    location / {'))
  const headers = Object.fromEntries([...web.matchAll(/^\s*add_header (\S+) (?:"([^"]*)"|(\S+))( always)?;$/gm)].map(([, name, quoted, plain, always]) => [name, { value: quoted ?? plain, always: Boolean(always) }]))
  assert.deepEqual([headers['X-Frame-Options'], headers['X-Content-Type-Options'], headers['Referrer-Policy']].map((header) => [header?.value, header?.always]), [['DENY', true], ['nosniff', true], ['same-origin', true]])
  // 없는 자산(404)을 1년 동안 기억하지 않게 캐시만 always를 뺀다
  assert.deepEqual(headers['Cache-Control'], { value: '$web_cache', always: false })
  const [, assets] = web.match(/location \/assets\/ \{([\s\S]*?)\}/) ?? []
  assert.ok(assets && !/add_header/.test(assets))
  // 데스크톱 앱과 같은 규칙이다. 연결만 자기 주소로 좁히고 틀에 넣는 것을 막는다
  const desktop = [...readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8').match(/const policy = \[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(headers['Content-Security-Policy'].value.split('; ').sort(), [...desktop, "connect-src 'self'", "frame-ancestors 'none'"].sort())
  assert.equal(headers['Content-Security-Policy'].always, true)
})

test('목록 JSON은 줄여 보내고 채팅 실시간 연결은 건드리지 않는다(IMP-099)', () => {
  const [, types] = config.match(/^\s*gzip_types ([^;]+);$/m) ?? []
  assert.match(config, /^\s*gzip on;$/m)
  assert.ok(types?.split(' ').includes('application/json'))
  assert.doesNotMatch(types, /event-stream|\*/)
})

const adminBlock = ['location = /api/admin { return 404; }', 'location ^~ /api/admin/ { return 404; }', 'location ~* "^/api/admin(?:/|;|$)" { return 404; }']
const directives = (server) => server.split('\n').filter((line) => line.trim() && !line.trim().startsWith('#'))

test('81번 server 블록은 80번에서 /api/admin 차단 셋을 빼고 root만 바꾼 것과 같다', () => {
  const expected = directives(publicServer)
    .filter((line) => !adminBlock.includes(line.trim()))
    .map((line) => line.replace('listen 80;', 'listen 81;').replace('root /usr/share/nginx/html;', 'root /usr/share/nginx/admin;'))
  assert.deepEqual(directives(adminServer), expected)
  assert.match(adminServer, /^ {4}listen 81;$/m)
  assert.match(adminServer, /^ {4}root \/usr\/share\/nginx\/admin;$/m)
  assert.doesNotMatch(adminServer, /api\/admin[^\n]*return/)
})

test('80번의 /api/admin 차단은 그대로다', () => {
  assert.match(publicServer, /^ {4}listen 80;$/m)
  for (const line of adminBlock) assert.ok(publicServer.includes(`\n    ${line}\n`), line)
})

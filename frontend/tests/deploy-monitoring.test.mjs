// 배포 설정의 로그 한도·요청 번호와 감시·백업 알림·백업 예약 스크립트를 가짜 curl·docker·sleep·crontab으로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

/** services 아래 서비스별 본문. YAML 파서 의존성을 두지 않으려고 들여쓰기로 나눈다. */
const services = (yaml) => {
  const [, body] = yaml.match(/^services:\n((?:(?: .*)?\n)+)/m) ?? []
  return [...(body ?? '').matchAll(/^ {2}([\w-]+):\n((?:(?: {4}.*)?\n)*)/gm)].map(([, name, block]) => ({ name, block }))
}

test('모든 서비스에 로그 용량 한도가 있다', () => {
  const limit = /driver: json-file\n\s+options:\n\s+max-size: "10m"\n\s+max-file: "5"/
  for (const file of ['infra/deploy/compose.yml', 'infra/deploy/compose.https.yml']) {
    const yaml = read(file)
    const list = services(yaml)
    assert.ok(list.length > 0, `${file}에서 서비스를 찾지 못했습니다.`)
    const anchor = yaml.match(/^x-logging: &logging\n((?: .*\n)+)/m)?.[1] ?? ''
    for (const { name, block } of list) {
      const logging = /^ {4}logging: \*logging$/m.test(block) ? anchor : block
      assert.match(logging, limit, `${file}의 ${name}`)
    }
  }
})

test('로그 설정 세 개가 모두 요청 번호를 찍는다', () => {
  for (const name of ['log4j2.xml', 'log4j2-deploy.xml', 'log4j2-chat-local.xml']) {
    const patterns = [...read(`backend/src/main/resources/${name}`).matchAll(/(?:pattern="|name="layoutPattern">)([^"<]*%t[^"<]*)/g)]
    assert.ok(patterns.length > 0, `${name}의 패턴을 찾지 못했습니다.`)
    for (const [, pattern] of patterns) assert.ok(pattern.includes('[%t] [%X{requestId}]'), `${name}: ${pattern}`)
  }
})

test('새 변수는 비어 있어도 Compose가 멈추지 않고, 감시는 백업 폴더를 읽기만 한다', () => {
  const yaml = read('infra/deploy/compose.yml')
  assert.doesNotMatch(yaml, /\$\{(ALERT_DISCORD_WEBHOOK_URL|WATCH_URL|COMPOSE_PROFILES):?\?/)
  const watch = services(yaml).find(({ name }) => name === 'watch')?.block ?? ''
  const [, environment] = watch.match(/^ {4}environment:\n((?: {6}.*\n)+)/m) ?? []
  assert.match(watch, /^ {4}volumes:\n(?: {6}.*\n)* {6}- \.\/backups:\/backups:ro\n/m)
  // 감시 컨테이너에는 다른 비밀값을 넘기지 않는다
  assert.equal(environment, '      ALERT_DISCORD_WEBHOOK_URL: ${ALERT_DISCORD_WEBHOOK_URL:-}\n      WATCH_URL: ${WATCH_URL:-}\n')
})

test('API에도 웹훅 주소를 넘겨 새 글 개수를 알리고, 비어 있으면 꺼진다', () => {
  const api = services(read('infra/deploy/compose.yml')).find(({ name }) => name === 'api')?.block ?? ''
  assert.match(api, /^ {6}ALERT_DISCORD_WEBHOOK_URL: \$\{ALERT_DISCORD_WEBHOOK_URL:-\}$/m)
  assert.match(read('backend/src/main/resources/application.yml'), /discord-webhook-url: \$\{ALERT_DISCORD_WEBHOOK_URL:\}/)
  assert.match(read('infra/deploy/.env.example'), /새 글 알림/)
})

test('예시 파일의 새 값은 빈칸이다', () => {
  const example = read('infra/deploy/.env.example')
  for (const name of ['COMPOSE_PROFILES', 'ALERT_DISCORD_WEBHOOK_URL', 'WATCH_URL']) assert.match(example, new RegExp(`^${name}=$`, 'm'), name)
})

// 아래는 sh 스크립트를 실제로 돌린다
const shell = { skip: process.platform === 'win32' && 'sh 스크립트는 Windows에서 돌리지 않는다' }
const WEBHOOK = 'https://example.invalid/hooks/fake-secret-value'
const STOPPED = '서비스가 3번 연속 응답하지 않아요. 서버 상태를 확인해 주세요.'
const RECOVERED = '서비스가 다시 응답해요.'
const BACKUP_FAILED = 'DB 백업이 실패했어요. 서버에서 백업 출력을 확인해 주세요.'
const MISSING = '최근 26시간 안에 만든 DB 백업이 없어요. 백업 예약과 출력을 확인해 주세요.'
const FRESH = '새 DB 백업이 확인됐어요.'
const UP = '{"status":"UP"}'
const DOWN = '{"status":"DOWN"}'

const FAKES = {
  // --config - 는 알림 전송, 그 밖은 상태 확인이다. FAIL_SENDS에 적은 차례의 전송은 실패한다
  curl: `case " $* " in
*" --config - "*)
    printf '%s %s\\n' "$(cat "$FAKE/checked" 2>/dev/null | wc -l | tr -d ' ')" "$*" >> "$FAKE/sends"
    cat >> "$FAKE/stdin"
    case " $FAIL_SENDS " in *" $(wc -l < "$FAKE/sends" | tr -d ' ') "*) printf 000; exit 7 ;; esac
    printf '%s' "\${HTTP_CODE:-200}" ;;
*)
    echo "$*" >> "$FAKE/checked"
    sed -n "$(wc -l < "$FAKE/checked" | tr -d ' ')p" "$FAKE/checks" ;;
esac
`,
  // FRESH_AFTER번째 대기 때 새 덤프가 생긴다. 준비한 응답을 다 쓰면 감시 루프를 멈춘다
  sleep: `echo "$1" >> "$FAKE/slept"
[ "$(wc -l < "$FAKE/slept" | tr -d ' ')" != "\${FRESH_AFTER:-}" ] || : > "$BACKUP_DIR/timeflow-20260103T000000Z.sql"
[ "$(wc -l < "$FAKE/checked")" -lt "$(wc -l < "$FAKE/checks")" ] || kill "$PPID"
`,
  // 시험은 이 컴퓨터의 진짜 예약을 읽지도 쓰지도 않는다
  crontab: `if [ "$1" = -l ]; then
    if [ -n "\${CRON_ERROR:-}" ]; then echo "$CRON_ERROR" >&2; exit 1; fi
    [ -f "$FAKE/crontab" ] || { echo 'no crontab for fake' >&2; exit 1; }
    cat "$FAKE/crontab"
else
    cp "$1" "$FAKE/crontab"
    echo "$1" >> "$FAKE/cron-writes"
fi
`,
  docker: `case " $* " in *" up "*)
    ls -ld scripts/deploy scripts/deploy/* > "$FAKE/modes-at-up"
    ls -ld infra/deploy/backups/ infra/deploy/backups/* infra/deploy/backups/.[!.]* > "$FAKE/backups-at-up" 2>/dev/null ;;
esac
case "$DUMP" in
ok) echo 'CREATE TABLE fake;' ;;
empty) ;;
fail) exit 5 ;;
term) kill -TERM "$PPID" ;;
esac
`,
}

/** 저장소와 같은 모양의 임시 폴더에 스크립트를 복사한다. dotenv를 주면 infra/deploy/.env를, folder를 주면 그 이름의 폴더를 만든다. */
const sandbox = (t, dotenv, folder = '') => {
  const temp = mkdtempSync(join(tmpdir(), 'timebar-alert-')), root = join(temp, folder)
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  for (const dir of ['scripts/deploy', 'infra/deploy', 'bin']) mkdirSync(join(root, dir), { recursive: true })
  for (const name of ['alert.sh', 'watch.sh', 'backup.sh', 'release.sh', 'install-backup-cron.sh']) {
    copyFileSync(fileURLToPath(new URL(`../../scripts/deploy/${name}`, import.meta.url)), join(root, 'scripts/deploy', name))
  }
  for (const [name, body] of Object.entries(FAKES)) {
    writeFileSync(join(root, 'bin', name), `#!/bin/sh\n${body}`)
    chmodSync(join(root, 'bin', name), 0o755)
  }
  if (dotenv !== undefined) writeFileSync(join(root, 'infra/deploy/.env'), dotenv)
  const log = (name) => existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : ''
  return {
    root,
    log,
    sends: () => log('sends').split('\n').filter(Boolean),
    run(script, args = [], env = {}) {
      const result = spawnSync('sh', [join(root, 'scripts/deploy', script), ...args],
        { encoding: 'utf8', timeout: 10_000, env: { PATH: `${join(root, 'bin')}:${process.env.PATH}`, FAKE: root, ...env } })
      return { ...result, output: result.stdout + result.stderr }
    },
  }
}

test('웹훅이 비면 보내지 않고 0으로 끝난다', shell, (t) => {
  for (const dotenv of [undefined, 'MYSQL_PASSWORD=fake\n', 'ALERT_DISCORD_WEBHOOK_URL=\n']) {
    const box = sandbox(t, dotenv)
    const result = box.run('alert.sh', [RECOVERED])
    assert.equal(result.status, 0, result.output)
    assert.ok(result.output.includes('알림이 꺼져 있어요') && result.output.includes(RECOVERED), result.output)
    assert.deepEqual(box.sends(), [])
  }
})

test('웹훅 주소는 명령 인자와 출력에 나오지 않는다', shell, (t) => {
  // .env는 읽기만 한다. 따옴표와 CRLF는 Compose처럼 벗긴다
  const dotenv = `IGNORED=$(touch "$FAKE/executed")\r\nALERT_DISCORD_WEBHOOK_URL="${WEBHOOK}"\r\n`
  for (const [box, env] of [[sandbox(t), { ALERT_DISCORD_WEBHOOK_URL: WEBHOOK }], [sandbox(t, dotenv), {}], [sandbox(t, dotenv), { FAIL_SENDS: '1' }]]) {
    const result = box.run('alert.sh', [STOPPED], env)
    assert.equal(result.status === 0, !env.FAIL_SENDS, result.output)
    assert.ok(!result.output.includes('fake-secret-value'), result.output)
    const [send, ...more] = box.sends()
    assert.deepEqual(more, [])
    assert.ok(!send.includes('example.invalid'), send)
    for (const part of ['--write-out %{http_code}', '--max-time 10', '--config -', `{"content":"[Timebar Diary] ${STOPPED}"}`]) assert.ok(send.includes(part), send)
    assert.ok(box.log('stdin').includes(`url = "${WEBHOOK}"\n`), box.log('stdin'))
    assert.ok(!existsSync(join(box.root, 'executed')))
  }
})

test('2xx 응답만 전달된 것으로 본다', shell, (t) => {
  for (const [HTTP_CODE, expected] of [['200', 0], ['204', 0], ['301', 1], ['302', 1], ['404', 1], ['500', 1]]) {
    const box = sandbox(t)
    const result = box.run('alert.sh', [STOPPED], { ALERT_DISCORD_WEBHOOK_URL: WEBHOOK, HTTP_CODE })
    assert.equal(result.status, expected, `${HTTP_CODE}: ${result.output}`)
    assert.equal(result.stdout, '', HTTP_CODE)
    assert.ok(!result.output.includes('fake-secret-value') && !result.output.includes('example.invalid'), result.output)
    if (expected) assert.ok(result.stderr.includes(`HTTP 상태 ${HTTP_CODE}`), result.stderr)
    // 리다이렉트는 따라가지 않고, curl의 오류 문장(주소의 호스트가 들어간다)도 내보내지 않는다
    assert.doesNotMatch(box.sends()[0], /--location|--show-error| -L /)
  }
})

test('https가 아닌 웹훅은 보내지 않는다', shell, (t) => {
  const bad = ['http://example.invalid/fake-secret-value', ...[' ', '\t', '\n', '"', "'", '\\'].map((c) => `${WEBHOOK}${c}x`)]
  for (const url of bad) {
    const box = sandbox(t)
    const result = box.run('alert.sh', [RECOVERED], { ALERT_DISCORD_WEBHOOK_URL: url })
    assert.equal(result.status, 1, JSON.stringify(url))
    assert.ok(!result.output.includes('fake-secret-value'), result.output)
    assert.deepEqual(box.sends(), [], JSON.stringify(url))
  }
})

/** 상태 확인 본문을 차례대로 주고, 알림을 [몇 번째 확인, 문장]으로 돌려준다. backups를 주면 백업 폴더를 만들어 넘긴다. */
const watch = (t, checks, env = {}, backups) => {
  const box = sandbox(t)
  if (backups) {
    const dir = join(box.root, 'backups')
    mkdirSync(dir)
    backups(dir)
    env = { BACKUP_DIR: dir, ...env }
  }
  writeFileSync(join(box.root, 'checks'), checks.map((body) => `${body}\n`).join(''))
  const result = box.run('watch.sh', [], { ALERT_DISCORD_WEBHOOK_URL: WEBHOOK, ...env })
  assert.equal(result.signal, 'SIGTERM', result.output)
  const alerts = box.sends().map((line) => [Number(line.split(' ')[0]), line.match(/\[Timebar Diary\] (.*?)"\}/)[1]])
  return { box, alerts }
}

test('두 번 실패로는 알리지 않고 세 번째에 한 번만 알린다', shell, (t) => {
  assert.deepEqual(watch(t, [DOWN, DOWN, UP, DOWN, DOWN]).alerts, [])
  const { box, alerts } = watch(t, [DOWN, DOWN, DOWN, DOWN, DOWN, DOWN])
  assert.deepEqual(alerts, [[3, STOPPED]])
  assert.match(box.log('checked'), /--max-time 15 .*http:\/\/web\/healthz\/api$/m)
  assert.deepEqual([...new Set(box.log('slept').trim().split('\n'))], ['60'])
  assert.match(watch(t, [UP], { WATCH_URL: 'https://example.invalid/healthz/api' }).box.log('checked'), / https:\/\/example\.invalid\/healthz\/api$/m)
})

test('복구는 한 번 알린다', shell, (t) => {
  assert.deepEqual(watch(t, [DOWN, DOWN, DOWN, UP, UP, UP]).alerts, [[3, STOPPED], [4, RECOVERED]])
})

test('전송이 실패하면 다음 차례에 다시 보낸다', shell, (t) => {
  const { alerts } = watch(t, [DOWN, DOWN, DOWN, DOWN, DOWN, UP, UP, UP], { FAIL_SENDS: '1 3' })
  assert.deepEqual(alerts, [[3, STOPPED], [4, STOPPED], [6, RECOVERED], [7, RECOVERED]])
})

test('200이어도 UP이 아니면 실패로 센다', shell, (t) => {
  assert.deepEqual(watch(t, ['<!doctype html><title>Timebar Diary</title>', DOWN, '']).alerts, [[3, STOPPED]])
})

/** hours시간 전에 만든 파일을 둔다. */
const aged = (dir, name, hours, mode = 0o600) => {
  const path = join(dir, name), time = new Date(Date.now() - hours * 3_600_000)
  writeFileSync(path, 'x')
  chmodSync(path, mode)
  utimesSync(path, time, time)
}
const DUMP_NAME = 'timeflow-20260101T000000Z.sql'

test('26시간 안의 백업이 없으면 한 번, 새 백업이 생기면 한 번 알린다', shell, (t) => {
  const { alerts } = watch(t, [UP, UP, UP, UP], { FRESH_AFTER: '2' }, (dir) => {
    aged(dir, DUMP_NAME, 27)
    // 받는 중인 덤프와 배포용 임시 파일은 백업이 아니다
    aged(dir, 'timeflow-20260102T000000Z.sql.partial', 0)
    aged(dir, '.env-next.abc', 0)
  })
  assert.deepEqual(alerts, [[1, MISSING], [3, FRESH]])
})

test('26시간 안의 백업이 있거나 폴더가 없으면 조용하다', shell, (t) => {
  assert.deepEqual(watch(t, [UP, UP], {}, (dir) => aged(dir, DUMP_NAME, 25)).alerts, [])
  assert.deepEqual(watch(t, [UP, UP], { BACKUP_DIR: join(tmpdir(), 'timebar-no-such-folder') }).alerts, [])
})

test('백업 폴더가 비어 있으면 알리고, 전송이 실패하면 다음 차례에 다시 보낸다', shell, (t) => {
  const empty = () => {}
  assert.deepEqual(watch(t, [UP, UP, UP], {}, empty).alerts, [[1, MISSING]])
  assert.deepEqual(watch(t, [UP, UP, UP], { FAIL_SENDS: '1' }, empty).alerts, [[1, MISSING], [2, MISSING]])
  assert.deepEqual(watch(t, [DOWN, DOWN, DOWN], {}, empty).alerts, [[1, MISSING], [3, STOPPED]])
})

const DOTENV = `ALERT_DISCORD_WEBHOOK_URL=${WEBHOOK}\n`
const backup = (t, env) => {
  const box = sandbox(t, DOTENV)
  const result = box.run('backup.sh', [], env)
  const saved = existsSync(join(box.root, 'infra/deploy/backups')) ? readdirSync(join(box.root, 'infra/deploy/backups')) : []
  return { box, result, saved }
}

test('백업이 실패하면 알리고 종료 코드 1을 지킨다', shell, (t) => {
  for (const DUMP of ['fail', 'empty']) {
    const { box, result } = backup(t, { DUMP })
    assert.equal(result.status, 1, `${DUMP}: ${result.output}`)
    assert.equal(box.sends().length, 1, DUMP)
    assert.ok(box.sends()[0].includes(BACKUP_FAILED))
  }
})

test('백업이 신호로 끊겨도 알린다', shell, (t) => {
  const { box, result } = backup(t, { DUMP: 'term' })
  assert.equal(result.status, 143, result.output)
  assert.equal(box.sends().length, 1)
})

test('알림이 실패해도 종료 코드는 같다', shell, (t) => {
  for (const env of [{ FAIL_SENDS: '1' }, { ALERT_DISCORD_WEBHOOK_URL: 'http://example.invalid/x' }]) {
    const { result } = backup(t, { DUMP: 'fail', ...env })
    assert.equal(result.status, 1, result.output)
  }
  const { result } = backup(t, { DUMP: 'term', FAIL_SENDS: '1' })
  assert.equal(result.status, 143, result.output)
})

test('백업이 성공하면 알리지 않는다', shell, (t) => {
  const { box, result, saved } = backup(t, { DUMP: 'ok' })
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(box.sends(), [])
  assert.ok(saved.some((name) => name.endsWith('.sql')), saved.join())
})

test('백업 보관 기간을 정한 때만, 새 백업이 성공한 뒤에 오래된 덤프를 지운다(IMP-100)', shell, (t) => {
  const old = 'timeflow-20260101T000000Z.sql', recent = 'timeflow-20260102T000000Z.sql', other = 'before-upgrade.sql'
  const left = (value, DUMP = 'ok') => {
    const box = sandbox(t, `${DOTENV}BACKUP_KEEP_DAYS=${value}\n`), dir = join(box.root, 'infra/deploy/backups')
    mkdirSync(dir)
    const day = 86_400_000
    for (const [name, days] of [[old, 7.1], [recent, 6.9], [other, 90]]) {
      writeFileSync(join(dir, name), 'x')
      utimesSync(join(dir, name), new Date(Date.now() - days * day), new Date(Date.now() - days * day))
    }
    const result = box.run('backup.sh', [], { DUMP })
    return { status: result.status, output: result.output, old: [old, recent, other].filter((name) => existsSync(join(dir, name))) }
  }
  assert.deepEqual(left('').old, [old, recent, other])
  assert.deepEqual(left('7').old, [recent, other])
  assert.deepEqual(left('7', 'fail').old, [old, recent, other])
  for (const wrong of ['0', '-1', '7d', '07', '99999']) {
    const result = left(wrong)
    assert.deepEqual([result.status, result.old], [0, [old, recent, other]], wrong)
    assert.match(result.output, /BACKUP_KEEP_DAYS/)
  }
})

test('--rolling은 새 API가 준비된 뒤에만 앞의 API를 끄고, 준비되지 않으면 그대로 둔다(IMP-100)', shell, (t) => {
  const docker = `echo "$*" >> "$FAKE/docker"
case " $* " in
*" up "*"--scale api=2"*) touch "$FAKE/both"; exit "\${NEW_API:-0}" ;;
*" ps --all -q api "*) echo old1; [ ! -e "$FAKE/both" ] || echo new2 ;;
*" ps -q api "*) echo old1 ;;
esac
`
  const run = (args, env) => {
    const box = sandbox(t, 'IMAGE_TAG=\n')
    for (const [name, body] of [['docker', docker], ['sleep', 'exit 0\n']]) writeFileSync(join(box.root, 'bin', name), `#!/bin/sh\n${body}`)
    const result = box.run('release.sh', ['a'.repeat(40), ...args], env)
    return { status: result.status, calls: box.log('docker').split('\n').filter((line) => /^(stop|rm) | up /.test(line)).map((line) => line.replace(/^compose .*yml /, '')), tag: box.log('infra/deploy/.env') }
  }
  const all = 'up -d --wait --wait-timeout 240', next = `${all} --no-deps --no-recreate --scale api=2 api`
  assert.deepEqual(run([]).calls, [all])
  assert.deepEqual(run(['--rolling', '--https']).calls, [next, 'stop --time 30 old1', 'rm old1', all])
  const failed = run(['--rolling'], { NEW_API: '1' })
  assert.deepEqual([failed.status, failed.calls, failed.tag], [1, [next, 'rm -f new2'], 'IMAGE_TAG=\n'])
  assert.equal(run(['--other']).status, 1)
})

/** umask 077로 받은 것처럼 scripts/deploy를 소유자만 읽게 만들고 release.sh를 돌린다. prepare는 그 전에 저장소 폴더를 받는다. */
const release = (t, fakes = {}, prepare = () => {}) => {
  const box = sandbox(t, 'IMAGE_TAG=\n')
  prepare(box.root)
  const scripts = join(box.root, 'scripts/deploy')
  for (const name of readdirSync(scripts)) chmodSync(join(scripts, name), 0o600)
  chmodSync(scripts, 0o700)
  chmodSync(join(box.root, 'infra/deploy/.env'), 0o600)
  for (const [name, body] of Object.entries(fakes)) {
    writeFileSync(join(box.root, 'bin', name), `#!/bin/sh\n${body}`)
    chmodSync(join(box.root, 'bin', name), 0o755)
  }
  return { box, result: box.run('release.sh', ['a'.repeat(40)]) }
}

test('배포는 up 전에 감시 컨테이너가 스크립트를 읽을 수 있게 한다', shell, (t) => {
  const { box, result } = release(t)
  assert.equal(result.status, 0, result.output)
  const [directory, ...files] = box.log('modes-at-up').trim().split('\n')
  assert.match(directory, /^d.{6}r.x/)
  assert.equal(files.length, 5)
  for (const line of files) assert.match(line, /^-.{6}r/)
  // 비밀값이 든 .env의 권한은 그대로다
  assert.equal(statSync(join(box.root, 'infra/deploy/.env')).mode & 0o077, 0)
})

test('권한을 바꾸지 못해도 배포는 계속한다', shell, (t) => {
  const { box, result } = release(t, { chmod: 'exit 1\n' })
  assert.equal(result.status, 0, result.output)
  assert.match(box.log('infra/deploy/.release-state'), /^a{40}$/m)
})

// 그룹과 다른 계정의 권한을 좁히는 일만 실패한다
const CANNOT_NARROW = 'case "$1" in go-rwx) exit 1 ;; esac\nexec /bin/chmod "$@"\n'
/** 소유자만 여는 백업 폴더에 남이 읽을 수 있는 파일을 둔다. */
const looseBackups = (root, folder = 'infra/deploy/backups') => {
  mkdirSync(join(root, folder))
  aged(join(root, folder), DUMP_NAME, 1, 0o644)
  aged(join(root, folder), '.env-next.abc', 1, 0o644)
  chmodSync(join(root, folder), 0o700)
}
/** up을 부른 순간의 [백업 폴더 권한, ...안의 파일 권한]. */
const modesAtUp = (box) => box.log('backups-at-up').trim().split('\n').map((line) => line.slice(0, 10)).sort().reverse()

test('배포는 up 전에 백업 파일을 소유자만 읽게 좁힌 뒤 폴더를 연다', shell, (t) => {
  const linked = (root) => {
    looseBackups(root, 'other-disk')
    symlinkSync(join(root, 'other-disk'), join(root, 'infra/deploy/backups'))
  }
  for (const prepare of [(root) => looseBackups(root), linked]) {
    const { box, result } = release(t, {}, prepare)
    assert.equal(result.status, 0, result.output)
    assert.deepEqual(modesAtUp(box), ['drwxr-xr-x', '-rw-------', '-rw-------'])
  }
})

test('백업 폴더가 없던 서버는 up 전에 만든다', shell, (t) => {
  const { box, result } = release(t)
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(modesAtUp(box), ['drwxr-xr-x'])
})

test('백업 파일을 좁히지 못하면 폴더를 열지 않고 배포는 계속한다', shell, (t) => {
  const { box, result } = release(t, { chmod: CANNOT_NARROW }, (root) => looseBackups(root))
  assert.equal(result.status, 0, result.output)
  assert.equal(modesAtUp(box)[0], 'drwx------')
  assert.match(result.stderr, /infra\/deploy\/backups/)
})

const WATCHED = `COMPOSE_PROFILES="kuma,watch" # 감시\r\nALERT_DISCORD_WEBHOOK_URL="${WEBHOOK}"\r\n`
const NO_ALERT = '백업이 빠져도 알림이 오지 않아요'
const GONE = "sh '/gone/timebar/scripts/deploy/backup.sh' # timeflow-backup"
/** 스크립트는 심볼릭 링크를 푼 저장소 경로를 적는다. docker 폴더는 PATH에 있는 그대로다. */
const repoScript = (box) => join(realpathSync(box.root), 'scripts/deploy/backup.sh')
const cronLine = (box, time = '0 4 * * *') =>
  `${time} PATH='${join(box.root, 'bin')}':/usr/bin:/bin sh '${repoScript(box)}' >> "$HOME/timeflow-backup.log" 2>&1 # timeflow-backup\n`
/** 예약(글자 그대로)을 두고 설치 스크립트를 돌린다. table이 undefined면 예약이 없는 계정이다. */
const install = (box, table, env) => {
  assert.ok(existsSync(join(box.root, 'bin/crontab')), '가짜 crontab이 없으면 돌리지 않는다')
  if (table !== undefined) writeFileSync(join(box.root, 'crontab'), table)
  const writes = () => box.log('cron-writes').split('\n').filter(Boolean).length, before = writes()
  const result = box.run('install-backup-cron.sh', [], env)
  assert.ok(!result.output.includes(WEBHOOK), '웹훅 주소를 출력하지 않는다')
  return { status: result.status, output: result.output, writes: writes() - before, table: box.log('crontab') }
}
/** 아무것도 쓰지 않고 1로 끝났는지 본다. */
const refused = (result, table) => assert.deepEqual([result.status, result.writes, result.table], [1, 0, table], result.output)

test('예약이 없으면 한 줄을 등록하고, 다시 실행해도 그대로다', shell, (t) => {
  for (const folder of ['', '한글 저장소']) {
    const box = sandbox(t, WATCHED, folder)
    const first = install(box)
    assert.deepEqual([first.status, first.writes, first.table], [0, 1, cronLine(box)], first.output)
    assert.ok(first.output.includes(cronLine(box)) && !first.output.includes(NO_ALERT), first.output)
    assert.equal(statSync(join(box.root, 'infra/deploy/backups')).mode & 0o777, 0o755)
    const second = install(box)
    assert.deepEqual([second.status, second.writes, second.table], [0, 0, cronLine(box)], second.output)
    assert.match(second.output, /이미 등록돼 있어요/)
  }
})

test('다른 예약은 글자까지 그대로 둔다', shell, (t) => {
  const others = `MAILTO=""\n# 매일  밤\t보고서\n5 1 * * *\techo  "50\\%"  \\n > /tmp/x\n\n#0 4 * * * sh scripts/deploy/backup.sh\n# 0 4 * * * ${GONE}\n0 4 * * * /usr/local/bin/other-backup.sh\n0 4 * * * cd /opt/x/scripts/deploy && ./other-backup.sh\n*/5 * * * * true`
  const box = sandbox(t, WATCHED), result = install(box, others)
  assert.deepEqual([result.status, result.writes, result.table], [0, 1, `${others}\n${cronLine(box)}`], result.output)
})

test('이 저장소의 백업 예약이 있으면 시각이 달라도 쓰지 않는다', shell, (t) => {
  for (const quote of ['"', "'", '']) {
    const box = sandbox(t, WATCHED), table = `30 2 * * 1 sh ${quote}${repoScript(box)}${quote}\n`
    const result = install(box, table)
    assert.deepEqual([result.status, result.writes, result.table], [0, 0, table], result.output)
  }
})

test('직접 적은 백업 예약이 있으면 보여 주고 바꾸지 않는다', shell, (t) => {
  const box = sandbox(t, WATCHED)
  const shapes = ['cd /opt/x && sh scripts/deploy/backup.sh', 'cd /opt/x/scripts && sh deploy/backup.sh', 'cd /opt/x/scripts/deploy && ./backup.sh',
    'cd "/opt/x/scripts/deploy"; sh backup.sh', `sh '${repoScript(box)}.old'`]
  for (const line of shapes.map((command) => `0 4 * * * ${command}`)) {
    // 없어진 저장소의 줄이 함께 있어도 교체하지 않는다
    const table = `15 3 * * 0 ${GONE}\n${line}\n`, result = install(box, table)
    refused(result, table)
    assert.ok(result.output.includes(line) && !result.output.includes('이미 등록'), result.output)
  }
})

test('없어진 저장소를 가리키는 줄은 앞 줄의 시각으로 하나만 남긴다', shell, (t) => {
  const box = sandbox(t, WATCHED), first = `15 3 * * 0 ${GONE}`, second = `@daily ${GONE.replace('timebar', 'other')}`
  const both = install(box, `1 1 * * * a\n${first}\n2 2 * * * b\n${second}\n3 3 * * * c\n`)
  assert.deepEqual([both.status, both.writes, both.table], [0, 1, `1 1 * * * a\n${cronLine(box, '15 3 * * 0')}2 2 * * * b\n3 3 * * * c\n`], both.output)
  assert.ok(both.output.includes(first) && both.output.includes(second), both.output)
  const daily = install(box, `${second}\n`)
  assert.deepEqual([daily.status, daily.writes, daily.table], [0, 1, cronLine(box, '@daily')], daily.output)
})

test('다른 저장소일 수 있는 태그 줄이 있으면 바꾸지 않는다', shell, (t) => {
  const box = sandbox(t, WATCHED), other = sandbox(t)
  for (const line of [cronLine(other), '0 4 * * * true # timeflow-backup\n']) {
    const table = `15 3 * * 0 ${GONE}\n${line}`, result = install(box, table)
    refused(result, table)
    assert.ok(result.output.includes(line), result.output)
  }
})

test('지금 예약을 읽지 못하면 아무것도 쓰지 않는다', shell, (t) => {
  const table = '1 1 * * * a\n', result = install(sandbox(t, WATCHED), table, { CRON_ERROR: 'not allowed' })
  refused(result, table)
  assert.match(result.output, /not allowed/)
})

test('감시나 웹훅이 꺼져 있으면 이미 등록된 때에도 알려 준다', shell, (t) => {
  for (const dotenv of [`COMPOSE_PROFILES=watchdog\nALERT_DISCORD_WEBHOOK_URL=${WEBHOOK}\n`, 'COMPOSE_PROFILES=watch\nALERT_DISCORD_WEBHOOK_URL=\n', 'COMPOSE_PROFILES=watch\nALERT_DISCORD_WEBHOOK_URL= # 아직 없음\n', 'MYSQL_PASSWORD=fake\n']) {
    const box = sandbox(t, dotenv)
    for (const writes of [1, 0]) {
      const result = install(box)
      assert.deepEqual([result.status, result.writes], [0, writes], result.output)
      assert.ok(result.output.includes(NO_ALERT), result.output)
    }
  }
})

test('준비되지 않은 저장소에서는 등록하지 않는다', shell, (t) => {
  refused(install(sandbox(t)), '')
  // cron이 다르게 읽는 글자가 경로에 있다
  for (const folder of ['50%', "it's"]) refused(install(sandbox(t, WATCHED, folder)), '')
  const box = sandbox(t, WATCHED)
  looseBackups(box.root)
  writeFileSync(join(box.root, 'bin/chmod'), `#!/bin/sh\n${CANNOT_NARROW}`)
  chmodSync(join(box.root, 'bin/chmod'), 0o755)
  refused(install(box), '')
  assert.equal(statSync(join(box.root, 'infra/deploy/backups')).mode & 0o777, 0o700)
})

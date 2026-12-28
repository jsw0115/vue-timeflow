// 관리자 입구(81번)의 배포 설정과 SSH 터널 스크립트를 가짜 ssh로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const shell = { skip: process.platform === 'win32' && 'sh 스크립트는 Windows에서 돌리지 않는다' }

test('compose는 81번을 127.0.0.1에만 열고 Caddy 설정에는 81이 없다', () => {
  const compose = read('infra/deploy/compose.yml')
  // 컨테이너의 81번으로 가는 게시는 이 한 줄뿐이다
  assert.deepEqual(compose.match(/^ *- .*:81"?$/gm), ['      - 127.0.0.1:${ADMIN_PORT:-8089}:81'])
  for (const file of ['infra/deploy/Caddyfile', 'infra/deploy/compose.https.yml']) assert.doesNotMatch(read(file), /\b81\b|ADMIN_PORT/, file)
  assert.match(read('infra/deploy/.env.example'), /^ADMIN_PORT=8089$/m)
})

test('이미지에 dist-admin이 들어간다', () => {
  const ignore = read('.dockerignore').split('\n')
  for (const line of ['!frontend/dist-admin/', '!frontend/dist-admin/**']) assert.ok(ignore.includes(line), line)
  const dockerfile = read('infra/deploy/Dockerfile.web')
  assert.match(dockerfile, /^COPY frontend\/dist-admin\/ \/usr\/share\/nginx\/admin\/$/m)
  assert.match(dockerfile, /^EXPOSE 80 81$/m)
  const [job] = read('.gitlab/ci/linux.yml').match(/^build_linux_web:\n(?: .*\n)+/m)
  assert.match(job, /^ +- npm run build:admin -- --base=\/$/m)
  assert.match(job, /^ +paths: \[frontend\/dist\/, frontend\/dist-admin\/\]$/m)
})

test('배포 허용 출처에 관리자 주소가 있다', () => {
  const [, origins] = read('infra/deploy/compose.yml').match(/^ +APP_CORS_ALLOWED_ORIGINS: (.+)$/m)
  for (const origin of ['http://localhost:${ADMIN_PORT:-8089}', 'http://127.0.0.1:${ADMIN_PORT:-8089}']) assert.ok(origins.split(',').includes(origin), origin)
})

/** 가짜 ssh를 PATH 앞에 두고 스크립트를 돌린다. 물려받은 ADMIN_* 값은 넘기지 않는다. */
function tunnel(t, env) {
  const fake = mkdtempSync(join(tmpdir(), 'tunnel-'))
  t.after(() => rmSync(fake, { recursive: true, force: true }))
  writeFileSync(join(fake, 'ssh'), '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$FAKE/args"\n')
  chmodSync(join(fake, 'ssh'), 0o755)
  const script = fileURLToPath(new URL('../../scripts/admin-tunnel.sh', import.meta.url))
  const result = spawnSync('sh', [script], { encoding: 'utf8', env: { PATH: `${fake}:${process.env.PATH}`, FAKE: fake, ...env } })
  const args = existsSync(join(fake, 'args')) ? readFileSync(join(fake, 'args'), 'utf8').trimEnd().split('\n') : null
  return { ...result, args }
}

test('admin-tunnel.sh는 ADMIN_SSH_TARGET이 없으면 안내와 함께 1로 끝난다', shell, (t) => {
  for (const env of [{}, { ADMIN_SSH_TARGET: '' }]) {
    const { status, stderr, args } = tunnel(t, env)
    assert.equal(status, 1)
    assert.match(stderr, /ADMIN_SSH_TARGET/)
    assert.equal(args, null, 'ssh를 부르지 않는다')
  }
})

test('admin-tunnel.sh는 ssh -N -L 127.0.0.1:{ADMIN_PORT}:127.0.0.1:{ADMIN_PORT} 대상을 실행한다', shell, (t) => {
  for (const [env, port] of [[{}, '8089'], [{ ADMIN_PORT: '' }, '8089'], [{ ADMIN_PORT: '9443' }, '9443']]) {
    const { status, stdout, args } = tunnel(t, { ADMIN_SSH_TARGET: 'operator@server.example', ...env })
    assert.equal(status, 0)
    assert.deepEqual(args, ['-N', '-o', 'ExitOnForwardFailure=yes', '-L', `127.0.0.1:${port}:127.0.0.1:${port}`, 'operator@server.example'])
    assert.match(stdout, new RegExp(`http://localhost:${port}`))
  }
})

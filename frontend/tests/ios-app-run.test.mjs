// iOS 앱이 최신 SDK에서 뜨고(Scene 수명주기) `npm run mobile:ios`가 실행 스크립트를 쓰는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const text = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')

test('Info.plist의 Scene 설정과 SceneDelegate 클래스가 짝이 맞는다', () => {
  assert.match(text('ios/App/App/Info.plist'), /<key>UISceneDelegateClassName<\/key>\s*<string>\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate<\/string>/)
  assert.match(text('ios/App/App/AppDelegate.swift'), /class SceneDelegate: UIResponder, UIWindowSceneDelegate/)
})

test('mobile:ios는 동기화한 뒤 실행 스크립트를 부른다', () => {
  assert.equal(JSON.parse(text('package.json')).scripts['mobile:ios'], 'npm run mobile:sync && sh scripts/run-ios.sh')
})

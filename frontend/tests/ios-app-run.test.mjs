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

test('Podfile, 프로젝트 4곳, 실행 스크립트가 같은 iOS 최소 버전을 쓴다', () => {
  const versions = (rel, pattern) => [...text(rel).matchAll(pattern)].map((m) => m[1])
  const podfile = versions('ios/App/Podfile', /^platform :ios, '([\d.]+)'/gm)
  const project = versions('ios/App/App.xcodeproj/project.pbxproj', /IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)
  // 실행 스크립트는 덮어쓰지 않는 것이 기본이다. 덮어쓴다면 같은 값이어야 한다
  const script = versions('scripts/run-ios.sh', /IPHONEOS_DEPLOYMENT_TARGET=([\d.]+)/g)
  assert.equal(podfile.length, 1)
  assert.equal(project.length, 4)
  assert.deepEqual([...new Set([...podfile, ...project, ...script])], ['15.0'])
  // Capacitor pod의 podspec은 14.0이다. post_install에서 지워야 pod 대상도 platform 값을 쓴다
  assert.match(text('ios/App/Podfile'), /^post_install do[\s\S]*build_settings\.delete\('IPHONEOS_DEPLOYMENT_TARGET'\)/m)
})

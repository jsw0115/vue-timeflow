// iOS 앱이 최신 SDK에서 뜨고(Scene 수명주기) `npm run mobile:ios`가 실행 스크립트를 쓰며 개인정보 매니페스트를 담는지 검사한다.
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

// @capacitor/filesystem의 README가 요구하는 항목이다. 프로젝트에 등록하지 않으면 파일이 있어도 .app에 들어가지 않는다
test('개인정보 매니페스트가 파일 시각 사용 사유를 밝히고 앱 리소스로 등록돼 있다', () => {
  const manifest = text('ios/App/App/PrivacyInfo.xcprivacy')
  const accessed = manifest.slice(manifest.indexOf('<key>NSPrivacyAccessedAPITypes</key>'))
  assert.deepEqual([...accessed.matchAll(/<string>([^<]+)<\/string>/g)].map((m) => m[1]), ['NSPrivacyAccessedAPICategoryFileTimestamp', 'C617.1'])
  // 수집 항목 이름은 Apple이 정한 값만 쓴다(PhotosorVideos의 소문자 or도 Apple 표기다). 추적에는 쓰지 않는다
  assert.match(manifest, /<key>NSPrivacyTracking<\/key>\s*<false\/>/)
  assert.deepEqual([...manifest.matchAll(/<key>NSPrivacyCollectedDataType<\/key>\s*<string>NSPrivacyCollectedDataType(\w+)<\/string>/g)].map((m) => m[1]),
    ['EmailAddress', 'PhoneNumber', 'UserID', 'Contacts', 'EmailsOrTextMessages', 'PhotosorVideos', 'OtherUserContent', 'CustomerSupport', 'OtherFinancialInfo'])
  assert.equal(manifest.match(/<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/g).length, 9)
  const project = text('ios/App/App.xcodeproj/project.pbxproj')
  const section = (name) => project.match(new RegExp(`/\\* Begin ${name} section \\*/[\\s\\S]*?/\\* End ${name} section \\*/`))[0]
  const file = section('PBXFileReference').match(/(\w+) \/\* PrivacyInfo\.xcprivacy \*\/ = \{[^}]*path = PrivacyInfo\.xcprivacy;/)?.[1]
  const build = section('PBXBuildFile').match(new RegExp(`(\\w+) [^\n]*isa = PBXBuildFile; fileRef = ${file} `))?.[1]
  assert.ok(file && build, 'project.pbxproj에 파일 참조와 빌드 파일이 없다')
  assert.match(section('PBXGroup'), new RegExp(`/\\* App \\*/ = \\{[^}]*\\s${file} `))
  assert.match(section('PBXResourcesBuildPhase'), new RegExp(`\\s${build} `))
})

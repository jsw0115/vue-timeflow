# 외부 라이브러리의 라이선스 목록(THIRD_PARTY_NOTICES.md)과 배포물에 넣는 원문(화면 frontend/public/licenses.txt, 서버 backend/licenses.txt)을 만들고 낡았는지 확인한다.
"""만들기: frontend에서 npm ci, backend에서 bootJar를 실행한 뒤 python scripts/docs/build_third_party_notices.py
확인: python scripts/docs/build_third_party_notices.py --check (빌드 없이 원본 파일의 해시만 비교)"""
import argparse
import hashlib
import io
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'THIRD_PARTY_NOTICES.md'
TEXTS = ROOT / 'frontend/public/licenses.txt'
SERVER_TEXTS = ROOT / 'backend/licenses.txt'
ION_LICENSE = ROOT / 'frontend/licenses/ionic-filesystem.txt'
KEYCHAIN_LICENSE = ROOT / 'frontend/licenses/keychain-swift.txt'
FONT = ROOT / 'frontend/src/assets/fonts/pretendard/LICENSE.txt'
LOCK = ROOT / 'frontend/package-lock.json'
GRADLE = ROOT / 'backend/build.gradle'
CACHE = Path(os.environ.get('GRADLE_USER_HOME', Path.home() / '.gradle')) / 'caches/modules-2/files-2.1'
NS = re.compile(r'\{.*?\}')


# Android 앱에 들어가는 네이티브 라이브러리. 2026-12-27에 releaseRuntimeClasspath와 POM에서 옮겼고 모두 Apache-2.0이다.
# Android 의존성을 바꾸면 frontend/android에서 ./gradlew :app:dependencies --configuration releaseRuntimeClasspath로 다시 확인한다.
# iOS의 KeychainSwift는 저장소의 21.0.0 태그에서 확인한 원문을 frontend/licenses에 두었다(IMP-107).
ANDROID_APACHE = [
    'androidx.activity:activity:1.11.0',
    'androidx.activity:activity-ktx:1.11.0',
    'androidx.annotation:annotation:1.8.1',
    'androidx.annotation:annotation-experimental:1.4.1',
    'androidx.annotation:annotation-jvm:1.8.1',
    'androidx.appcompat:appcompat:1.7.1',
    'androidx.appcompat:appcompat-resources:1.7.1',
    'androidx.arch.core:core-common:2.2.0',
    'androidx.arch.core:core-runtime:2.2.0',
    'androidx.collection:collection:1.4.2',
    'androidx.collection:collection-jvm:1.4.2',
    'androidx.concurrent:concurrent-futures:1.1.0',
    'androidx.coordinatorlayout:coordinatorlayout:1.3.0',
    'androidx.core:core:1.17.0',
    'androidx.core:core-ktx:1.17.0',
    'androidx.core:core-splashscreen:1.2.0',
    'androidx.core:core-viewtree:1.0.0',
    'androidx.cursoradapter:cursoradapter:1.0.0',
    'androidx.customview:customview:1.0.0',
    'androidx.drawerlayout:drawerlayout:1.0.0',
    'androidx.emoji2:emoji2:1.3.0',
    'androidx.emoji2:emoji2-views-helper:1.3.0',
    'androidx.fragment:fragment:1.8.9',
    'androidx.interpolator:interpolator:1.0.0',
    'androidx.lifecycle:lifecycle-common:2.6.2',
    'androidx.lifecycle:lifecycle-livedata:2.6.2',
    'androidx.lifecycle:lifecycle-livedata-core:2.6.2',
    'androidx.lifecycle:lifecycle-process:2.6.2',
    'androidx.lifecycle:lifecycle-runtime:2.6.2',
    'androidx.lifecycle:lifecycle-runtime-ktx:2.6.2',
    'androidx.lifecycle:lifecycle-viewmodel:2.6.2',
    'androidx.lifecycle:lifecycle-viewmodel-ktx:2.6.2',
    'androidx.lifecycle:lifecycle-viewmodel-savedstate:2.6.2',
    'androidx.loader:loader:1.0.0',
    'androidx.profileinstaller:profileinstaller:1.4.0',
    'androidx.resourceinspection:resourceinspection-annotation:1.0.1',
    'androidx.savedstate:savedstate:1.2.1',
    'androidx.savedstate:savedstate-ktx:1.2.1',
    'androidx.startup:startup-runtime:1.1.1',
    'androidx.tracing:tracing:1.2.0',
    'androidx.vectordrawable:vectordrawable:1.1.0',
    'androidx.vectordrawable:vectordrawable-animated:1.1.0',
    'androidx.versionedparcelable:versionedparcelable:1.1.1',
    'androidx.viewpager:viewpager:1.0.0',
    'androidx.webkit:webkit:1.14.0',
    'com.google.guava:listenablefuture:1.0',
    'org.apache.cordova:framework:14.0.1',
    'org.jetbrains:annotations:23.0.0',
    'org.jetbrains.kotlin:kotlin-stdlib:2.2.20',
    'org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2',
    'org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2',
    'org.jetbrains.kotlinx:kotlinx-coroutines-core-jvm:1.10.2',
    'org.jspecify:jspecify:1.0.0',
]
# 두 저장소가 배포한 태그(ion-android-filesystem 2.0.0, ion-ios-filesystem 2.0.1)의 LICENSE가 같다
ION = 'ionfilesystem-android 2.0.0, IONFilesystemLib 2.0.1 (MIT)'


def digest(path):
    # Windows 체크아웃의 줄바꿈이 달라도 같은 값이 되게 한다
    return hashlib.sha256(path.read_bytes().replace(b'\r\n', b'\n')).hexdigest()


def shipped():
    """화면 파일과 휴대폰 앱에 들어갈 수 있는 패키지의 경로. 명령줄 도구인 @capacitor/cli는 배포물에 들어가지 않는다."""
    packages = json.loads(LOCK.read_text(encoding='utf-8'))['packages']
    seen = set()

    def visit(name, parent):
        while True:
            key = f'{parent}/node_modules/{name}' if parent else f'node_modules/{name}'
            if key in packages or not parent:
                break
            parent = parent.rpartition('/node_modules/')[0]
        if key not in packages or key in seen:
            return
        seen.add(key)
        for child in packages[key].get('dependencies', {}):
            visit(child, key)

    for name in packages['']['dependencies']:
        if name != '@capacitor/cli':
            visit(name, '')
    return sorted((key.split('node_modules/')[-1], packages[key]['version'], packages[key].get('license', '확인 필요'), key) for key in seen)


def apache_text():
    """실행 JAR에 든 spring-core에서 Apache-2.0 표준 원문을 꺼낸다."""
    with zipfile.ZipFile(boot_jar()) as archive:
        path = next(name for name in archive.namelist() if '/spring-core-' in name)
        with zipfile.ZipFile(io.BytesIO(archive.read(path))) as jar:
            text = jar.read('META-INF/LICENSE').decode('utf-8').replace('\r\n', '\n').strip('\n')
    end = 'END OF TERMS AND CONDITIONS'
    return text[:text.index(end) + len(end)]


def license_texts():
    """같은 원문은 한 번만 싣고 그 원문을 쓰는 패키지를 모두 적는다."""
    groups = {}
    for name, version, license, key in shipped():
        folder = ROOT / 'frontend' / key
        if not folder.is_dir():
            sys.exit('frontend에서 npm ci를 먼저 실행하세요.')
        files = sorted(path for path in folder.iterdir() if path.is_file() and re.match(r'(licen[cs]e|notice|copying)', path.name, re.I))
        text = '\n\n'.join(path.read_text(encoding='utf-8').replace('\r\n', '\n').strip() for path in files)
        groups.setdefault(text or f'패키지에 원문 파일이 없다. 패키지가 적은 라이선스: {license}', []).append(f'{name} {version} ({license})')
    groups[FONT.read_text(encoding='utf-8').strip()] = ['Pretendard 1.3.9 (SIL Open Font License 1.1)']
    groups.setdefault(ION_LICENSE.read_text(encoding='utf-8').strip(), []).append(ION)
    groups.setdefault(KEYCHAIN_LICENSE.read_text(encoding='utf-8').strip(), []).append('KeychainSwift 21.0.0 (MIT)')
    groups.setdefault(apache_text(), []).append('Android 앱의 네이티브 라이브러리 (Apache-2.0)\n' + '\n'.join(ANDROID_APACHE))
    line = '=' * 32
    parts = [f'Timebar Diary 웹·앱에 들어 있는 외부 소프트웨어와 글꼴의 라이선스 원문\nThird-party software and font licenses included in Timebar Diary\n\npackage-lock.json {digest(LOCK)}']
    parts += ['\n'.join(names) + '\n\n' + text for text, names in sorted(groups.items(), key=lambda item: item[1][0].lower())]
    return f'\n\n{line}\n'.join(parts) + '\n'


def web_rows():
    packages = json.loads(LOCK.read_text(encoding='utf-8'))['packages']
    rows = {(key.split('node_modules/')[-1], item['version'], item.get('license', '확인 필요'))
            for key, item in packages.items() if key and not item.get('dev')}
    electron = packages['node_modules/electron']
    rows.add(('electron', electron['version'], electron.get('license', '확인 필요')))
    return sorted(rows)


def pom_licenses(group, artifact, version, depth=0):
    """POM에 라이선스가 없으면 부모 POM을 따라 올라간다."""
    found = next(iter((CACHE / group / artifact / version).glob('*/*.pom')), None)
    if found is None or depth > 5:
        return []
    root = ET.fromstring(found.read_bytes())
    for node in root.iter():
        node.tag = NS.sub('', node.tag)
    names = [(item.findtext('name') or '').strip() for item in root.findall('licenses/license')]
    if names:
        return names
    parent = root.find('parent')
    if parent is None:
        return []
    return pom_licenses(*(parent.findtext(key).strip() for key in ('groupId', 'artifactId', 'version')), depth + 1)


def boot_jar():
    jars = sorted((ROOT / 'backend/build/libs').glob('timeflow-api-*.jar'))
    if not jars:
        sys.exit('backend에서 gradlew bootJar를 먼저 실행하세요.')
    return jars[-1]


def server_rows():
    with zipfile.ZipFile(boot_jar()) as archive:
        names = [Path(name).name for name in archive.namelist() if name.startswith('BOOT-INF/lib/') and name.endswith('.jar')]
    known = {path.name: path.parts[-5:-2] for path in CACHE.glob('*/*/*/*/*.jar')}
    rows = []
    for name in names:
        if name not in known:
            # spring-boot-jarmode-tools는 빌드 플러그인이 넣어 Gradle 캐시에 POM이 없다. JAR 안 LICENSE.txt가 Apache 2.0이다
            boot = re.fullmatch(r'(spring-boot-jarmode-tools)-(.+)\.jar', name)
            rows.append((f'org.springframework.boot:{boot[1]}', boot[2], 'Apache License, Version 2.0') if boot else (name, '', '확인 필요'))
            continue
        group, artifact, version = known[name]
        rows.append((f'{group}:{artifact}', version, ' 또는 '.join(pom_licenses(group, artifact, version)) or '확인 필요'))
    return sorted(rows)


PERMISSION = """Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so"""
AS_IS = """THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE."""
MIT = f"""{PERMISSION}, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

{AS_IS}"""
BSD3 = """Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
this list of conditions and the following disclaimer in the documentation
and/or other materials provided with the distribution.

3. Neither the name of copyright holder nor the names of its contributors may
be used to endorse or promote products derived from this software without
specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE."""
# JAR에 원문이 없고 저작권 표시까지 필요한 것. 저작권 표시는 Maven Central의 소스 JAR에서 옮겼다(2026-12-27)
OWN_TEXTS = {
    'antlr4-runtime': f'Copyright (c) 2012-2017 The ANTLR Project. All rights reserved.\n\n{BSD3}',
    'redis-authx-core': f'Copyright 2024, Redis Ltd. and Contributors\nAll rights reserved.\n\nMIT License\n\n{MIT}',
    'webjars-locator-lite': f'James Ward (POM의 개발자. JAR과 소스 JAR에 저작권 표시가 없다)\n\nMIT License\n\n{MIT}',
    'reactive-streams': f'Licensed under MIT No Attribution (SPDX: MIT-0)\n\n{PERMISSION}.\n\n{AS_IS}',
    'LatencyUtils': 'Public Domain, per Creative Commons CC0\nhttp://creativecommons.org/publicdomain/zero/1.0/',
    'mariadb-java-client': 'Copyright (c) 2012-2014 Monty Program Ab\nCopyright (c) 2015-2026 MariaDB plc\nSPDX-License-Identifier: LGPL-2.1-or-later\n원문은 아래 "GNU Lesser General Public License 2.1"에 있다.',
}


def server_texts(rows):
    """서버 JAR마다 든 라이선스·고지 원문을 모은다. JAR에 원문이 없으면 POM에 적힌 라이선스의 표준 원문을 붙인다."""
    wanted = re.compile(r'(licen[sc]e|notice|copying)[^/]*$', re.I)
    groups, bare, lgpl, apache, edl = {}, [], '', apache_text(), ''
    with zipfile.ZipFile(boot_jar()) as archive:
        for path in archive.namelist():
            if not (path.startswith('BOOT-INF/lib/') and path.endswith('.jar')):
                continue
            base, found = Path(path).stem, False
            with zipfile.ZipFile(io.BytesIO(archive.read(path))) as jar:
                for name in jar.namelist():
                    if name.endswith(('/', '.class')) or not wanted.search(name):
                        continue
                    text = jar.read(name).decode('utf-8', 'replace').replace('\r\n', '\n').strip('\n').rstrip()
                    groups.setdefault(text, []).append(f'{base} ({name})')
                    found = found or 'notice' not in name.lower()
                    if base.startswith('mysql-connector-j'):
                        lgpl = text[text.index('                  GNU LESSER GENERAL PUBLIC LICENSE'):]
                        lgpl = lgpl[:lgpl.index('END OF TERMS AND CONDITIONS') + 27]
                    if base.startswith('jaxb-core-') and 'Neither the name of the Eclipse Foundation' in text:
                        edl = text
            if not found:
                bare.append(base)
    assert lgpl and apache and edl, '표준 원문을 찾지 못했다'
    licenses = {f"{name.split(':')[-1]}-{version}": license for name, version, license in rows}
    for base in bare:
        own = next((text for key, text in OWN_TEXTS.items() if base.startswith(key + '-')), None)
        license = licenses.get(base) or next(value for key, value in licenses.items() if base.startswith(key))
        if own is None:
            own = apache if 'apache' in license.lower() else edl if 'Eclipse Distribution' in license else sys.exit(f'{base}({license})의 원문을 OWN_TEXTS에 더하세요.')
        groups.setdefault(own, []).append(f'{base} (JAR에 원문 없음. POM: {license})')
    groups[lgpl] = ['GNU Lesser General Public License 2.1 (mariadb-java-client)']
    line = '=' * 32
    parts = [f'Timebar Diary 서버(API)에 들어 있는 외부 소프트웨어의 라이선스 원문과 고지\nThird-party software licenses included in the Timebar Diary API server\n\n고치지 않고 그대로 쓴다. GPL·LGPL·EPL 라이브러리의 소스는 Maven Central에서 같은 이름과 판의 -sources.jar로 받을 수 있다.\nAll libraries are unmodified. Source code for the GPL, LGPL and EPL libraries is available from Maven Central (https://repo1.maven.org/maven2) as the -sources.jar of the same name and version.\n\nbuild.gradle {digest(GRADLE)}']
    parts += ['\n'.join(names) + '\n\n' + text for text, names in sorted(groups.items(), key=lambda item: item[1][0].lower())]
    return f'\n\n{line}\n'.join(parts) + '\n'


def table(rows):
    lines = ['| 이름 | 버전 | 라이선스 |', '| --- | --- | --- |']
    return '\n'.join(lines + [f'| {name} | {version} | {license} |' for name, version, license in rows])


def render(server):
    web = web_rows()
    return f'''# 외부 라이브러리와 자료의 라이선스 고지

`scripts/docs/build_third_party_notices.py`가 만든 파일이다. 직접 고치지 않는다. 이름·버전·라이선스 이름은 각 패키지가 스스로 적은 값(`package-lock.json`, Maven POM)을 옮긴 것이며 법률 검토 결과가 아니다.

원본 해시: package-lock.json `{digest(LOCK)}`, build.gradle `{digest(GRADLE)}`

## 글꼴과 자료

| 이름 | 쓰는 곳 | 라이선스 |
| --- | --- | --- |
| Pretendard 1.3.9 | 화면 글꼴. 원본 파일을 `frontend/src/assets/fonts/pretendard`에 넣어 함께 배포한다 | [SIL Open Font License 1.1](frontend/src/assets/fonts/pretendard/LICENSE.txt) |
| 공휴일 자료 | 서버에 넣은 2025~2027년 목록 | [고지 원문](backend/src/main/resources/holidays/NOTICE.txt) |

## 웹·앱 라이브러리 {len(web)}개

운영 의존성 전체와 데스크톱 앱에 넣는 Electron이다. Capacitor 명령줄 도구가 쓰는 라이브러리도 들어 있어 실제 화면 파일에 포함하는 것보다 많다. 화면과 앱에 들어가는 것의 라이선스 원문은 `frontend/public/licenses.txt`에 모아 함께 배포한다.

{table(web)}

## Android 앱의 네이티브 라이브러리 {len(ANDROID_APACHE)}개

모두 Apache-2.0이다. 이 밖에 Android의 `ionfilesystem-android` 2.0.0과 iOS의 `IONFilesystemLib` 2.0.1은 [MIT](frontend/licenses/ionic-filesystem.txt)다. iOS의 `KeychainSwift` 21.0.0도 [MIT](frontend/licenses/keychain-swift.txt)다.

{chr(10).join('- ' + name for name in ANDROID_APACHE)}

## 서버 라이브러리 {len(server)}개

실행 파일(`timeflow-api-*.jar`)에 들어 있는 JAR 전체다. "또는"은 받는 쪽이 하나를 고를 수 있거나 POM에 여러 라이선스를 적은 경우다. 원문과 고지는 `backend/licenses.txt`에 모아 API 이미지의 `/app/licenses`에 넣는다.

{table(server)}
'''


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    if parser.parse_args().check:
        text = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
        if digest(LOCK) not in text or digest(GRADLE) not in text:
            sys.exit('의존성 파일이 바뀌었습니다. THIRD_PARTY_NOTICES.md를 다시 만드세요.')
        if digest(LOCK) not in (TEXTS.read_text(encoding='utf-8') if TEXTS.exists() else ''):
            sys.exit('의존성 파일이 바뀌었습니다. frontend/public/licenses.txt를 다시 만드세요.')
        if digest(GRADLE) not in (SERVER_TEXTS.read_text(encoding='utf-8') if SERVER_TEXTS.exists() else ''):
            sys.exit('의존성 파일이 바뀌었습니다. backend/licenses.txt를 다시 만드세요.')
        print('라이선스 고지의 원본 해시 일치.')
        return
    server = server_rows()
    OUT.write_text(render(server), encoding='utf-8', newline='\n')
    SERVER_TEXTS.write_text(server_texts(server), encoding='utf-8', newline='\n')
    TEXTS.write_text(license_texts(), encoding='utf-8', newline='\n')
    print('THIRD_PARTY_NOTICES.md, frontend/public/licenses.txt, backend/licenses.txt 생성')


if __name__ == '__main__':
    main()

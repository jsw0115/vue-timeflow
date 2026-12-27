# 웹·앱·서버에 포함하는 외부 라이브러리의 라이선스 고지(THIRD_PARTY_NOTICES.md)를 만들고 낡았는지 확인한다.
"""만들기: backend에서 bootJar를 실행한 뒤 python scripts/docs/build_third_party_notices.py
확인: python scripts/docs/build_third_party_notices.py --check (빌드 없이 원본 파일의 해시만 비교)"""
import argparse
import hashlib
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'THIRD_PARTY_NOTICES.md'
LOCK = ROOT / 'frontend/package-lock.json'
GRADLE = ROOT / 'backend/build.gradle'
CACHE = Path(os.environ.get('GRADLE_USER_HOME', Path.home() / '.gradle')) / 'caches/modules-2/files-2.1'
NS = re.compile(r'\{.*?\}')


def digest(path):
    # Windows 체크아웃의 줄바꿈이 달라도 같은 값이 되게 한다
    return hashlib.sha256(path.read_bytes().replace(b'\r\n', b'\n')).hexdigest()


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


def server_rows():
    jars = sorted((ROOT / 'backend/build/libs').glob('timeflow-api-*.jar'))
    if not jars:
        sys.exit('backend에서 gradlew bootJar를 먼저 실행하세요.')
    with zipfile.ZipFile(jars[-1]) as archive:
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


def table(rows):
    lines = ['| 이름 | 버전 | 라이선스 |', '| --- | --- | --- |']
    return '\n'.join(lines + [f'| {name} | {version} | {license} |' for name, version, license in rows])


def render():
    web, server = web_rows(), server_rows()
    return f'''# 외부 라이브러리와 자료의 라이선스 고지

`scripts/docs/build_third_party_notices.py`가 만든 파일이다. 직접 고치지 않는다. 이름·버전·라이선스 이름은 각 패키지가 스스로 적은 값(`package-lock.json`, Maven POM)을 옮긴 것이며 법률 검토 결과가 아니다.

원본 해시: package-lock.json `{digest(LOCK)}`, build.gradle `{digest(GRADLE)}`

## 글꼴과 자료

| 이름 | 쓰는 곳 | 라이선스 |
| --- | --- | --- |
| Pretendard 1.3.9 | 화면 글꼴. `frontend/src/styles.css`가 cdn.jsdelivr.net에서 불러온다 | SIL Open Font License 1.1 |
| 공휴일 자료 | 서버에 넣은 2025~2027년 목록 | [고지 원문](backend/src/main/resources/holidays/NOTICE.txt) |

## 웹·앱 라이브러리 {len(web)}개

운영 의존성 전체와 데스크톱 앱에 넣는 Electron이다. Capacitor 명령줄 도구가 쓰는 라이브러리도 들어 있어 실제 화면 파일에 포함하는 것보다 많다.

{table(web)}

## 서버 라이브러리 {len(server)}개

실행 파일(`timeflow-api-*.jar`)에 들어 있는 JAR 전체다. "또는"은 받는 쪽이 하나를 고를 수 있거나 POM에 여러 라이선스를 적은 경우다.

{table(server)}
'''


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    if parser.parse_args().check:
        text = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
        if digest(LOCK) not in text or digest(GRADLE) not in text:
            sys.exit('의존성 파일이 바뀌었습니다. THIRD_PARTY_NOTICES.md를 다시 만드세요.')
        print('라이선스 고지의 원본 해시 일치.')
        return
    OUT.write_text(render(), encoding='utf-8', newline='\n')
    print(f'{OUT.name} 생성')


if __name__ == '__main__':
    main()

#!/bin/sh
# 동기화한 iOS 앱을 빌드해 시뮬레이터에 설치·실행한다. Xcode 27에는 Simulator.app이 없어 `cap run ios`가 실패한다.
# 사용: npm run mobile:ios            (켜져 있는 iPhone, 없으면 목록의 마지막 iPhone)
#       npm run mobile:ios -- <UDID>  (지정한 시뮬레이터)
set -eu
cd "$(dirname "$0")/.."

pick() { xcrun simctl list devices "$1" | grep -E '^ +iPhone' | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}'; }
udid=${1:-$(pick booted | head -1)}
[ -n "$udid" ] || udid=$(pick available | tail -1)
[ -n "$udid" ] || { echo "iPhone 시뮬레이터가 없습니다." >&2; exit 1; }

xcrun simctl bootstatus "$udid" -b >/dev/null
xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Debug -destination "id=$udid" \
  -derivedDataPath ios/DerivedData -quiet build
xcrun simctl install "$udid" ios/DerivedData/Build/Products/Debug-iphonesimulator/App.app
open "$(xcode-select -p)/../Applications/DeviceHub.app" 2>/dev/null || open -a Simulator
xcrun simctl launch --terminate-running-process "$udid" kr.timeflow.app

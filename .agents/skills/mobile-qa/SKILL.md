---
name: mobile-qa
description: Prepare and verify the Timebar Diary Capacitor app on iOS Simulator and Android Emulator, including build, sync, and UI QA.
---

# Mobile QA

1. Read `PROJECT_CONTEXT.md`, `MOBILE_DEVELOPMENT.md`, and the current `frontend/package.json` and `frontend/capacitor.config.ts`.
2. Confirm Node/npm, Xcode and simulator devices, Java, Android SDK tools, and Maestro. Record unavailable tools without assuming installation.
3. Use the existing npm package manager and Capacitor 7 projects. Do not reinitialize or replace `frontend/ios` or `frontend/android`.
4. From `frontend/`, run `npm run build:web`, then `npx cap sync`. If sync fails on CocoaPods, record the error and run `npx cap sync android` separately to assess Android.
5. Run `npm run mobile:ios` or `npm run mobile:android` only when the matching simulator/emulator and SDK are available.
6. Inspect current Vue screens before writing Maestro flows. Never invent selectors, store credentials, or use production accounts/data. Maestro and Playwright flows are not configured until verified in the repository.
7. Check available phone/tablet viewports for clipping, horizontal scrolling, safe area, keyboard, forms, modal, scroll, and back navigation. Report exact viewports and states checked.
8. Inspect failure logs and screenshots, distinguish app defects from test/environment errors, make the smallest scoped source fix, and rebuild/retest.
9. Record every check as PASS, FAIL, REVIEW, NOT_RUN, or N/A with the command and evidence. Do not claim simulator execution without observing the app launch.
10. Update `MOBILE_DEVELOPMENT.md` and the task record with current environment, exact commands, unresolved blockers, and the next useful command.

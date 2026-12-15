// 경력 프로젝트·포트폴리오·이력서 저장소. 로그인하면 계정의 서버 기록을 쓰고, 로그아웃이면 화면 예시만 보인다(PR-07 7단계).
import { ref } from 'vue'
import { createFeatureStore } from '../features/records/featureStore.mjs'
import { careerKind, portfolioBundleKind, portfolioKind } from '../features/records/featureKinds.mjs'
import { createCoverLetterStore, createResumeStore } from '../features/records/resumeStore.mjs'
import { createBundleEditor } from '../features/career/portfolioBundles.mjs'
import { createPortfolioAttachmentStore } from '../features/career/portfolioAttachmentStore.mjs'
import { portfolioAttachmentClient } from '../features/career/portfolioAttachmentClient.js'
import { session } from '../features/auth/session.js'

// 로그아웃 상태의 경력 화면은 원래 화면 메모리의 예시이고 브라우저에도 저장하지 않는다. 그래서 옮길 로컬 자료가 없다
export const careerStore = createFeatureStore({ local: ref([]), ...careerKind })
export const portfolioStore = createFeatureStore({ local: ref([]), ...portfolioKind })
// 목적별 묶음(PR-26)은 로그인 상태에만 있다
export const bundleStore = createFeatureStore({ local: ref([]), ...portfolioBundleKind })
export const bundleEditor = createBundleEditor({
  store: bundleStore, items: () => portfolioStore.list.value, owner: () => session.userId,
  ready: () => portfolioStore.state.loaded && bundleStore.state.loaded,
})
// 포트폴리오 항목 첨부(PR-26 ②)는 로그인 상태에만 있다. 항목 줄의 건수와 수정 창 패널이 한 목록을 함께 쓴다
export const portfolioAttachmentStore = createPortfolioAttachmentStore({ client: portfolioAttachmentClient, owner: () => session.userId })
export const resumeStore = createResumeStore()
// 자기소개서(PR-25 Q-41). 이력서처럼 계정에 하나다
export const coverLetterStore = createCoverLetterStore()

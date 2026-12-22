// 플래너 회고. 로그인하면 계정의 서버 기록, 로그아웃이면 이 브라우저의 목록이다(IMP-045).
import { localCollection } from './localCollection'
import { createReviewStore } from '../features/records/reviewStore.mjs'

export const reviewStore = createReviewStore({ local: localCollection('planner-reviews', []) })
export const plannerReviews = reviewStore.list

// 포트폴리오 첨부 화면이 쓰는 서버 클라이언트. 내 첨부는 로그인 토큰을 붙이는 apiRequest·authorizedFetch로, 공개 내려받기는 토큰 없이 부른다(PR-26 ②).
import { apiRequest } from '../auth/apiRequest.js'
import { authorizedFetch } from '../auth/session.js'
import { createPortfolioAttachmentClient } from './portfolioAttachments.mjs'

export const portfolioAttachmentClient = createPortfolioAttachmentClient({ request: apiRequest, fetcher: authorizedFetch })

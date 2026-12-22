// 이벤트 스트림만 받겠다고 한 요청에도 채팅 창 한도·만료 토큰 오류가 제 상태 코드와 JSON 안내로 나가는지 검증한다(IMP-042).
package kr.timebar.diary.chat.api;

import kr.timebar.diary.chat.infrastructure.redis.ChatEventHub;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ChatStreamErrorTest {
    private final ChatEventHub hub = mock(ChatEventHub.class);
    private JwtTokenProvider tokens;
    private MockMvc mvc;

    @BeforeEach void setUp() {
        var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
        tokens = new JwtTokenProvider(properties);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(new AuthUserPrincipal("me", "me@example.test", "USER"), null, List.of()));
        mvc = MockMvcBuilders.standaloneSetup(new ChatController(null, null, hub, tokens, null)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private ResultActions connect(RuntimeException failure) throws Exception {
        when(hub.connect(eq("me"), any())).thenThrow(failure);
        return mvc.perform(get("/api/chat/events").accept(MediaType.TEXT_EVENT_STREAM).header("Authorization", "Bearer " + tokens.createAccessToken("me", "me@example.test", "USER", 0)));
    }

    @Test void tooManyWindowsIs429WithReason() throws Exception {
        connect(new ApiException(ErrorCode.RATE_LIMITED, "열린 채팅 창이 너무 많습니다."))
                .andExpect(status().isTooManyRequests()).andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.success").value(false)).andExpect(jsonPath("$.message").value("열린 채팅 창이 너무 많습니다."));
    }

    @Test void expiredTokenStays401() throws Exception {
        connect(new ApiException(ErrorCode.TOKEN_EXPIRED)).andExpect(status().isUnauthorized());
    }

    @Test void unexpectedFailureIs500NotAnAuthenticationError() throws Exception {
        connect(new IllegalStateException("redis down")).andExpect(status().isInternalServerError()).andExpect(jsonPath("$.message").value("서버 오류가 발생했습니다."));
    }
}

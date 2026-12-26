// 요청 번호가 프록시 값이나 새 값으로 붙고, 재전송에도 같고, 끝나면 지워지는지 검사한다.
package kr.timebar.diary.config;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.util.WebUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RequestIdFilterTest {
    private static final String PROXY_ID = "0123456789abcdef0123456789abcdef";

    private final RequestIdFilter filter = new RequestIdFilter();

    @Test
    void keepsTheProxyId() throws Exception {
        var request = new MockHttpServletRequest();
        request.addHeader("X-Request-ID", PROXY_ID);
        var response = new MockHttpServletResponse();

        assertEquals(PROXY_ID, idSeenByTheChain(request, response));
        assertTrue(response.getHeaderNames().isEmpty());
    }

    @Test
    void replacesAnyOtherValue() throws Exception {
        for (String value : new String[]{null, PROXY_ID.substring(1), PROXY_ID.toUpperCase(), PROXY_ID + "\n", "a\n" + PROXY_ID.substring(2)}) {
            var request = new MockHttpServletRequest();
            if (value != null) request.addHeader("X-Request-ID", value);

            String id = idSeenByTheChain(request, new MockHttpServletResponse());

            assertTrue(id.matches("[0-9a-f]{32}"), () -> "not a request id: " + id);
            assertNotEquals(value, id);
        }
    }

    @Test
    void asyncAndErrorDispatchesKeepTheSameId() throws Exception {
        var request = new MockHttpServletRequest();
        String first = idSeenByTheChain(request, new MockHttpServletResponse());

        request.setDispatcherType(DispatcherType.ASYNC);
        assertEquals(first, idSeenByTheChain(request, new MockHttpServletResponse()));

        // OncePerRequestFilter는 오류 재전송을 이 속성으로 알아본다
        request.setDispatcherType(DispatcherType.ERROR);
        request.setAttribute(WebUtils.ERROR_REQUEST_URI_ATTRIBUTE, "/api/x");
        assertEquals(first, idSeenByTheChain(request, new MockHttpServletResponse()));
    }

    @Test
    void clearsTheIdEvenWhenTheRequestFails() {
        FilterChain failing = (req, res) -> { throw new ServletException("boom"); };

        assertThrows(ServletException.class,
                () -> filter.doFilter(new MockHttpServletRequest(), new MockHttpServletResponse(), failing));
        assertNull(MDC.get("requestId"));
    }

    private String idSeenByTheChain(MockHttpServletRequest request, MockHttpServletResponse response) throws ServletException, IOException {
        List<String> seen = new ArrayList<>();
        filter.doFilter(request, response, (req, res) -> seen.add(MDC.get("requestId")));
        assertEquals(1, seen.size());
        assertNull(MDC.get("requestId"));
        return seen.get(0);
    }
}

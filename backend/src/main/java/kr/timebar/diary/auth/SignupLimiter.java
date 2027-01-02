// 같은 접속 주소에서 몰아 보내는 요청을 10분에 정한 횟수까지만 받는다. 가입(IMP-096)·비밀번호 재설정(DEC-346)·로그인 실패가 따로 하나씩 둔다.
package kr.timebar.diary.auth;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import java.util.function.LongSupplier;

/**
 * 학교·회사처럼 여러 사람이 한 주소로 나오는 곳에서도 함께 가입할 수 있게 넉넉히 둔다.
 * 서버 한 대의 메모리에만 두고 저장하지 않는다. 여러 대로 늘리면 공유 저장소로 옮겨야 한다.
 */
@Component
public class SignupLimiter {
    static final int MAX_PER_WINDOW = 20;
    static final long WINDOW_MS = 600_000;
    private final LongSupplier clock;
    private final int max;
    private final String message;
    private final Map<String, Deque<Long>> tries = new HashMap<>();
    private long sweepAt;

    @Autowired
    public SignupLimiter() { this(System::currentTimeMillis); }

    SignupLimiter(LongSupplier clock) { this(clock, MAX_PER_WINDOW, "가입 요청이 너무 많았어요. 10분 뒤에 다시 해 주세요."); }

    /** 가입과 따로 세는 다른 요청의 제한. max는 10분에 받는 횟수, message는 넘었을 때 보일 말이다. */
    public SignupLimiter(int max, String message) { this(System::currentTimeMillis, max, message); }

    private SignupLimiter(LongSupplier clock, int max, String message) { this.clock = clock; this.max = max; this.message = message; }

    public synchronized void check(String address) {
        long now = clock.getAsLong();
        // 다시 오지 않는 주소가 쌓이지 않게 한 구간에 한 번 비운다
        if (now >= sweepAt) {
            tries.values().removeIf(recent -> now - recent.peekLast() >= WINDOW_MS);
            sweepAt = now + WINDOW_MS;
        }
        String key = network(address);
        Deque<Long> recent = tries.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        while (!recent.isEmpty() && now - recent.peekFirst() >= WINDOW_MS) recent.pollFirst();
        // 거절한 시도는 세지 않아, 계속 눌러도 기다리는 시간이 늘지 않는다
        if (recent.size() >= max) throw new ApiException(ErrorCode.RATE_LIMITED, message);
        recent.addLast(now);
    }

    /** 방금 센 한 번을 뺀다. 실패만 셀 때, 함께 온 요청도 빠지지 않게 먼저 세고 성공하면 부른다. */
    synchronized void forget(String address) {
        tries.computeIfPresent(network(address), (key, recent) -> { recent.pollLast(); return recent.isEmpty() ? null : recent; });
    }

    synchronized int remembered() { return tries.size(); }

    /** IPv6는 한 사람이 주소를 수없이 바꿀 수 있어 앞 64비트(한 망)로 센다. */
    private static String network(String address) {
        if (address == null || address.indexOf(':') < 0) return String.valueOf(address);
        try {
            byte[] bytes = InetAddress.getByName(address).getAddress();
            return bytes.length == 16 ? HexFormat.of().formatHex(Arrays.copyOf(bytes, 8)) : address;
        } catch (UnknownHostException e) {
            return address;
        }
    }
}

// 로그인한 사람의 신고(커뮤니티 글·댓글, 이용자, 채팅, 선배)를 한 함수로 받아 중복과 하루 한도를 확인하고 저장한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.TreeSet;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

@Service
public class ReportIntake {
    private static final int LIMIT = 20;
    /** feature_record.created_at과 초까지 견줄 UTC 시각 글자. 저장된 값은 소수 자리가 있거나 없다. */
    static final DateTimeFormatter TEXT = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss");
    private final JdbcTemplate jdbc;

    public ReportIntake(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    /**
     * 같은 계정의 신고를 계정 행으로 한 줄로 세운 뒤 중복(409, duplicate 문구), 최근 24시간 20건(429)을 차례로 보고 저장한다.
     * filed는 같은 대상을 이미 신고했는지, save는 저장이다. 둘 다 이 트랜잭션 안에서 부른다.
     * author는 대상을 쓴 계정이고 없으면 빈 글자다. 글을 함께 저장하는 save는 여기서 글을 다시 읽는다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public <T> T file(String reporter, String author, String duplicate, BooleanSupplier filed, Supplier<T> save) {
        lock(reporter, author);
        if (filed.getAsBoolean()) throw new ApiException(ErrorCode.CONFLICT, duplicate);
        if (recent(reporter) >= LIMIT) throw new ApiException(ErrorCode.RATE_LIMITED, "신고는 하루 20건까지 할 수 있어요. 급하면 문의로 알려 주세요.");
        return save.get();
    }

    /** 신고한 사람과 글쓴이의 계정 행을 다른 처리와 같은 ID 순서로 잠근다. 글쓴이의 자료를 지우는 일과 접수가 차례로 끝난다. */
    public void lock(String reporter, String author) {
        for (String id : new TreeSet<>(List.of(reporter, author))) if (!id.isEmpty()) jdbc.queryForList("SELECT id FROM users WHERE id = ? FOR UPDATE", String.class, id);
    }

    private long recent(String reporter) {
        LocalDateTime since = LocalDateTime.ofInstant(Instant.now().minus(Duration.ofHours(24)), ZoneOffset.UTC).truncatedTo(ChronoUnit.SECONDS);
        return jdbc.queryForObject("SELECT (SELECT COUNT(*) FROM feature_record WHERE owner_id = ? AND kind = 'MODERATION' AND created_at >= ?)"
            + " + (SELECT COUNT(*) FROM mentor_report WHERE reporter_id = ? AND created_at >= ?)", Long.class, reporter, TEXT.format(since), reporter, since);
    }
}

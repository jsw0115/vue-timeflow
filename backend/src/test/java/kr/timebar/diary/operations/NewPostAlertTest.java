// 새 글 개수 알림이 개수만 보내고, 성공한 뒤에만 기준 시각을 옮기며, 주소를 로그에 남기지 않는지 H2에서 확인한다(§6-2).
package kr.timebar.diary.operations;

import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.LoggerContext;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Property;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.net.URI;
import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class NewPostAlertTest {
    private static final String WEBHOOK = "https://discord.invalid/api/webhooks/1/secret-token";
    @Autowired FeatureStore store;
    @Autowired JdbcTemplate jdbc;
    final List<String> sent = new ArrayList<>();
    Instant now = Instant.parse("2027-01-02T00:10:00.700Z");
    int status = 204;

    @BeforeEach void setup() {
        for (String table : List.of("feature_record", "mentor_post")) jdbc.update("DELETE FROM " + table);
    }

    private NewPostAlert alert(String url) {
        var clock = new Clock() {
            @Override public ZoneId getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(ZoneId zone) { return this; }
            @Override public Instant instant() { return now; }
        };
        return new NewPostAlert(store, jdbc, url, (URI target, String body) -> {
            assertEquals(WEBHOOK, target.toString());
            sent.add(body);
            return status;
        }, clock);
    }
    private String since() {
        return store.optional(FeatureStore.SYSTEM, FeatureType.SETTING, "new-post-alert").map(row -> row.get("since").toString()).orElse(null);
    }
    private void communityPost(String at) {
        String id = store.create("community", FeatureType.POST, Map.of("title", "비밀 제목", "body", "비밀 본문")).get("id").toString();
        jdbc.update("UPDATE feature_record SET created_at=? WHERE record_id=?", at, id);
    }
    private void mentorPost(String at, String state) {
        jdbc.update("INSERT INTO mentor_post(id,kind,author_id,anonymous,title,body,topic,job_group,status,version,created_at) VALUES (?,'TIP','a',FALSE,'비밀 제목','비밀 본문','ETC','ETC',?,1,?)",
                UUID.randomUUID().toString().substring(0, 26), state, LocalDateTime.parse(at));
    }

    @Test void anEmptyOrNonHttpsAddressSendsNothingAndKeepsNoTime() {
        for (String url : List.of("", "  ", "http://discord.invalid/x", "https://", "주소 아님")) alert(url).check();
        assertTrue(sent.isEmpty());
        assertNull(since());
    }

    @Test void theFirstRunOnlyRemembersTheTime() {
        communityPost("2027-01-01T00:00:00Z");
        alert(WEBHOOK).check();
        assertTrue(sent.isEmpty());
        assertEquals("2027-01-02T00:09:00", since());
    }

    @Test void onlyTheCountsAreSentAndEachPostIsCountedOnce() {
        var alert = alert(WEBHOOK);
        alert.check();
        now = now.plusSeconds(300); // 구간 00:09:00 이상 00:14:00 미만
        communityPost("2027-01-02T00:08:59.999Z");
        communityPost("2027-01-02T00:09:00Z");
        communityPost("2027-01-02T00:13:59.500Z");
        communityPost("2027-01-02T00:14:00Z");
        mentorPost("2027-01-02T00:10:00", "VISIBLE");
        mentorPost("2027-01-02T00:10:01", "DELETED");
        mentorPost("2027-01-02T00:14:00", "VISIBLE");
        alert.check();
        assertEquals(List.of("{\"content\":\"[Timebar Diary] 새 글 3건(커뮤니티 2, 선배 1). 관리자 화면에서 확인해 주세요.\"}"), sent);
        assertEquals("2027-01-02T00:14:00", since());
        now = now.plusSeconds(300);
        alert.check();
        assertTrue(sent.get(1).contains("새 글 2건(커뮤니티 1, 선배 1)"), sent.get(1));
    }

    @Test void nothingNewMovesTheTimeWithoutSending() {
        var alert = alert(WEBHOOK);
        alert.check();
        now = now.plusSeconds(300);
        alert.check();
        assertTrue(sent.isEmpty());
        assertEquals("2027-01-02T00:14:00", since());
    }

    @Test void aFailedSendKeepsTheTimeAddsUpAndNeverLogsTheAddress() {
        var logged = new StringBuffer();
        var appender = new AbstractAppender("alert", null, null, false, Property.EMPTY_ARRAY) {
            @Override public void append(LogEvent event) { logged.append(event.getMessage().getFormattedMessage()).append(event.getThrown()).append('\n'); }
        };
        appender.start();
        var loggers = ((LoggerContext) LogManager.getContext(false)).getConfiguration().getLoggers().values();
        for (var logger : loggers) logger.addAppender(appender, null, null);
        try {
            alert(WEBHOOK).check();
            communityPost("2027-01-02T00:09:30Z");
            now = now.plusSeconds(300);
            status = 500;
            alert(WEBHOOK).check();
            assertEquals("2027-01-02T00:09:00", since());
            new NewPostAlert(store, jdbc, WEBHOOK, (target, body) -> { throw new java.io.IOException("연결 실패 " + target); },
                    Clock.fixed(now, ZoneOffset.UTC)).check();
            assertEquals("2027-01-02T00:09:00", since());
            communityPost("2027-01-02T00:14:30Z");
            now = now.plusSeconds(300);
            status = 200;
            alert(WEBHOOK).check();
        } finally { for (var logger : loggers) logger.removeAppender(appender.getName()); }
        assertEquals(2, sent.size());
        assertTrue(sent.get(1).contains("새 글 2건(커뮤니티 2, 선배 0)"), sent.get(1));
        assertEquals("2027-01-02T00:19:00", since());
        assertTrue(logged.toString().contains("500"), "실패한 상태 코드는 남긴다: " + logged);
        assertFalse(logged.toString().contains("secret-token"));
        assertFalse(logged.toString().contains("discord.invalid"));
    }
}

// 커뮤니티 이용이 제한된 사람이 선배 글·답글·프로필 본문을 쓸 수 없고, 지우기와 프로필 비공개는 되는지 확인한다(§6-4).
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureTestConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorRestrictionTest {
    @Autowired MentorContentService content;
    @Autowired MentorProfileService profiles;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    String mentor, asker;

    @BeforeEach void setup() {
        for (String table : List.of("mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement", "mentor_profile", "mentor_application", "community_sanction", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        var accounts = new MentorTestAccounts(users, jdbc, roles);
        mentor = accounts.mentor(UlidGenerator.newUlid(), "선배님").getId();
        asker = accounts.user(UlidGenerator.newUlid(), "질문자").getId();
        for (String user : List.of(mentor, asker)) jdbc.update("INSERT INTO mentor_rules_agreement (user_id, agreed_at) VALUES (?, ?)", user, MentorStore.utc(Instant.now()));
    }

    @Test void postsAndRepliesAreRefusedUntilTheRestrictionIsLifted() {
        String tip = id(content.create(mentor, post("TIP"))), question = id(content.create(asker, post("QUESTION")));
        String reply = id(content.reply(mentor, question, Map.of("kind", "ANSWER", "body", "답변")));
        var writes = new LinkedHashMap<String, Runnable>();
        writes.put("팁", () -> content.create(mentor, post("TIP")));
        writes.put("질문", () -> content.create(mentor, post("QUESTION")));
        writes.put("글 고치기", () -> content.update(mentor, tip, Map.of("title", "고친 제목", "body", "고친 본문", "topic", "면접", "jobGroup", "개발", "version", 1)));
        writes.put("답변", () -> content.reply(mentor, question, Map.of("kind", "ANSWER", "body", "새 답변")));
        writes.put("댓글", () -> content.reply(mentor, question, Map.of("kind", "COMMENT", "body", "새 댓글")));
        writes.put("답변 고치기", () -> content.updateReply(mentor, reply, Map.of("body", "고친 답변", "version", 1)));
        restrict(mentor);
        writes.forEach((name, write) -> assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(write), name));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_post", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_reply", Integer.class));
        // 다른 사람은 그대로 쓴다
        content.reply(asker, question, Map.of("kind", "COMMENT", "body", "고마워요"));
        lift(mentor);
        writes.forEach((name, write) -> assertDoesNotThrow(write::run, name));
    }

    @Test void readingAndRemovingStayOpen() {
        String tip = id(content.create(mentor, post("TIP"))), question = id(content.create(asker, post("QUESTION")));
        String reply = id(content.reply(mentor, question, Map.of("kind", "ANSWER", "body", "답변")));
        restrict(mentor);
        assertEquals(question, content.get(mentor, question).get("id"));
        content.deleteReply(mentor, reply);
        content.delete(mentor, tip);
    }

    @Test void onlyHidingAnUnchangedProfileIsSaved() {
        var body = new HashMap<String, Object>(Map.of("employment", "재직 중", "jobSub", "백엔드", "industry", "금융", "companySize", "100~999", "intro", "첫 줄\n둘째 줄",
                "topics", List.of("면접", "법률·세무"), "showCompany", true, "showEmployment", false, "status", "PUBLIC", "version", 0));
        restrict(mentor);
        // 저장한 적이 없으면 같다고 볼 본문이 없다
        assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(() -> profiles.save(mentor, with(body, "status", "DRAFT"))));
        lift(mentor);
        body.put("version", profiles.save(mentor, body).get("version"));
        restrict(mentor);
        for (var change : Map.<String, Object>of("intro", "새 소개", "jobSub", "", "industry", "게임", "companySize", "", "employment", "", "topics", List.of("면접"), "showCompany", false, "showEmployment", true).entrySet())
            assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(() -> profiles.save(mentor, with(with(body, "status", "DRAFT"), change.getKey(), change.getValue()))), change.getKey());
        assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(() -> profiles.save(mentor, body)));
        for (String status : List.of("RESTING", "DRAFT")) {
            var saved = profiles.save(mentor, with(body, "status", status));
            assertEquals(List.of(status, "첫 줄\n둘째 줄"), List.of(saved.get("status"), saved.get("intro")));
            body.put("version", saved.get("version"));
        }
        assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(() -> profiles.save(mentor, body)));
    }

    @Test void anEmptyProfileIsTheSameAsItsStoredBlanks() {
        var body = new HashMap<String, Object>(Map.of("status", "DRAFT", "version", 0));
        body.put("version", profiles.save(mentor, body).get("version"));
        restrict(mentor);
        body.putAll(Map.of("status", "RESTING", "employment", "", "jobSub", " ", "industry", "", "companySize", "", "intro", "", "topics", List.of(), "showCompany", false, "showEmployment", false));
        assertEquals("RESTING", profiles.save(mentor, body).get("status"));
    }

    private static Map<String, Object> post(String kind) { return Map.of("kind", kind, "title", "제목", "body", "본문", "topic", "면접", "jobGroup", "개발"); }
    private static Map<String, Object> with(Map<String, Object> body, String key, Object value) { var copy = new HashMap<>(body); copy.put(key, value); return copy; }
    private void restrict(String user) {
        jdbc.update("INSERT INTO community_sanction (id, user_id, kind, reason, starts_at, ends_at, created_by) VALUES (?, ?, 'SUSPEND', '광고', ?, ?, 'admin')",
                UlidGenerator.newUlid(), user, MentorStore.utc(Instant.now()), MentorStore.utc(Instant.now().plus(Duration.ofDays(7))));
    }
    private void lift(String user) { jdbc.update("UPDATE community_sanction SET lifted_at = CURRENT_TIMESTAMP WHERE user_id = ?", user); }
    private static String id(Map<String, Object> row) { return row.get("id").toString(); }
    private static ErrorCode error(Runnable action) { return assertThrows(ApiException.class, action::run).errorCode(); }
}

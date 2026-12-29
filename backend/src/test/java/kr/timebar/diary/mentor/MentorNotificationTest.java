// 내 질문의 새 답변·댓글과 내 답변 채택 알림이 누구에게 가고 무엇을 감추는지 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorNotificationTest {
    @Autowired MentorContentService content;
    @Autowired FeatureStore store;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    UserEntity asker, mentor, other;

    @BeforeEach void setup() {
        for (String table : List.of("feature_block", "feature_record", "mentor_post", "mentor_reply", "mentor_rules_agreement", "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        var accounts = new MentorTestAccounts(users, jdbc, roles);
        asker = accounts.user(UlidGenerator.newUlid(), "질문자닉");
        mentor = accounts.mentor(UlidGenerator.newUlid(), "선배닉");
        other = accounts.mentor(UlidGenerator.newUlid(), "제삼자닉");
        for (var account : List.of(asker, mentor, other)) content.agree(account.getId());
    }

    @Test void askerIsNotifiedOfAnswersAndComments() {
        String question = post("QUESTION", asker, false);
        reply(asker, question, "COMMENT");
        assertEquals(List.of(), notes(asker));

        reply(mentor, question, "ANSWER");
        reply(other, question, "COMMENT");
        assertEquals(Set.of("내 질문에 새 답변이 달렸어요.", "내 질문에 새 댓글이 달렸어요."), new HashSet<>(titles(asker)));
        for (var note : notes(asker)) {
            assertEquals("선배", note.get("kind"));
            assertEquals("/mentors/questions/" + question, note.get("link"));
            assertEquals(false, note.get("read"));
        }
        assertEquals(List.of(), notes(mentor));

        // 팁의 댓글은 알리지 않는다
        reply(other, post("TIP", mentor, false), "COMMENT");
        assertEquals(List.of(), notes(mentor));
    }

    @Test void noNotificationFromBlockedUser() {
        // 이름이 보이는 질문은 답글 자체가 거절되므로 익명 질문으로 본다
        String question = post("QUESTION", asker, true);
        for (var pair : List.of(List.of(asker, mentor), List.of(mentor, asker))) {
            jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", pair.get(0).getId(), pair.get(1).getId());
            assertNotNull(reply(mentor, question, "ANSWER"));
            assertNotNull(reply(mentor, question, "COMMENT"));
            assertEquals(List.of(), notes(asker));
            jdbc.update("DELETE FROM feature_block");
        }
    }

    @Test void acceptNotifiesAnswererWithoutAskerIdentity() {
        for (boolean anonymous : List.of(true, false)) {
            jdbc.update("DELETE FROM feature_record");
            String question = post("QUESTION", asker, anonymous);
            accept(question, reply(mentor, question, "ANSWER"));

            var note = notes(mentor).get(0);
            assertEquals(1, notes(mentor).size());
            assertEquals("내 답변이 채택됐어요.", note.get("title"));
            assertEquals("선배", note.get("kind"));
            assertEquals("/mentors/questions/" + question, note.get("link"));
            String raw = jdbc.queryForList("SELECT payload FROM feature_record WHERE owner_id = ?", String.class, mentor.getId()).toString();
            assertFalse(raw.contains(asker.getId()));
            assertFalse(raw.contains("질문자닉"));
        }
    }

    @Test void sameAcceptDoesNotNotifyTwice() {
        String question = post("QUESTION", asker, false);
        String answer = reply(mentor, question, "ANSWER"), second = reply(other, question, "ANSWER");
        accept(question, answer);
        accept(question, answer);
        assertEquals(1, notes(mentor).size());

        accept(question, null);
        assertEquals(1, notes(mentor).size());
        accept(question, second);
        assertEquals(1, notes(other).size());
        assertEquals(1, notes(mentor).size());
    }

    private void accept(String question, String answer) {
        content.accept(asker.getId(), question, Collections.singletonMap("replyId", answer));
    }

    private String post(String kind, UserEntity author, boolean anonymous) {
        return (String) content.create(author.getId(), new LinkedHashMap<>(Map.of("kind", kind, "title", "제목", "body", "본문",
                "topic", MentorValues.TOPICS.iterator().next(), "jobGroup", MentorValues.JOB_GROUPS.iterator().next(), "anonymous", anonymous))).get("id");
    }

    private String reply(UserEntity author, String post, String kind) {
        return (String) content.reply(author.getId(), post, Map.of("kind", kind, "body", "답글")).get("id");
    }

    private List<Map<String, Object>> notes(UserEntity account) {
        return store.all(account.getId(), FeatureType.NOTIFICATION).stream().map(FeatureStore::payload).toList();
    }

    private List<Object> titles(UserEntity account) {
        return notes(account).stream().map(note -> note.get("title")).toList();
    }
}

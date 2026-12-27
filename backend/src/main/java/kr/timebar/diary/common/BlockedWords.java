// 다른 사람에게 보이는 글과 이름에 욕설·차별 표현이 있으면 저장하기 전에 거절한다(IMP-101). 목록과 규칙은 moderation/blocked-words.txt에 있다.
package kr.timebar.diary.common;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

@Component
public class BlockedWords {
    public static final String MESSAGE = "다른 사람에게 보이는 곳에 쓸 수 없는 표현이 있어요. 표현을 바꿔 주세요.";
    private static final List<String> BASE = read();
    /** 서비스마다 주입하지 않고 부르도록 하나만 둔다. 서버가 뜰 때 한 번 바뀐다. */
    private static volatile List<String> rules = BASE;

    public BlockedWords(@Value("${app.moderation.blocked-words:}") List<String> extra) {
        rules = Stream.concat(BASE.stream(), extra.stream().map(String::strip).filter(word -> !word.isEmpty())).toList();
    }

    public static void check(Object... texts) {
        for (Object text : texts) if (text != null && contains(text.toString())) throw new ApiException(ErrorCode.VALIDATION_FAILED, MESSAGE);
    }

    static boolean contains(String text) {
        for (String part : Normalizer.normalize(text, Normalizer.Form.NFC).split("\\s+")) {
            String token = letters(part);
            for (String rule : rules) if (rule.charAt(0) == '!') token = token.replace(letters(rule), "");
            if (token.isEmpty()) continue;
            for (String rule : rules) {
                String word = letters(rule);
                if (word.isEmpty()) continue;
                boolean hit = switch (rule.charAt(0)) {
                    case '!' -> false;
                    case '^' -> token.startsWith(word);
                    case '=' -> token.equals(word);
                    default -> token.contains(word);
                };
                if (hit) return true;
            }
        }
        return false;
    }

    /** 사이에 끼운 기호와 숫자를 뺀다. 낱말 사이의 공백은 남겨, 이어 붙이면 우연히 생기는 표현("다시 발표")을 막지 않는다. */
    private static String letters(String text) { return text.replaceAll("[^\\p{L}]", "").toLowerCase(Locale.ROOT); }

    private static List<String> read() {
        try (var in = BlockedWords.class.getResourceAsStream("/moderation/blocked-words.txt")) {
            var words = new ArrayList<String>();
            for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\n")) {
                String word = line.strip();
                if (!word.isEmpty() && word.charAt(0) != '#') words.add(word);
            }
            return List.copyOf(words);
        } catch (IOException e) { throw new UncheckedIOException(e); }
    }
}

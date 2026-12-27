// 막는 표현은 기호를 끼워도 잡고, 우연히 겹치는 평범한 말은 막지 않는지 검증한다(IMP-101).
package kr.timebar.diary.common;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class BlockedWordsTest {
    @AfterEach void base() { new BlockedWords(List.of()); }

    @Test void catchesTheListEvenWithSymbolsInside() {
        for (String text : List.of("씨발", "씨.발", "씨123발", "야 이 개새끼야", "시발놈", "ㅅㅂ", "Fucking", "SHIT!", "조건만남 구함")) assertTrue(BlockedWords.contains(text), text);
    }

    @Test void leavesOrdinaryWordsAlone() {
        for (String text : List.of("다시 발표했어요", "시발점", "시발역까지 걸었다", "역시 발전했네", "고양이 새끼", "shiitake", "Scunthorpe", "ㅅㅂㄹ 초성 퀴즈", "미친 듯이 공부", "", "123 !!!", "보지 마세요", "자지 말고 공부")) assertFalse(BlockedWords.contains(text), text);
    }

    @Test void operatorsCanAddWords() {
        assertFalse(BlockedWords.contains("도배광고"));
        new BlockedWords(List.of(" 도배광고 ", ""));
        assertTrue(BlockedWords.contains("도배광고!"));
        assertTrue(BlockedWords.contains("병신"), "기본 목록도 그대로 쓴다");
    }
}

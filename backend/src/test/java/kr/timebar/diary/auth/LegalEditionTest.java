// 가입할 때 남기는 약관·처리방침의 판이 화면에 보이는 판과 같은지 검증한다(IMP-102).
package kr.timebar.diary.auth;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertTrue;

class LegalEditionTest {
    @Test void matchesTheScreen() throws Exception {
        String screen = Files.readString(Path.of("../frontend/src/components/LegalDocument.vue"));
        assertTrue(screen.contains("v" + LegalEdition.TERMS + " · ") && screen.contains("v" + LegalEdition.PRIVACY + " · "));
    }
}

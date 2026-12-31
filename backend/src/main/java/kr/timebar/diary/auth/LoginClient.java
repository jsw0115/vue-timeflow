// 요청의 User-Agent에서 로그인 목록에 보일 브라우저·운영체제 이름만 고른다. 원문은 저장하지 않는다(DEC-273).
package kr.timebar.diary.auth;

import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** 모르면 OTHER다. iPadOS의 데스크톱 모드는 macOS로 보일 수 있다. */
public record LoginClient(String client, String platform) {
    static LoginClient current() {
        return of(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes ? attributes.getRequest().getHeader("User-Agent") : null);
    }

    static LoginClient of(String userAgent) {
        String agent = userAgent == null ? "" : userAgent;
        String platform = platform(agent);
        return new LoginClient(client(agent, platform), platform);
    }

    private static String platform(String agent) {
        if (agent.contains("iPad")) return "IPADOS";
        if (any(agent, "iPhone", "iPod")) return "IOS";
        if (agent.contains("Android")) return "ANDROID";
        if (agent.contains("CrOS")) return "CHROMEOS";
        if (agent.contains("Windows")) return "WINDOWS";
        if (agent.contains("Macintosh")) return "MACOS";
        return agent.contains("Linux") ? "LINUX" : "OTHER";
    }

    /** 다른 브라우저도 Chrome·Safari 이름을 함께 보내므로 고유한 이름부터 본다. */
    private static String client(String agent, String platform) {
        if (agent.contains("Electron/")) return "DESKTOP";
        boolean apple = platform.equals("IOS") || platform.equals("IPADOS");
        if (platform.equals("ANDROID") && agent.contains("; wv") || apple && !agent.contains("Safari/")) return "APP";
        if (any(agent, "Edg/", "EdgA/", "EdgiOS/")) return "EDGE";
        if (any(agent, "OPR/", "OPiOS/", "OPT/")) return "OPERA";
        if (agent.contains("SamsungBrowser/")) return "SAMSUNG";
        if (any(agent, "Firefox/", "FxiOS/")) return "FIREFOX";
        if (any(agent, "Chrome/", "CriOS/")) return "CHROME";
        return agent.contains("Version/") && agent.contains("Safari/") ? "SAFARI" : "OTHER";
    }

    private static boolean any(String agent, String... names) {
        for (String name : names) if (agent.contains(name)) return true;
        return false;
    }
}

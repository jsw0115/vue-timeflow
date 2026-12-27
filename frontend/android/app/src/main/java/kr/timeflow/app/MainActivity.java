package kr.timeflow.app;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import androidx.core.graphics.ColorUtils;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.util.WebColor;

public class MainActivity extends BridgeActivity {

    // Android 15부터 시스템 줄 자리에는 창 배경이 보이고 StatusBar 플러그인으로는 바꿀 수 없다. 앱 테마는 시스템과 다를 수 있어 화면이 색을 알려 준다
    @CapacitorPlugin(name = "WindowBackground")
    public static class WindowBackground extends Plugin {

        @PluginMethod
        public void setColor(PluginCall call) {
            // 플러그인 메서드가 던진 예외는 앱을 끝낸다. 읽을 수 없는 색은 거절한다
            String hex = call.getString("color");
            if (hex == null || hex.isEmpty()) {
                call.reject("Color must be provided");
                return;
            }
            final int color;
            try {
                color = WebColor.parseColor(hex);
            } catch (IllegalArgumentException ex) {
                call.reject("Invalid color provided. Must be a hex string (ex: #ff0000)");
                return;
            }
            getActivity().runOnUiThread(() -> {
                Window window = getActivity().getWindow();
                window.setBackgroundDrawable(new ColorDrawable(color));
                // Android 14까지는 탐색 줄이 늘 검어 밝은 단추를 그대로 둔다
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                    WindowCompat.getInsetsController(window, window.getDecorView()).setAppearanceLightNavigationBars(ColorUtils.calculateLuminance(color) > 0.5);
                }
                call.resolve();
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WindowBackground.class);
        registerPlugin(PdfExportPlugin.class);
        super.onCreate(savedInstanceState);
        lockPhoneToPortrait(getResources().getConfiguration());
        // Android 15부터 화면이 시스템 줄과 키보드 뒤까지 그려진다. 웹뷰를 그 안쪽에 놓는다. 14까지는 시스템이 놓으므로 또 넣으면 두 번 줄어든다
        // 플러그인의 resizeOnFullScreen은 숫자 칸과 글자 칸을 오가며 높이가 바뀔 때 맞추지 않는다
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content), (view, insets) -> {
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                int keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard));
                // 이미 비켜 놓았으므로 웹뷰에는 알리지 않는다. 알리면 화면의 safe-area 여백이 겹친다
                return WindowInsetsCompat.CONSUMED;
            });
        }
    }

    // 폴더블을 접고 펴면 Activity를 다시 만들지 않고 이것만 부른다
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        lockPhoneToPortrait(newConfig);
    }

    private void lockPhoneToPortrait(Configuration config) {
        setRequestedOrientation(config.smallestScreenWidthDp < 600 ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    }
}

package kr.timeflow.app;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import androidx.core.graphics.ColorUtils;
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
            int color = WebColor.parseColor(call.getString("color"));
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
        super.onCreate(savedInstanceState);
        lockPhoneToPortrait(getResources().getConfiguration());
        // 웹뷰의 여백에는 키보드가 빠져 있어 그만큼 더 올린다. 플러그인의 resizeOnFullScreen은 숫자 칸과 글자 칸을 오가며 높이가 바뀔 때 맞추지 않는다
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content), (view, insets) -> {
            int bars = insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom;
            int keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            view.setPadding(0, 0, 0, Math.max(0, keyboard - bars));
            return insets;
        });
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

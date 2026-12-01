package io.github.paraminderdhiman.rangla;

import android.content.pm.ActivityInfo;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Android's font size setting would scale the whole game up and push it off the screen · the game sizes itself
        getBridge().getWebView().getSettings().setTextZoom(100);

        // Phones stay upright · tablets are big enough for the wide layout, so they can still turn
        if (getResources().getConfiguration().smallestScreenWidthDp < 600) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }

        // The screen stays on while the app is open, so it doesn't lock between turns
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}

package br.com.cadastrocriminal.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;

@CapacitorPlugin(name = "PatrolBackground")
public class PatrolBackgroundPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        boolean fine = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!fine && !coarse) { call.reject("Permissão de localização não concedida."); return; }
        Intent intent = new Intent(getContext(), PatrolLocationService.class).setAction(PatrolLocationService.ACTION_START);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(intent);
            else getContext().startService(intent);
            call.resolve();
        } catch (Exception error) { call.reject("Não foi possível iniciar o serviço de localização em primeiro plano.", error); }
    }
    @PluginMethod public void setRecording(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        getContext().getSharedPreferences("patrol_location", 0).edit().putBoolean("patrol_recording_enabled", enabled).apply();
        if (!enabled) {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences("patrol_location", 0);
            prefs.edit().putString("patrol_pending_locations", "[]").apply();
        }
        call.resolve();
    }
    @PluginMethod public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), PatrolLocationService.class));
        call.resolve();
    }
    @PluginMethod public void getLatest(PluginCall call) {
        android.content.SharedPreferences prefs = getContext().getSharedPreferences("patrol_location", 0);
        JSObject result = new JSObject();
        if (prefs.contains("lat") && prefs.contains("lng")) {
            result.put("lat", Double.parseDouble(prefs.getString("lat", "0")));
            result.put("lng", Double.parseDouble(prefs.getString("lng", "0")));
            result.put("accuracy", prefs.getFloat("accuracy", 0));
            result.put("timestamp", prefs.getLong("timestamp", 0));
        }
        call.resolve(result);
    }
    @PluginMethod public void getPendingLocations(PluginCall call) {
        android.content.SharedPreferences prefs = getContext().getSharedPreferences("patrol_location", 0);
        try {
            JSObject result = new JSObject();
            result.put("locations", new JSONArray(prefs.getString("patrol_pending_locations", "[]")));
            call.resolve(result);
        } catch (Exception error) { call.reject("Não foi possível ler a fila local de coordenadas.", error); }
    }
    @PluginMethod public void clearPendingLocations(PluginCall call) {
        android.content.SharedPreferences prefs = getContext().getSharedPreferences("patrol_location", 0);
        long throughTimestamp = call.getLong("throughTimestamp", Long.MAX_VALUE);
        try {
            JSONArray existing = new JSONArray(prefs.getString("patrol_pending_locations", "[]"));
            JSONArray remaining = new JSONArray();
            for (int i = 0; i < existing.length(); i++) {
                org.json.JSONObject point = existing.optJSONObject(i);
                if (point != null && point.optLong("timestamp", 0) > throughTimestamp) remaining.put(point);
            }
            prefs.edit().putString("patrol_pending_locations", remaining.toString()).apply();
            call.resolve();
        } catch (Exception error) { call.reject("Não foi possível limpar a fila sincronizada.", error); }
    }
}
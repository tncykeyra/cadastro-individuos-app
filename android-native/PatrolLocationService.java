package br.com.cadastrocriminal.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;
import org.json.JSONObject;

public class PatrolLocationService extends Service implements LocationListener {
    public static final String ACTION_START = "br.com.cadastrocriminal.app.PATROL_START";
    private static final String CHANNEL_ID = "patrol-location";
    private static final int NOTIFICATION_ID = 25302;
    private static final int MAX_QUEUED_POINTS = 20000;
    private static final long MIN_UPDATE_MS = 3000L;
    private LocationManager locationManager;

    @Override public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_START.equals(intent.getAction())) startTracking();
        return START_STICKY;
    }

    private void startTracking() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = launch == null ? null : PendingIntent.getActivity(this, 0, launch,
            PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL_ID) : new Notification.Builder(this);
        builder.setContentTitle("Cadastro Criminal")
            .setContentText("Localização de patrulhamento ativa")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true).setCategory(Notification.CATEGORY_SERVICE).setOnlyAlertOnce(true);
        if (pending != null) builder.setContentIntent(pending);
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        else startForeground(NOTIFICATION_ID, builder.build());
        requestAvailableProviders();
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestAvailableProviders() {
        if (!hasLocationPermission() || locationManager == null) return;
        try {
            locationManager.removeUpdates(this);
            boolean requested = false;
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, MIN_UPDATE_MS, 0f, this);
                requested = true;
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, MIN_UPDATE_MS, 0f, this);
                requested = true;
            }
            Location latest = null;
            for (String provider : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
                try {
                    Location candidate = locationManager.getLastKnownLocation(provider);
                    if (candidate != null && (latest == null || candidate.getTime() > latest.getTime())) latest = candidate;
                } catch (SecurityException ignored) { }
            }
            if (latest != null && (!latest.hasAccuracy() || latest.getAccuracy() <= 100f)) onLocationChanged(latest);
            if (!requested) android.util.Log.w("PatrolLocation", "GPS e localização por rede estão desativados no aparelho.");
        } catch (SecurityException error) {
            android.util.Log.e("PatrolLocation", "Permissão de localização removida durante o turno.", error);
        } catch (Exception error) {
            android.util.Log.e("PatrolLocation", "Falha ao solicitar atualizações de localização.", error);
        }
    }

    @Override public void onLocationChanged(Location location) {
        if (location == null || (location.hasAccuracy() && location.getAccuracy() > 50f)) return;
        long timestamp = location.getTime();
        android.content.SharedPreferences prefs = getSharedPreferences("patrol_location", MODE_PRIVATE);
        prefs.edit().putString("lat", Double.toString(location.getLatitude()))
            .putString("lng", Double.toString(location.getLongitude()))
            .putFloat("accuracy", location.hasAccuracy() ? location.getAccuracy() : 0f)
            .putLong("timestamp", timestamp).apply();
        if (!prefs.getBoolean("patrol_recording_enabled", false)) return;
        try {
            JSONArray existing = new JSONArray(prefs.getString("patrol_pending_locations", "[]"));
            JSONArray next = new JSONArray();
            int first = Math.max(0, existing.length() - MAX_QUEUED_POINTS + 1);
            for (int i = first; i < existing.length(); i++) next.put(existing.get(i));
            JSONObject point = new JSONObject();
            point.put("lat", location.getLatitude());
            point.put("lng", location.getLongitude());
            point.put("accuracy", location.hasAccuracy() ? location.getAccuracy() : 0f);
            point.put("timestamp", timestamp);
            next.put(point);
            prefs.edit().putString("patrol_pending_locations", next.toString()).apply();
        } catch (Exception error) {
            android.util.Log.e("PatrolLocation", "Falha ao armazenar ponto na fila local.", error);
        }
    }

    @Override public void onProviderDisabled(String provider) { requestAvailableProviders(); }
    @Override public void onProviderEnabled(String provider) { requestAvailableProviders(); }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) { }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Localização de patrulhamento", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Indica quando o rastreamento está ativo durante o turno.");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    @Override public void onDestroy() {
        if (locationManager != null) try { locationManager.removeUpdates(this); } catch (Exception ignored) { }
        stopForeground(true);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}

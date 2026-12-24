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
    private static final int MAX_QUEUED_POINTS = 5000;
    private LocationManager locationManager;

    @Override public void onCreate() { super.onCreate(); createNotificationChannel(); locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE); }
    @Override public int onStartCommand(Intent intent, int flags, int startId) { if (intent == null || ACTION_START.equals(intent.getAction())) startTracking(); return START_STICKY; }
    private void startTracking() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = launch == null ? null : PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL_ID) : new Notification.Builder(this);
        builder.setContentTitle("Cadastro Criminal").setContentText("Localização de patrulhamento ativa").setSmallIcon(android.R.drawable.ic_menu_mylocation).setOngoing(true).setCategory(Notification.CATEGORY_SERVICE).setOnlyAlertOnce(true);
        if (pending != null) builder.setContentIntent(pending);
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); else startForeground(NOTIFICATION_ID, builder.build());
        boolean fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!fine && !coarse) { stopSelf(); return; }
        try {
            String provider;
            if (fine) { if (!locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) return; provider = LocationManager.GPS_PROVIDER; }
            else provider = LocationManager.NETWORK_PROVIDER;
            locationManager.requestLocationUpdates(provider, 3000L, 0f, this);
            Location last = locationManager.getLastKnownLocation(provider);
            if (last != null && (!fine || last.hasAccuracy() && last.getAccuracy() <= 50f)) onLocationChanged(last);
        } catch (SecurityException error) { stopSelf(); } catch (Exception error) { /* A próxima atualização poderá recuperar o provedor. */ }
    }
    @Override public void onLocationChanged(Location location) {
        long timestamp = location.getTime();
        android.content.SharedPreferences prefs = getSharedPreferences("patrol_location", MODE_PRIVATE);
        prefs.edit().putString("lat", Double.toString(location.getLatitude())).putString("lng", Double.toString(location.getLongitude())).putFloat("accuracy", location.hasAccuracy() ? location.getAccuracy() : 0f).putLong("timestamp", timestamp).apply();
        try {
            JSONArray existing = new JSONArray(prefs.getString("patrol_pending_locations", "[]"));
            JSONArray next = new JSONArray();
            int first = Math.max(0, existing.length() - MAX_QUEUED_POINTS + 1);
            for (int i = first; i < existing.length(); i++) next.put(existing.get(i));
            JSONObject point = new JSONObject();
            point.put("lat", location.getLatitude()); point.put("lng", location.getLongitude());
            point.put("accuracy", location.hasAccuracy() ? location.getAccuracy() : 0f); point.put("timestamp", timestamp); next.put(point);
            prefs.edit().putString("patrol_pending_locations", next.toString()).apply();
        } catch (Exception ignored) { }
    }
    @Override public void onProviderDisabled(String provider) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Localização de patrulhamento", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Indica quando o rastreamento de localização está ativo.");
            NotificationManager manager = getSystemService(NotificationManager.class); if (manager != null) manager.createNotificationChannel(channel);
        }
    }
    @Override public void onDestroy() { if (locationManager != null) try { locationManager.removeUpdates(this); } catch (Exception ignored) {} stopForeground(true); super.onDestroy(); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
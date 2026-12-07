package br.com.cadastrocriminal.app;

import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    static final String PREFS = "cadastro_criminal_app_update";
    static final String DOWNLOAD_ID = "active_download_id";
    static final String CHANNEL_ID = "cadastro-criminal-update";
    static final int NOTIFICATION_ID = 25332;

    @PluginMethod public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url", "");
        if (url.isEmpty() || !url.startsWith("https://")) {
            call.reject("Endereço HTTPS do APK inválido.");
            return;
        }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            call.reject("Permita instalar aplicativos desta fonte nas configurações do Android e toque novamente em Atualizar.");
            return;
        }
        try {
            DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("Atualização do Cadastro Criminal");
            request.setDescription("Baixando o APK. O instalador será aberto ao concluir.");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, "cadastro-criminal-update.apk");
            long downloadId = manager.enqueue(request);
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putLong(DOWNLOAD_ID, downloadId).apply();
            call.resolve();
        } catch (Exception error) {
            call.reject("Não foi possível iniciar o download da atualização.", error);
        }
    }

    @PluginMethod public void getDownloadStatus(PluginCall call) {
        long downloadId = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(DOWNLOAD_ID, -1L);
        JSObject result = new JSObject();
        if (downloadId < 0) {
            result.put("status", "idle");
            call.resolve(result);
            return;
        }
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        try (Cursor cursor = manager.query(new DownloadManager.Query().setFilterById(downloadId))) {
            if (cursor == null || !cursor.moveToFirst()) {
                result.put("status", "missing");
                call.resolve(result);
                return;
            }
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            if (status == DownloadManager.STATUS_SUCCESSFUL) {
                Uri apkUri = manager.getUriForDownloadedFile(downloadId);
                result.put("status", apkUri == null ? "failed" : "completed");
                if (apkUri != null) result.put("uri", apkUri.toString());
            } else if (status == DownloadManager.STATUS_FAILED) {
                result.put("status", "failed");
                result.put("reason", cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)));
            } else if (status == DownloadManager.STATUS_PAUSED) {
                result.put("status", "paused");
                result.put("reason", cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)));
                result.put("bytesDownloaded", cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                result.put("bytesTotal", cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
            } else if (status == DownloadManager.STATUS_PENDING || status == DownloadManager.STATUS_RUNNING) {
                result.put("status", "downloading");
                result.put("bytesDownloaded", cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                result.put("bytesTotal", cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
            } else {
                result.put("status", "failed");
                result.put("reason", -1);
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível consultar o download da atualização.", error);
        }
    }

    @PluginMethod public void cancelDownload(PluginCall call) {
        long downloadId = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(DOWNLOAD_ID, -1L);
        if (downloadId >= 0) {
            try {
                DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
                manager.remove(downloadId);
            } catch (Exception error) {
                Log.w("CadastroCriminal", "Não foi possível remover a solicitação pausada.", error);
            }
        }
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().remove(DOWNLOAD_ID).apply();
        JSObject result = new JSObject();
        result.put("cancelled", true);
        call.resolve(result);
    }

    @PluginMethod public void openInstaller(PluginCall call) {
        long downloadId = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(DOWNLOAD_ID, -1L);
        if (downloadId < 0) {
            call.reject("Nenhuma atualização baixada foi localizada.");
            return;
        }
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        Uri apkUri = manager.getUriForDownloadedFile(downloadId);
        if (apkUri == null) {
            call.reject("O APK ainda não está disponível para instalação.");
            return;
        }
        try {
            getContext().startActivity(createInstallerIntent(apkUri));
            call.resolve();
        } catch (Exception error) {
            call.reject("O Android não conseguiu abrir o instalador. Use a notificação de download concluído.", error);
        }
    }

    static Intent createInstallerIntent(Uri apkUri) {
        Intent install = new Intent(Intent.ACTION_INSTALL_PACKAGE);
        install.setDataAndType(apkUri, "application/vnd.android.package-archive");
        install.setClipData(ClipData.newRawUri("Atualização Cadastro Criminal", apkUri));
        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        return install;
    }

    static void showInstallNotification(Context context, Uri apkUri) {
        NotificationManager notifications = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (notifications == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Atualizações do aplicativo", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Avisos quando uma atualização do Cadastro Criminal estiver pronta para instalar.");
            notifications.createNotificationChannel(channel);
        }
        Intent install = createInstallerIntent(apkUri);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pendingInstall = PendingIntent.getActivity(context, NOTIFICATION_ID, install, flags);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(context, CHANNEL_ID)
            : new Notification.Builder(context);
        Notification notification = builder
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Atualização pronta para instalar")
            .setContentText("Toque aqui para abrir o instalador do Cadastro Criminal.")
            .setContentIntent(pendingInstall)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_STATUS)
            .setPriority(Notification.PRIORITY_HIGH)
            .build();
        notifications.notify(NOTIFICATION_ID, notification);
    }

    public static class DownloadReceiver extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            if (!DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) return;
            long completedId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
            long expectedId = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(DOWNLOAD_ID, -1L);
            if (completedId < 0 || completedId != expectedId) return;

            DownloadManager manager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Query query = new DownloadManager.Query().setFilterById(completedId);
            try (Cursor cursor = manager.query(query)) {
                if (cursor == null || !cursor.moveToFirst()) return;
                int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                if (status != DownloadManager.STATUS_SUCCESSFUL) {
                    int reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                    Log.e("CadastroCriminal", "Download do APK falhou. Código: " + reason);
                    return;
                }
            } catch (Exception error) {
                Log.e("CadastroCriminal", "Não foi possível validar o APK baixado.", error);
                return;
            }

            Uri apkUri = manager.getUriForDownloadedFile(completedId);
            if (apkUri == null) {
                Log.e("CadastroCriminal", "Download concluído sem URI do APK.");
                return;
            }

            // O Android pode bloquear startActivity iniciado por BroadcastReceiver em segundo plano.
            // A tela ativa consulta o status e abre o instalador; a notificação é o fallback do sistema.
            showInstallNotification(context, apkUri);
        }
    }
}

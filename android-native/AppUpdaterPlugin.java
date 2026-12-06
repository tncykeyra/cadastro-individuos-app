package br.com.cadastrocriminal.app;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.util.Log;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    static final String PREFS = "cadastro_criminal_app_update";
    static final String DOWNLOAD_ID = "active_download_id";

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
            request.setDescription("Baixando o APK. A instalação será aberta ao concluir.");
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
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(apkUri, "application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                context.startActivity(install);
            } catch (Exception error) {
                Log.e("CadastroCriminal", "Não foi possível abrir o instalador do APK.", error);
            }
        }
    }
}

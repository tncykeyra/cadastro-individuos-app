package br.com.cadastrocriminal.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ExternalAppLauncher")
public class ExternalAppLauncherPlugin extends Plugin {
    private static final String SENATRAN_PACKAGE = "br.gov.serpro.denatran.fiscalizacaodenatran";
    private static final String PLAY_STORE_URL =
        "https://play.google.com/store/apps/details?id=" + SENATRAN_PACKAGE;

    @PluginMethod
    public void openSenatran(PluginCall call) {
        JSObject result = new JSObject();
        PackageManager packageManager = getContext().getPackageManager();
        Intent launchIntent = packageManager.getLaunchIntentForPackage(SENATRAN_PACKAGE);

        if (launchIntent != null) {
            try {
                // Abre o app oficial em sua própria tarefa. Ao voltar, o Android
                // restaura a tarefa do Cadastro Criminal sem reiniciar a sessão.
                getActivity().startActivity(launchIntent);
                result.put("installed", true);
                result.put("launched", true);
                call.resolve(result);
                return;
            } catch (ActivityNotFoundException error) {
                // Se o app foi removido entre a verificação e a abertura,
                // encaminha o usuário à loja oficial.
            }
        }

        try {
            Intent storeIntent = new Intent(Intent.ACTION_VIEW,
                Uri.parse("market://details?id=" + SENATRAN_PACKAGE));
            storeIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(storeIntent);
        } catch (ActivityNotFoundException error) {
            Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(PLAY_STORE_URL));
            webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(webIntent);
        }

        result.put("installed", false);
        result.put("launched", true);
        result.put("storeUrl", PLAY_STORE_URL);
        call.resolve(result);
    }
}

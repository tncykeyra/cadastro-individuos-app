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
    private static final String MURALHA_PACKAGE = "br.gov.sp.ssp.detecta";
    private static final String MURALHA_PLAY_STORE_URL =
        "https://play.google.com/store/apps/details?id=" + MURALHA_PACKAGE;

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
    @PluginMethod
    public void openMuralha(PluginCall call) {
        JSObject result = new JSObject();
        Intent launchIntent = getContext().getPackageManager()
            .getLaunchIntentForPackage(MURALHA_PACKAGE);

        // Alguns aparelhos/versões do Android retornam null mesmo com o pacote
        // instalado. Tenta resolver explicitamente a atividade MAIN/LAUNCHER.
        if (launchIntent == null) {
            launchIntent = new Intent(Intent.ACTION_MAIN);
            launchIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            launchIntent.setPackage(MURALHA_PACKAGE);
        }

        try {
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK |
                Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            getContext().startActivity(launchIntent);
            result.put("installed", true);
            result.put("launched", true);
            result.put("packageName", MURALHA_PACKAGE);
            call.resolve(result);
            return;
        } catch (ActivityNotFoundException | SecurityException error) {
            // Só direciona à loja quando nenhuma atividade do pacote pode ser aberta.
            android.util.Log.w("ExternalAppLauncher",
                "Não foi possível iniciar o Muralha Connect pelo pacote " + MURALHA_PACKAGE,
                error);
        }

        try {
            Intent storeIntent = new Intent(Intent.ACTION_VIEW,
                Uri.parse("market://details?id=" + MURALHA_PACKAGE));
            storeIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(storeIntent);
        } catch (ActivityNotFoundException error) {
            Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(MURALHA_PLAY_STORE_URL));
            webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(webIntent);
        }

        result.put("installed", false);
        result.put("launched", true);
        result.put("storeUrl", MURALHA_PLAY_STORE_URL);
        call.resolve(result);
    }}

package com.forjadepersonagens.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;

/**
 * Ponte própria do app com o Android:
 * - saveAs: abre o seletor de documentos do sistema (ACTION_CREATE_DOCUMENT) para o usuário escolher pasta e nome.
 *   Não precisa de permissão de armazenamento e funciona nas versões atuais do Android (escopo de armazenamento).
 * - setOrientation: trava ou libera a rotação da tela.
 */
@CapacitorPlugin(name = "ForjaNative")
public class ForjaNativePlugin extends Plugin {

    private byte[] pending;

    @PluginMethod
    public void setOrientation(final PluginCall call) {
        final String mode = call.getString("mode", "auto");
        final int value;
        if ("portrait".equals(mode)) {
            value = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT;      // retrato, os dois sentidos
        } else if ("landscape".equals(mode)) {
            value = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;     // paisagem, os dois sentidos
        } else {
            value = ActivityInfo.SCREEN_ORIENTATION_FULL_USER;            // automática: segue o aparelho e o bloqueio do sistema
        }
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("sem atividade");
            return;
        }
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    activity.setRequestedOrientation(value);
                    JSObject ret = new JSObject();
                    ret.put("mode", mode);
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("não consegui mudar a orientação: " + e.getMessage());
                }
            }
        });
    }

    @PluginMethod
    public void saveAs(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.isEmpty()) {
            call.reject("sem dados para salvar");
            return;
        }
        String filename = call.getString("filename", "arquivo");
        String mime = call.getString("mime", "application/octet-stream");
        try {
            pending = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("dados inválidos");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        startActivityForResult(call, intent, "saveResult");
    }

    @ActivityCallback
    private void saveResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            pending = null;
            return;
        }
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            pending = null;
            call.reject("cancelado");
            return;
        }
        Uri uri = data.getData();
        OutputStream os = null;
        try {
            os = getContext().getContentResolver().openOutputStream(uri, "wt");
            if (os == null) throw new Exception("o local não aceita gravação");
            os.write(pending);
            os.flush();
            JSObject ret = new JSObject();
            ret.put("uri", uri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("erro ao gravar: " + e.getMessage());
        } finally {
            pending = null;
            try { if (os != null) os.close(); } catch (Exception ignored) { }
        }
    }
}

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
 * - pickSaveTarget + writeFile: o seletor de documentos (ACTION_CREATE_DOCUMENT) escolhe pasta e nome; depois os bytes são gravados.
 *   Não precisa de permissão de armazenamento e funciona nas versões atuais do Android (escopo de armazenamento).
 * - setOrientation: trava ou libera a rotação da tela.
 */
@CapacitorPlugin(name = "ForjaNative")
public class ForjaNativePlugin extends Plugin {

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

    // Passo 1: o usuário escolhe pasta e nome. Os bytes NÃO ficam guardados aqui: se o Android recriar a
    // atividade enquanto o seletor está aberto (comum com o modelo 3D na memória), um campo guardado se perderia
    // e o arquivo sairia com 0 KB. Por isso o passo 2 recebe os dados depois que o app volta à tela.
    @PluginMethod
    public void pickSaveTarget(PluginCall call) {
        String filename = call.getString("filename", "arquivo");
        String mime = call.getString("mime", "application/octet-stream");
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        startActivityForResult(call, intent, "pickResult");
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("cancelado");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("uri", data.getData().toString());
        call.resolve(ret);
    }

    // Passo 2: grava os bytes no destino escolhido e devolve quantos foram escritos (0 vira erro no JavaScript).
    @PluginMethod
    public void writeFile(PluginCall call) {
        String uriText = call.getString("uri");
        String data = call.getString("data");
        if (uriText == null || uriText.isEmpty() || data == null || data.isEmpty()) {
            call.reject("sem destino ou sem dados");
            return;
        }
        byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("dados inválidos");
            return;
        }
        OutputStream os = null;
        try {
            os = getContext().getContentResolver().openOutputStream(Uri.parse(uriText), "wt");
            if (os == null) throw new Exception("o local não aceita gravação");
            os.write(bytes);
            os.flush();
            JSObject ret = new JSObject();
            ret.put("bytes", bytes.length);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("erro ao gravar: " + e.getMessage());
        } finally {
            try { if (os != null) os.close(); } catch (Exception ignored) { }
        }
    }
}

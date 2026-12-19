package fr.nyxstudio.nyxcore.web;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Les skins des joueurs en ligne, relayés par le panneau : la scène 3D de la page Joueurs lit les pixels du skin, ce
 * qu'un navigateur peut refuser pour une image d'un autre site. Seules les adresses de textures déjà vérifiées par
 * {@code Sampler.skinUrl} arrivent ici ; elles sont gardées en mémoire (100 au plus).
 */
final class Skins {

    private static final int KEEP = 100;
    private static final int MAX_BYTES = 256 * 1024;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    private final Map<String, byte[]> cache = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
            return size() > KEEP;
        }
    };

    /** Le PNG de ce skin, ou {@code null} s'il n'a pas pu être lu (le panneau dessine alors Steve). */
    byte[] get(String url) throws InterruptedException {
        synchronized (cache) {
            byte[] hit = cache.get(url);
            if (hit != null) {
                return hit;
            }
        }
        try {
            HttpResponse<byte[]> r = http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(5)).build(),
                    HttpResponse.BodyHandlers.ofByteArray());
            byte[] body = r.body();
            if (r.statusCode() != 200 || body.length < 8 || body.length > MAX_BYTES || body[1] != 'P' || body[2] != 'N' || body[3] != 'G') {
                return null;
            }
            synchronized (cache) {
                cache.put(url, body);
            }
            return body;
        } catch (IOException e) {
            return null;
        }
    }
}

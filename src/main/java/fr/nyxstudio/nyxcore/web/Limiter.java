package fr.nyxstudio.nyxcore.web;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Essais ratés (liens faux, mots de passe faux) sur 10 minutes glissantes, par adresse ou par pseudo. Table plafonnée ;
 * une adresse IPv6 compte avec tout son /64.
 */
final class Limiter {

    private static final long WINDOW = 10 * 60_000L;
    private static final int CAP = 10_000;

    private final Map<String, Deque<Long>> tries = new ConcurrentHashMap<>();
    private volatile long lastPurge;

    /** Compte un essai sous cette clé ; vrai si elle en a maintenant plus de {@code max} (ou si la table est pleine). */
    boolean hit(String key, int max) {
        long now = System.currentTimeMillis();
        if (now - lastPurge > 60_000L) {
            lastPurge = now;
            tries.values().removeIf(d -> {
                synchronized (d) {
                    return d.isEmpty() || d.peekLast() < now - WINDOW;
                }
            });
        }
        if (tries.size() >= CAP && !tries.containsKey(key)) {
            return true;
        }
        Deque<Long> d = tries.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (d) {
            while (!d.isEmpty() && d.peekFirst() < now - WINDOW) {
                d.pollFirst();
            }
            if (d.size() > max) {
                return true; // déjà bloqué : on ne rallonge pas la punition à chaque essai
            }
            d.addLast(now);
            return d.size() > max;
        }
    }

    /** Essai réussi : celui-là ne compte pas. */
    void undo(String key) {
        Deque<Long> d = tries.get(key);
        if (d != null) {
            synchronized (d) {
                d.pollLast();
            }
        }
    }

    static String group(String ip) {
        if (ip.indexOf(':') < 0) {
            return ip;
        }
        String[] parts = ip.split(":");
        return String.join(":", java.util.Arrays.copyOf(parts, Math.min(4, parts.length)));
    }
}

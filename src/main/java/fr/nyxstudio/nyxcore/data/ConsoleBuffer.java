package fr.nyxstudio.nyxcore.data;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Property;

/**
 * Les 500 dernières lignes de la console, numérotées, pour la page Console du panneau. Un appender Log4j accroché au
 * journal racine du serveur ; retiré à l'arrêt du plugin.
 */
public final class ConsoleBuffer {

    public record Line(long seq, long time, String level, String source, String text) { }

    private static final int MAX = 500;
    /** Un lien /nyx panel écrit dans la console ne doit pas se lire dans la page Console (droit « console » seul). */
    private static final Pattern TOKEN = Pattern.compile("(/login\\?t=)[A-Za-z0-9_-]+");
    private static final Pattern CODES = Pattern.compile("\u001B\\[[;\\d]*m|§[0-9a-fk-orx]", Pattern.CASE_INSENSITIVE);

    private final ArrayDeque<Line> lines = new ArrayDeque<>();
    private long seq;
    private Appender appender;

    public void attach() {
        appender = new Appender();
        appender.start();
        ((Logger) LogManager.getRootLogger()).addAppender(appender);
    }

    public void detach() {
        if (appender != null) {
            ((Logger) LogManager.getRootLogger()).removeAppender(appender);
            appender.stop();
        }
    }

    /** Lignes arrivées après {@code since} (toutes si 0), 300 au plus. */
    public List<Line> since(long since) {
        synchronized (lines) {
            List<Line> out = new ArrayList<>();
            for (Line l : lines) {
                if (l.seq() > since) {
                    out.add(l);
                }
            }
            return out.size() > 300 ? out.subList(out.size() - 300, out.size()) : out;
        }
    }

    private void add(LogEvent e) {
        String text = TOKEN.matcher(CODES.matcher(e.getMessage().getFormattedMessage()).replaceAll("")).replaceAll("$1…");
        String name = e.getLoggerName();
        String source = name == null || name.isEmpty() ? "Server" : name.substring(name.lastIndexOf('.') + 1);
        synchronized (lines) {
            lines.addLast(new Line(++seq, e.getTimeMillis(), e.getLevel().name(), source, text));
            while (lines.size() > MAX) {
                lines.removeFirst();
            }
        }
    }

    private final class Appender extends AbstractAppender {
        Appender() {
            super("NyxCorePanel", null, null, false, Property.EMPTY_ARRAY);
        }

        @Override
        public void append(LogEvent event) {
            add(event);
        }
    }
}

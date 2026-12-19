package fr.nyxstudio.nyxcore.integrations;

import net.milkbowl.vault.economy.Economy;
import net.milkbowl.vault.economy.EconomyResponse;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.plugin.RegisteredServiceProvider;

/** Économie par Vault : le fournisseur (EssentialsX, CMI…) est relu à chaque appel, il peut s'inscrire après NyxCore. */
final class VaultMoney implements Integrations.Money {

    static final VaultMoney INSTANCE = new VaultMoney();

    private static Economy eco() {
        RegisteredServiceProvider<Economy> r = Bukkit.getServicesManager().getRegistration(Economy.class);
        return r == null ? null : r.getProvider();
    }

    static boolean ready() {
        return eco() != null;
    }

    @Override
    public String provider() {
        Economy e = eco();
        return e == null ? null : e.getName();
    }

    @Override
    public double balance(OfflinePlayer p) {
        return eco().getBalance(p);
    }

    @Override
    public String format(double amount) {
        return eco().format(amount);
    }

    @Override
    public String deposit(OfflinePlayer p, double amount) {
        EconomyResponse r = eco().depositPlayer(p, amount);
        return r.transactionSuccess() ? null : "economy";
    }

    @Override
    public String withdraw(OfflinePlayer p, double amount) {
        Economy e = eco();
        if (!e.has(p, amount)) {
            return "funds";
        }
        EconomyResponse r = e.withdrawPlayer(p, amount);
        return r.transactionSuccess() ? null : "economy";
    }
}

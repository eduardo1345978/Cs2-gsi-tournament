// ============================================================================
//  Rules.cs — PRAVIDLÁ: "komu" sa "čo" zapne
//
//  Pravidlo = jeden modifikátor + hodnota + cieľ (všetci / tím / hráči /
//  náhodný hráč). Z pravidiel sa pre každého hráča vypočítajú jeho
//  "efektívne" nastavenia (EffectiveMods). Tento súbor nevolá nič z hry,
//  takže sa dá testovať aj mimo servera.
// ============================================================================
using System.Text.Json;
using System.Text.Json.Serialization;

namespace FunServer;

public class RuleTarget
{
    /// all | t | ct | players | random
    public string Type { get; set; } = "all";
    /// kľúče hráčov (SteamID alebo "bot:Meno") pre Type = players
    public List<string> Players { get; set; } = new();
    /// koľko náhodných hráčov (Type = random)
    public int Count { get; set; } = 1;
    /// tajné = neoznamuje sa v chate a v paneli je skryté, kto to má
    public bool Secret { get; set; }
}

public class Rule
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Mod { get; set; } = "";
    public double Value { get; set; }
    public string? Option { get; set; }
    public RuleTarget Target { get; set; } = new();
    public bool Enabled { get; set; } = true;
    /// ako dlho platí: forever = natrvalo, round = do konca kola, game = do zmeny mapy
    public string Duration { get; set; } = "forever";
    /// pravidlá vytvorené chaos módom sa na konci kola zmažú
    public bool FromChaos { get; set; }

    /// vylosovaní hráči pre Type=random (losuje sa každé kolo)
    [JsonIgnore] public HashSet<string> Rolled { get; set; } = new();
}

/// Minimálne info o hráčovi, ktoré pravidlá potrebujú.
public record PlayerRef(string Key, string Name, int Team, int Kills, int Deaths, bool Alive);

/// Efektívne nastavenia jedného hráča: id modifikátora -> hodnota.
public class EffectiveMods
{
    public readonly Dictionary<string, double> Values = new();
    public readonly Dictionary<string, string> Options = new();
    /// Ktoré modifikátory pochádzajú z tajných pravidiel (nezobrazovať ostatným)
    public readonly HashSet<string> SecretMods = new();

    public bool Has(string id) => Values.ContainsKey(id);
    public double Get(string id, double fallback) => Values.TryGetValue(id, out var v) ? v : fallback;
    public double Pct(string id) => Get(id, 100) / 100.0; // percentá -> násobič (100 % = 1.0)
}

public class RuleStore
{
    public List<Rule> Rules { get; set; } = new();
    public Dictionary<string, double> Globals { get; set; } = new();
    public Dictionary<string, string> GlobalOptions { get; set; } = new();

    private static readonly Random Rng = new();

    // -------------------------------------------------------------- výpočet
    public static bool Matches(Rule r, PlayerRef p) => r.Target.Type switch
    {
        "all" => true,
        "t" => p.Team == 2,
        "ct" => p.Team == 3,
        "players" => r.Target.Players.Contains(p.Key),
        "random" => r.Rolled.Contains(p.Key),
        _ => false
    };

    /// Pre každého hráča spočíta, čo má zapnuté. Neskoršie pravidlo prepíše skoršie
    /// (okrem násobičov poškodenia, tie sa násobia).
    public Dictionary<string, EffectiveMods> Compute(IReadOnlyList<PlayerRef> players)
    {
        var result = players.ToDictionary(p => p.Key, _ => new EffectiveMods());
        foreach (var rule in Rules.Where(r => r.Enabled && Catalog.ById.ContainsKey(r.Mod)))
        {
            var def = Catalog.ById[rule.Mod];
            if (def.Global) continue;
            foreach (var p in players.Where(p => Matches(rule, p)))
            {
                var eff = result[p.Key];
                if ((rule.Mod == "dmg_out" || rule.Mod == "dmg_in") && eff.Values.TryGetValue(rule.Mod, out var prev))
                    eff.Values[rule.Mod] = prev * rule.Value / 100.0;
                else
                    eff.Values[rule.Mod] = def.Kind == ModKind.Toggle ? 1 : rule.Value;
                if (rule.Option != null) eff.Options[rule.Mod] = rule.Option;
                if (rule.Target.Secret) eff.SecretMods.Add(rule.Mod); else eff.SecretMods.Remove(rule.Mod);
            }
        }
        ApplyAutoBalance(players, result);
        return result;
    }

    /// Auto-vyrovnávanie: najlepší podľa (killy - smrti) dostane menej poškodenia, najhorší viac.
    private void ApplyAutoBalance(IReadOnlyList<PlayerRef> players, Dictionary<string, EffectiveMods> result)
    {
        if (!Globals.TryGetValue("autobalance", out var strength) || players.Count < 2) return;
        var ranked = players.OrderByDescending(p => p.Kills - p.Deaths).ToList();
        var best = ranked.First();
        var worst = ranked.Last();
        if (best.Kills - best.Deaths == worst.Kills - worst.Deaths) return; // všetci rovnako
        double f = strength / 100.0;
        Mul(result[best.Key], "dmg_out", 1 - f);
        Mul(result[best.Key], "dmg_in", 1 + f);
        Mul(result[worst.Key], "dmg_out", 1 + f);
        Mul(result[worst.Key], "dmg_in", 1 - f);
        result[best.Key].Values["_balanced"] = -1;
        result[worst.Key].Values["_balanced"] = 1;
    }

    private static void Mul(EffectiveMods e, string id, double factor) =>
        e.Values[id] = e.Get(id, 100) * factor;

    // ------------------------------------------------------- losovanie a chaos
    /// Zavolá sa na začiatku kola: vylosuje hráčov pre "random" pravidlá a vytvorí chaos pravidlá.
    public List<string> NewRound(IReadOnlyList<PlayerRef> players)
    {
        var messages = new List<string>();
        Rules.RemoveAll(r => r.FromChaos || r.Duration == "round"); // skončilo kolo

        foreach (var r in Rules.Where(r => r.Target.Type == "random"))
            r.Rolled = players.OrderBy(_ => Rng.Next()).Take(Math.Max(1, r.Target.Count)).Select(p => p.Key).ToHashSet();

        if (Globals.TryGetValue("chaos", out var count) && players.Count > 0)
        {
            for (int i = 0; i < (int)count; i++)
            {
                var (mod, value) = Catalog.ChaosPool[Rng.Next(Catalog.ChaosPool.Length)];
                bool everyone = Rng.NextDouble() < 0.3;
                var rule = new Rule
                {
                    Mod = mod, Value = value, FromChaos = true,
                    Target = new RuleTarget { Type = everyone ? "all" : "random", Count = 1 }
                };
                if (!everyone) rule.Rolled = new() { players[Rng.Next(players.Count)].Key };
                Rules.Add(rule);
                var def = Catalog.ById[mod];
                var who = everyone ? "VŠETCI" : players.First(p => rule.Rolled.Contains(p.Key)).Name;
                messages.Add($"🌀 CHAOS: {who} → {def.Icon} {def.Name}{ValueText(def, value)}");
            }
        }
        return messages;
    }

    public static string ValueText(ModDef def, double v) => def.Kind switch
    {
        ModKind.Toggle => "",
        ModKind.Select => "",
        _ => $" ({v:0.#}{(def.Unit.StartsWith('%') ? "%" : " " + def.Unit)})"
    };

    /// Nová mapa = nová hra: zmažú sa pravidlá "na kolo" aj "na hru".
    public void NewGame() => Rules.RemoveAll(r => r.FromChaos || r.Duration != "forever");

    // ------------------------------------------------------------- ukladanie
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true
    };

    public void Save(string path)
    {
        try { File.WriteAllText(path, JsonSerializer.Serialize(this, JsonOpts)); }
        catch { /* uloženie nie je kritické */ }
    }

    public static RuleStore Load(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                var s = JsonSerializer.Deserialize<RuleStore>(File.ReadAllText(path), JsonOpts) ?? new RuleStore();
                s.Rules.RemoveAll(r => r.FromChaos || r.Duration != "forever");
                return s;
            }
        }
        catch { /* poškodený súbor -> začneme odznova */ }
        return new RuleStore();
    }
}

// ============================================================================
//  FunServerPlugin.cs — HLAVNÝ SÚBOR PLUGINU
//
//  Plugin reaguje na udalosti hry (spawn, zásah, výstrel, smrť, začiatok
//  kola...) a každý "tick" (64x za sekundu) upravuje hráčov podľa toho,
//  aké modifikátory majú zapnuté. Nastavenia prichádzajú z webového panela.
//
//  Dôležité pravidlo: s hrou sa smie pracovať LEN z hlavného vlákna hry.
//  Webový panel beží v inom vlákne, preto svoje požiadavky dáva do fronty
//  (_mainQueue) a tú spracujeme v OnTick.
// ============================================================================
using System.Collections.Concurrent;
using System.Drawing;
using System.Text.Json;
using System.Text.Json.Serialization;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Core.Attributes.Registration;
using CounterStrikeSharp.API.Modules.Commands;
using CounterStrikeSharp.API.Modules.Cvars;
using CounterStrikeSharp.API.Modules.Timers;
using CounterStrikeSharp.API.Modules.Utils;

namespace FunServer;

public class FunConfig : BasePluginConfig
{
    [JsonPropertyName("PanelPort")] public int PanelPort { get; set; } = 8095;
    [JsonPropertyName("PanelPassword")] public string PanelPassword { get; set; } = "";
    /// Verejná adresa servera pre kamarátov, napr. "85.123.45.67:27015" alebo Tailscale IP.
    [JsonPropertyName("JoinAddress")] public string JoinAddress { get; set; } = "";
    /// Heslo na vstup do hry (sv_password). Prázdne = bez hesla.
    [JsonPropertyName("ServerPassword")] public string ServerPassword { get; set; } = "";
    /// Port turnajového programu (Cs2-gsi-tournament), 0 = nezobrazovať odkaz.
    [JsonPropertyName("TournamentPort")] public int TournamentPort { get; set; } = 3000;
}

public class FunServerPlugin : BasePlugin, IPluginConfig<FunConfig>
{
    public override string ModuleName => "Yplay";
    public override string ModuleVersion => "1.0.0";
    public override string ModuleAuthor => "Šimon";
    public override string ModuleDescription => "Fun modifikátory a webový panel pre kamarátsky server";

    public FunConfig Config { get; set; } = new();

    private RuleStore _store = new();
    private Dictionary<string, EffectiveMods> _eff = new();
    private readonly GlowManager _glows = new();
    private WebPanel? _web;
    private readonly ConcurrentQueue<Action> _mainQueue = new();
    private static readonly Random Rng = new();
    private static readonly EffectiveMods NoMods = new();
    private string _statePath = "";
    private bool _damageHookOk;
    private long _tick;
    private string _rouletteWeapon = "weapon_ak47";
    public volatile string StateJson = "{}";

    // stav jednotlivých hráčov (kľúč = slot)
    private readonly Dictionary<int, int> _outlineTarget = new();   // strelec -> obkreslený nepriateľ
    private readonly Dictionary<int, int> _jumpsUsed = new();
    private readonly Dictionary<int, PlayerButtons> _lastButtons = new();
    private readonly Dictionary<int, bool> _pendingMiss = new();
    private readonly Dictionary<int, float> _frozenUntil = new();
    private readonly Dictionary<int, float> _lastHitTime = new();
    private readonly Dictionary<int, Queue<System.Numerics.Vector3>> _posHistory = new();
    private readonly Dictionary<int, (double p, double y)> _lastSetAngles = new();
    private readonly Dictionary<int, float> _nextSneeze = new();
    private readonly Dictionary<int, int> _appliedAlpha = new();
    private readonly HashSet<int> _speedTouched = new();
    private readonly HashSet<int> _gravityTouched = new();
    private readonly HashSet<int> _sizeTouched = new();

    public void OnConfigParsed(FunConfig config)
    {
        if (string.IsNullOrWhiteSpace(config.PanelPassword))
        {
            // Bez hesla by panel mohol ovládať ktokoľvek -> vygenerujeme náhodné.
            config.PanelPassword = Guid.NewGuid().ToString("N")[..6];
            Console.WriteLine($"[Yplay] V configu nie je heslo, dočasné heslo panela: {config.PanelPassword}");
        }
        Config = config;
    }

    // ===================================================================== START
    public override void Load(bool hotReload)
    {
        _statePath = Path.Combine(ModuleDirectory, "state.json");
        _store = RuleStore.Load(_statePath);

        RegisterEventHandler<EventRoundStart>(OnRoundStart);
        RegisterEventHandler<EventPlayerSpawn>(OnPlayerSpawn);
        RegisterEventHandler<EventPlayerDeath>(OnPlayerDeath);
        RegisterEventHandler<EventPlayerHurt>(OnPlayerHurt);
        RegisterEventHandler<EventWeaponFire>(OnWeaponFire);
        RegisterEventHandler<EventPlayerDisconnect>(OnDisconnect);
        RegisterEventHandler<EventPlayerBlind>((ev, _) =>
        {
            var p = ev.Userid;
            if (p != null && E(p).Has("gl_flash"))
                Server.NextFrame(() =>
                {
                    var pawn = AlivePawn(p);
                    if (pawn == null) return;
                    pawn.FlashDuration *= (float)E(p).Pct("gl_flash");
                    Utilities.SetStateChanged(pawn, "CCSPlayerPawnBase", "m_flFlashDuration");
                });
            return HookResult.Continue;
        });

        RegisterListener<Listeners.OnTick>(OnTick);
        RegisterListener<Listeners.CheckTransmit>(OnCheckTransmit);
        RegisterListener<Listeners.OnMapStart>(_ =>
        {
            _glows.RemoveAll();
            _store.NewGame(); // pravidlá "na hru" končia so zmenou mapy
            Server.NextFrame(() => { ApplyGlobals(); Recompute(); });
            if (_lobbyPending) { _lobbyPending = false; AddTimer(3f, LobbyStart); }
        });

        // Listener na poškodenie: zavolá sa PRED tým, ako hra uberie HP, a môžeme ho zmeniť
        // alebo úplne zrušiť (vrátime HookResult.Handled).
        RegisterListener<Listeners.OnEntityTakeDamagePre>(OnTakeDamage);
        _damageHookOk = true;

        AddTimer(1.0f, OnSecond, TimerFlags.REPEAT);
        AddTimer(0.3f, BuildSnapshot, TimerFlags.REPEAT);

        _web = new WebPanel(Config.PanelPort, Config.PanelPassword, this);
        _web.Start();
        Console.WriteLine($"[Yplay] Panel beží na http://<IP-servera>:{Config.PanelPort}  heslo: {Config.PanelPassword}");

        Server.NextFrame(() => { ApplyGlobals(); Recompute(); });
    }

    public override void Unload(bool hotReload)
    {
        _web?.Stop();
        _glows.RemoveAll();
        _store.Save(_statePath);
    }

    // =============================================================== POMÔCKY
    public static string KeyOf(CCSPlayerController p) => p.IsBot ? "bot:" + p.PlayerName : p.SteamID.ToString();

    private static List<CCSPlayerController> Players() =>
        Utilities.GetPlayers().Where(p => p is { IsValid: true, IsHLTV: false }
            && p.Connected == PlayerConnectedState.Connected).ToList();

    private static CCSPlayerPawn? AlivePawn(CCSPlayerController? p)
    {
        if (p == null || !p.IsValid || !p.PawnIsAlive) return null;
        var pawn = p.PlayerPawn.Value;
        return pawn != null && pawn.IsValid && pawn.Health > 0 ? pawn : null;
    }

    private EffectiveMods E(CCSPlayerController? p) =>
        p != null && _eff.TryGetValue(KeyOf(p), out var e) ? e : NoMods;

    private static PlayerRef Ref(CCSPlayerController p)
    {
        var stats = p.ActionTrackingServices?.MatchStats;
        return new PlayerRef(KeyOf(p), p.PlayerName, (int)p.Team, stats?.Kills ?? 0, stats?.Deaths ?? 0, p.PawnIsAlive);
    }

    private void Recompute() => _eff = _store.Compute(Players().Select(Ref).ToList());

    /// Hlášky v chate a v strede obrazovky sú predvolene VYPNUTÉ, aby nikto nič netušil.
    /// Zapínajú sa globálnym nastavením "Hlášky v hre" (g_hints).
    private bool Hints => _store.Globals.ContainsKey("g_hints");

    private void Chat(string msg) { if (Hints) ChatAlways(msg); }
    private static void ChatAlways(string msg) => Server.PrintToChatAll($" {ChatColors.Gold}[Yplay]{ChatColors.Default} {msg}");
    private void Hint(CCSPlayerController p, string msg) { if (Hints && p.IsValid) p.PrintToCenter(msg); }

    /// Uberie hráčovi HP "ručne" (bez hooku). Pri smrti pripíše kill útočníkovi.
    private void DealDamage(CCSPlayerController? attacker, CCSPlayerController victim, int dmg, string reason)
    {
        var pawn = AlivePawn(victim);
        if (pawn == null || dmg <= 0) return;
        int hp = pawn.Health - dmg;
        if (hp <= 0)
        {
            pawn.CommitSuicide(false, true);
            if (attacker != null && attacker.IsValid && attacker.Slot != victim.Slot)
            {
                var stats = attacker.ActionTrackingServices?.MatchStats;
                if (stats != null) stats.Kills++;
                attacker.Score += 2;
                Utilities.SetStateChanged(attacker, "CCSPlayerController", "m_iScore");
                Chat($"{ChatColors.Red}{attacker.PlayerName}{ChatColors.Default} ☠ {victim.PlayerName} {reason}");
                var heal = E(attacker).Get("killheal", 0);
                if (heal > 0) Heal(attacker, (int)heal);
            }
            else Chat($"☠ {victim.PlayerName} {reason}");
        }
        else
        {
            pawn.Health = hp;
            Utilities.SetStateChanged(pawn, "CBaseEntity", "m_iHealth");
        }
    }

    private void Heal(CCSPlayerController p, int amount)
    {
        var pawn = AlivePawn(p);
        if (pawn == null) return;
        int cap = Math.Max(100, (int)E(p).Get("hp", 100));
        pawn.Health = Math.Min(cap, pawn.Health + amount);
        Utilities.SetStateChanged(pawn, "CBaseEntity", "m_iHealth");
    }

    private static void Push(CCSPlayerPawn pawn, double vx, double vy, double vz)
    {
        var v = pawn.AbsVelocity;
        pawn.Teleport(velocity: new Vector((float)(v.X + vx), (float)(v.Y + vy), (float)(v.Z + vz)));
    }

    // ======================================================= GLOBÁLNE NASTAVENIA
    private string WeaponMode => _store.GlobalOptions.GetValueOrDefault("weaponmode", "normal");
    private bool G(string id) => _store.Globals.ContainsKey(id);

    /// Odkaz, ktorý otvorí CS2 a pripojí sa na server (ako tlačidlo "Hrať" na Xplay).
    public string SteamUrl => string.IsNullOrEmpty(Config.ServerPassword)
        ? $"steam://connect/{Config.JoinAddress}"
        : $"steam://connect/{Config.JoinAddress}/{Uri.EscapeDataString(Config.ServerPassword)}";
    public string ConsoleConnect => string.IsNullOrEmpty(Config.ServerPassword)
        ? $"connect {Config.JoinAddress}"
        : $"connect {Config.JoinAddress}; password {Config.ServerPassword}";
    public volatile string JoinMap = "";
    public volatile int JoinPlayers;

    // Yplay mení serverové nastavenia (cvary) len keď niečo zapneš.
    // Pôvodnú hodnotu (napr. z turnaj.cfg) si zapamätá a po vypnutí ju vráti.
    private readonly Dictionary<string, string> _origCvars = new();

    private static string? ReadCvar(string name)
    {
        var cv = ConVar.Find(name);
        if (cv == null) return null;
        try
        {
            return cv.Type switch
            {
                ConVarType.Bool => cv.GetPrimitiveValue<bool>() ? "1" : "0",
                ConVarType.Int32 => cv.GetPrimitiveValue<int>().ToString(),
                ConVarType.Float32 => cv.GetPrimitiveValue<float>().ToString(System.Globalization.CultureInfo.InvariantCulture),
                _ => cv.StringValue
            };
        }
        catch { return null; }
    }

    private void SetCvar(string name, string value)
    {
        if (!_origCvars.ContainsKey(name) && ReadCvar(name) is { } orig) _origCvars[name] = orig;
        Server.ExecuteCommand($"{name} \"{value}\"");
    }

    private void RestoreCvar(string name)
    {
        if (_origCvars.Remove(name, out var v)) Server.ExecuteCommand($"{name} \"{v}\"");
    }

    private void Toggle(string globalId, string cvar, string onValue)
    {
        if (G(globalId)) SetCvar(cvar, onValue); else RestoreCvar(cvar);
    }

    private void ApplyGlobals()
    {
        Toggle("g_hsonly", "mp_damage_headshot_only", "1");
        Toggle("g_bhop", "sv_autobunnyhopping", "1");
        Toggle("g_bhop", "sv_enablebunnyhopping", "1");
        Toggle("g_ff", "mp_friendlyfire", "1");
        Toggle("g_buyanywhere", "mp_buy_anywhere", "1");
        // pri zbraňovom móde sa nedá kupovať
        if (WeaponMode != "normal") SetCvar("mp_buytime", "0"); else RestoreCvar("mp_buytime");
        if (!G("g_bots")) Server.ExecuteCommand("bot_quota 0; bot_kick");
    }

    // ================================================================ UDALOSTI
    private HookResult OnRoundStart(EventRoundStart ev, GameEventInfo info)
    {
        var refs = Players().Select(Ref).ToList();
        var chaosMsgs = _store.NewRound(refs);
        Recompute();
        _outlineTarget.Clear();
        _glows.RemoveAll();

        var guns = new[] { "weapon_ak47", "weapon_awp", "weapon_deagle", "weapon_negev", "weapon_nova",
                           "weapon_ssg08", "weapon_p90", "weapon_m249", "weapon_sawedoff", "weapon_revolver" };
        _rouletteWeapon = guns[Rng.Next(guns.Length)];
        if (WeaponMode == "roulette") Chat($"🎰 Ruleta: toto kolo má každý {ChatColors.Lime}{_rouletteWeapon.Replace("weapon_", "").ToUpper()}");

        foreach (var m in chaosMsgs) Chat(m);
        if (G("announce")) Announce(refs);

        // bonus peniaze
        foreach (var p in Players())
        {
            var money = E(p).Get("money", 0) - E(p).Get("gl_money", 0);
            if (money != 0 && p.InGameMoneyServices != null)
            {
                p.InGameMoneyServices.Account = Math.Clamp(p.InGameMoneyServices.Account + (int)money, 0, 65000);
                Utilities.SetStateChanged(p, "CCSPlayerController", "m_pInGameMoneyServices");
            }
        }
        _store.Save(_statePath);
        return HookResult.Continue;
    }

    private void Announce(List<PlayerRef> refs)
    {
        foreach (var r in _store.Rules.Where(r => r.Enabled && !r.FromChaos && !r.Target.Secret))
        {
            if (!Catalog.ById.TryGetValue(r.Mod, out var def) || def.Global) continue;
            string who = r.Target.Type switch
            {
                "all" => "Všetci",
                "t" => "Tím T",
                "ct" => "Tím CT",
                "random" => string.Join(", ", refs.Where(p => r.Rolled.Contains(p.Key)).Select(p => p.Name)),
                _ => string.Join(", ", refs.Where(p => r.Target.Players.Contains(p.Key)).Select(p => p.Name)),
            };
            if (who.Length > 0) ChatAlways($"{who} → {def.Icon} {def.Name}{RuleStore.ValueText(def, r.Value)}");
        }
    }

    private HookResult OnPlayerSpawn(EventPlayerSpawn ev, GameEventInfo info)
    {
        var p = ev.Userid;
        if (p == null || !p.IsValid) return HookResult.Continue;
        int slot = p.Slot;
        _jumpsUsed.Remove(slot);
        _frozenUntil.Remove(slot);
        _appliedAlpha.Remove(slot);
        _glows.RemovePlayer(slot);
        // Hra po spawne ešte sama nastavuje HP a zbrane, preto počkáme chvíľu.
        AddTimer(0.15f, () => { if (p.IsValid) { Recompute(); ApplySpawn(p); } });
        return HookResult.Continue;
    }

    private void ApplySpawn(CCSPlayerController p)
    {
        var pawn = AlivePawn(p);
        if (pawn == null) return;
        var e = E(p);

        if (e.Has("hp"))
        {
            int hp = (int)e.Get("hp", 100);
            pawn.MaxHealth = Math.Max(100, hp);
            pawn.Health = hp;
            Utilities.SetStateChanged(pawn, "CBaseEntity", "m_iHealth");
            Utilities.SetStateChanged(pawn, "CBaseEntity", "m_iMaxHealth");
        }
        if (e.Has("armor")) p.GiveNamedItem("item_assaultsuit");
        GiveModeWeapons(p, pawn);
        if (e.Options.TryGetValue("givegun", out var gun)) p.GiveNamedItem(gun);
        ApplyLive(p);
    }

    private void GiveModeWeapons(CCSPlayerController p, CCSPlayerPawn pawn)
    {
        string mode = WeaponMode;
        if (mode == "normal") return;
        string[] pistols = { "weapon_glock", "weapon_usp_silencer", "weapon_p250", "weapon_fiveseven", "weapon_tec9", "weapon_cz75a", "weapon_deagle", "weapon_revolver", "weapon_elite" };
        string[] shotguns = { "weapon_nova", "weapon_xm1014", "weapon_mag7", "weapon_sawedoff" };
        string[] everything = { "weapon_ak47", "weapon_m4a1", "weapon_awp", "weapon_ssg08", "weapon_deagle", "weapon_p90", "weapon_negev",
                                "weapon_nova", "weapon_mp7", "weapon_galilar", "weapon_famas", "weapon_scar20", "weapon_bizon", "weapon_revolver" };
        string? gun = mode switch
        {
            "pistols" => pistols[Rng.Next(pistols.Length)],
            "deagle" => "weapon_deagle",
            "awp" => "weapon_awp",
            "scout" => "weapon_ssg08",
            "shotguns" => shotguns[Rng.Next(shotguns.Length)],
            "nades" => "weapon_hegrenade",
            "negev" => "weapon_negev",
            "roulette" => _rouletteWeapon,
            "roulette_each" => everything[Rng.Next(everything.Length)],
            _ => null // knife
        };

        // Odoberieme zbrane, ale bombu vrátime, aby sa dalo hrať na bombových mapách.
        bool hadC4 = pawn.WeaponServices?.MyWeapons.Any(w => w.Value?.DesignerName == "weapon_c4") ?? false;
        p.RemoveWeapons();
        p.GiveNamedItem("weapon_knife");
        if (gun != null) p.GiveNamedItem(gun);
        if (hadC4) p.GiveNamedItem("weapon_c4");
    }

    private HookResult OnPlayerDeath(EventPlayerDeath ev, GameEventInfo info)
    {
        var victim = ev.Userid;
        if (victim == null || !victim.IsValid) return HookResult.Continue;
        _glows.RemovePlayer(victim.Slot);
        foreach (var k in _outlineTarget.Where(kv => kv.Value == victim.Slot).Select(kv => kv.Key).ToList())
            _outlineTarget.Remove(k);

        var attacker = ev.Attacker;
        if (attacker != null && attacker.IsValid && attacker.Slot != victim.Slot)
        {
            var heal = E(attacker).Get("killheal", 0);
            if (heal > 0) Heal(attacker, (int)heal);
        }

        if (E(victim).Has("kamikaze")) Explode(victim);
        Recompute(); // auto-vyrovnávanie sa riadi killami
        return HookResult.Continue;
    }

    private void Explode(CCSPlayerController victim)
    {
        var vp = victim.PlayerPawn.Value;
        if (vp == null || !vp.IsValid) return;
        var o = vp.AbsOrigin;
        if (o == null) return;
        Chat($"💣 {victim.PlayerName} vybuchol!");
        foreach (var other in Players())
        {
            var op = AlivePawn(other);
            if (op?.AbsOrigin == null || other.Slot == victim.Slot) continue;
            var d = Math.Sqrt(Math.Pow(op.AbsOrigin.X - o.X, 2) + Math.Pow(op.AbsOrigin.Y - o.Y, 2) + Math.Pow(op.AbsOrigin.Z - o.Z, 2));
            if (d > 350) continue;
            DealDamage(victim, other, (int)(90 * (1 - d / 350)) + 10, "(kamikadze 💣)");
            if (AlivePawn(other) is { } alive) Push(alive, (op.AbsOrigin.X - o.X) * 2, (op.AbsOrigin.Y - o.Y) * 2, 350);
        }
    }

    private HookResult OnPlayerHurt(EventPlayerHurt ev, GameEventInfo info)
    {
        var victim = ev.Userid;
        var attacker = ev.Attacker;
        if (victim == null || !victim.IsValid || attacker == null || !attacker.IsValid || attacker.Slot == victim.Slot)
            return HookResult.Continue;

        _pendingMiss[attacker.Slot] = false; // trafil
        _lastHitTime[attacker.Slot] = Server.CurrentTime;
        int dmg = ev.DmgHealth;
        var ea = E(attacker);
        var ev2 = E(victim);

        if (ea.Has("vampire")) Heal(attacker, (int)Math.Ceiling(dmg * ea.Pct("vampire")));
        if (ev2.Has("thorns")) DealDamage(victim, attacker, (int)Math.Ceiling(dmg * ev2.Pct("thorns")), "(tŕne 🌵)");
        if (ea.Has("karma")) DealDamage(null, attacker, (int)Math.Ceiling(dmg * ea.Pct("karma")), "(karma 🔁)");
        if (ea.Has("slowmo_hit")) _frozenUntil[victim.Slot] = Server.CurrentTime + 1.5f;

        if (ea.Has("knockback") && AlivePawn(victim) is { } vp && AlivePawn(attacker) is { } ap
            && vp.AbsOrigin != null && ap.AbsOrigin != null)
        {
            double dx = vp.AbsOrigin.X - ap.AbsOrigin.X, dy = vp.AbsOrigin.Y - ap.AbsOrigin.Y;
            double len = Math.Max(1, Math.Sqrt(dx * dx + dy * dy));
            double force = 4 * dmg * ea.Pct("knockback");
            Push(vp, dx / len * force, dy / len * force, 150 + force * 0.4);
        }
        return HookResult.Continue;
    }

    private static bool IsNonGun(string w) =>
        w.Contains("knife") || w.Contains("bayonet") || w.Contains("grenade") || w.Contains("molotov")
        || w.Contains("flashbang") || w.Contains("decoy") || w.Contains("c4") || w.Contains("smoke");

    private HookResult OnWeaponFire(EventWeaponFire ev, GameEventInfo info)
    {
        var p = ev.Userid;
        if (p == null || !p.IsValid) return HookResult.Continue;
        var e = E(p);
        string weapon = ev.Weapon ?? "";
        int slot = p.Slot;

        // granátová vojna: nový granát po hode
        if (WeaponMode == "nades" && weapon.Contains("hegrenade"))
            AddTimer(1.0f, () => { if (AlivePawn(p) != null) p.GiveNamedItem("weapon_hegrenade"); });

        if (IsNonGun(weapon)) return HookResult.Continue;

        if (e.Has("infammo"))
            Server.NextFrame(() =>
            {
                var w = AlivePawn(p)?.WeaponServices?.ActiveWeapon.Value;
                if (w == null || !w.IsValid) return;
                var max = w.VData?.MaxClip1 ?? 30;
                w.Clip1 = Math.Max(max, 1);
                Utilities.SetStateChanged(w, "CBasePlayerWeapon", "m_iClip1");
            });

        if (e.Has("misspenalty"))
        {
            _pendingMiss[slot] = true;
            int penalty = (int)e.Get("misspenalty", 3);
            AddTimer(0.07f, () =>
            {
                if (_pendingMiss.GetValueOrDefault(slot) && p.IsValid)
                {
                    _pendingMiss[slot] = false;
                    DealDamage(null, p, penalty, "(netrafil 🩸)");
                }
            });
        }

        if (e.Has("outline")) OutlineShot(p, e);
        else if (e.Has("silentaim")) SilentAimShot(p, e);

        if (e.Has("shaky") && AlivePawn(p) is { } sp)
        {
            double s = e.Pct("shaky");
            var a = sp.EyeAngles;
            var np = Math.Clamp(a.X + (Rng.NextDouble() * 2 - 1) * 4 * s - 1.5 * s, -89, 89);
            var ny = AimMath.Norm(a.Y + (Rng.NextDouble() * 2 - 1) * 6 * s);
            sp.Teleport(angles: new QAngle((float)np, (float)ny, 0));
        }
        return HookResult.Continue;
    }

    /// Obkreslovanie: výstrel automaticky zasiahne obkresleného nepriateľa s nastavenou šancou.
    private void OutlineShot(CCSPlayerController shooter, EffectiveMods e)
    {
        if (!_outlineTarget.TryGetValue(shooter.Slot, out var tslot)) return;
        var target = Utilities.GetPlayerFromSlot(tslot);
        if (target == null || AlivePawn(target) == null) return;

        if (Rng.NextDouble() * 100 >= e.Get("outline", 40))
        {
            Hint(shooter, "❌ vedľa");
            return;
        }
        MagicHit(shooter, target, e, 0.2, "🎯", "(obkreslovanie 🎯)");
    }

    /// "Magická" guľka: spočíta poškodenie podľa zbrane v ruke a zraní cieľ.
    private void MagicHit(CCSPlayerController shooter, CCSPlayerController target, EffectiveMods e,
        double headChance, string icon, string reason)
    {
        var w = AlivePawn(shooter)?.WeaponServices?.ActiveWeapon.Value;
        int dmg = 30;
        float hsMult = 4;
        if (w != null && w.IsValid && w.VData != null)
        {
            var vd = new CCSWeaponBaseVData(w.VData.Handle);
            dmg = Math.Max(1, vd.Damage) * Math.Max(1, vd.NumBullets); // brokovnica = viac broků
            hsMult = vd.HeadshotMultiplier > 0 ? vd.HeadshotMultiplier : 4;
        }
        dmg = Math.Min(dmg, 120);
        bool head = e.Has("autohs") || Rng.NextDouble() < headChance;
        double total = dmg * (head ? hsMult : 1) * e.Pct("dmg_out") * E(target).Pct("dmg_in");
        if (e.Has("onehit")) total = 999;
        _pendingMiss[shooter.Slot] = false;
        Hint(shooter, head ? $"{icon} HEADSHOT -{(int)total}" : $"{icon} -{(int)total}");
        DealDamage(shooter, target, (int)total, reason);
    }

    /// Tichý aim: ak strela nikoho netrafila, zasiahne nepriateľa v kuželi okolo zameriavača.
    private void SilentAimShot(CCSPlayerController shooter, EffectiveMods e)
    {
        var me = _live.FirstOrDefault(l => l.P.Slot == shooter.Slot);
        if (me == null) return;
        var target = NearestEnemy(me, e.Get("silentaim", 10), out _, out _);
        if (target == null) return;
        float firedAt = Server.CurrentTime;
        int tslot = target.P.Slot;
        AddTimer(0.04f, () =>
        {
            if (!shooter.IsValid || _lastHitTime.GetValueOrDefault(shooter.Slot) >= firedAt) return; // trafil sám
            var t = Utilities.GetPlayerFromSlot(tslot);
            if (t != null && AlivePawn(t) != null) MagicHit(shooter, t, e, 0.3, "🤫", "(tichý aim 🤫)");
        });
    }

    private HookResult OnDisconnect(EventPlayerDisconnect ev, GameEventInfo info)
    {
        if (ev.Userid is { } p)
        {
            _glows.RemovePlayer(p.Slot);
            _outlineTarget.Remove(p.Slot);
            _ready.Remove(KeyOf(p));
            AddTimer(0.5f, LobbyCheck); // odišiel jediný nepripravený -> môže sa začať
        }
        return HookResult.Continue;
    }

    // ============================================================ POŠKODENIE (HOOK)
    private HookResult OnTakeDamage(CBaseEntity ent, CTakeDamageInfo info)
    {
        if (ent == null || !ent.IsValid || ent.DesignerName != "player") return HookResult.Continue;

        var victim = new CCSPlayerPawn(ent.Handle).OriginalController.Value;
        if (victim == null) return HookResult.Continue;

        CCSPlayerController? attacker = null;
        var attEnt = info.Attacker.Value;
        if (attEnt != null && attEnt.IsValid && attEnt.DesignerName == "player")
            attacker = new CCSPlayerPawn(attEnt.Handle).OriginalController.Value;

        bool bullet = (info.BitsDamageType & DamageTypes_t.DMG_BULLET) != 0;
        double dmg = info.Damage;

        if (attacker != null && attacker.Slot != victim.Slot)
        {
            var ea = E(attacker);
            if (bullet && ea.Has("outline")) return HookResult.Handled; // pri obkreslovaní rozhoduje šanca, nie mierenie
            if (ea.Has("hitchance") && Rng.NextDouble() * 100 >= ea.Get("hitchance", 100))
            {
                Hint(attacker, "🎲 smola!");
                return HookResult.Handled;
            }
            if (bullet && ea.Has("gl_unlucky") && Rng.NextDouble() * 100 >= ea.Get("gl_unlucky", 100))
                return HookResult.Handled; // gaslighting: potichu, bez hlášky
            bool head = info.GetHitGroup() == HitGroup_t.HITGROUP_HEAD;
            if (bullet && ea.Has("autohs") && !head) { dmg *= 4; head = true; } // ako headshot
            if (bullet && ea.Has("hsonly") && !head) return HookResult.Handled;
            dmg *= ea.Pct("dmg_out");
            if (ea.Has("onehit")) dmg = 999;
        }
        dmg *= E(victim).Pct("dmg_in");
        info.Damage = (float)dmg;
        return HookResult.Continue;
    }

    // ===================================================================== TICK
    private record Live(CCSPlayerController P, CCSPlayerPawn Pawn, int Team, double X, double Y, double Z, double EyeZ);

    private List<Live> _live = new();

    private void OnTick()
    {
        while (_mainQueue.TryDequeue(out var a))
        {
            try { a(); } catch (Exception ex) { Console.WriteLine($"[Yplay] chyba: {ex.Message}"); }
        }
        _tick++;

        _live = new List<Live>();
        foreach (var p in Players())
        {
            var pawn = AlivePawn(p);
            if (pawn?.AbsOrigin == null) continue;
            var o = pawn.AbsOrigin;
            _live.Add(new Live(p, pawn, (int)p.Team, o.X, o.Y, o.Z, o.Z + (pawn.ViewOffset?.Z ?? 64)));

            // história pozícií pre fake lag (posledných ~25 tickov)
            if (E(p).Has("gl_lag"))
            {
                if (!_posHistory.TryGetValue(p.Slot, out var q)) _posHistory[p.Slot] = q = new Queue<System.Numerics.Vector3>();
                q.Enqueue(new System.Numerics.Vector3(o.X, o.Y, o.Z));
                while (q.Count > 25) q.Dequeue();
            }
        }

        float now = Server.CurrentTime;
        foreach (var L in _live)
        {
            var e = E(L.P);
            int slot = L.P.Slot;

            // --- rýchlosť (+ zmrazenie po zásahu)
            bool frozen = _frozenUntil.TryGetValue(slot, out var until) && until > now;
            if (e.Has("speed") || frozen)
            {
                L.Pawn.VelocityModifier = (float)(e.Pct("speed") * (frozen ? 0.35 : 1));
                Utilities.SetStateChanged(L.Pawn, "CCSPlayerPawn", "m_flVelocityModifier");
                _speedTouched.Add(slot);
            }
            else if (_speedTouched.Remove(slot))
            {
                L.Pawn.VelocityModifier = 1;
                Utilities.SetStateChanged(L.Pawn, "CCSPlayerPawn", "m_flVelocityModifier");
            }

            // --- gravitácia
            if (e.Has("gravity")) { L.Pawn.GravityScale = (float)e.Pct("gravity"); _gravityTouched.Add(slot); }
            else if (_gravityTouched.Remove(slot)) L.Pawn.GravityScale = 1;

            // --- viacnásobný skok
            if (e.Has("doublejump")) DoubleJump(L, (int)e.Get("doublejump", 1));
            _lastButtons[slot] = L.P.Buttons;

            // --- všetko okolo mierenia
            AimTick(L, e, now);

            // --- výber cieľa pre obkreslovanie
            if (_tick % 4 == 0)
            {
                if (e.Has("outline")) PickOutline(L); else _outlineTarget.Remove(slot);
                if (e.Has("ninja")) SetAlpha(L.P, L.Pawn, Speed2D(L.Pawn) < 5 ? 0 : AlphaFor(e));
            }
        }

        if (_tick % 8 == 0) ReconcileGlows();
    }

    private static double Speed2D(CCSPlayerPawn pawn)
    {
        var v = pawn.AbsVelocity;
        return Math.Sqrt(v.X * v.X + v.Y * v.Y);
    }

    private void DoubleJump(Live L, int maxJumps)
    {
        int slot = L.P.Slot;
        bool onGround = (L.Pawn.Flags & 1) != 0; // FL_ONGROUND
        if (onGround) { _jumpsUsed[slot] = 0; return; }
        var last = _lastButtons.GetValueOrDefault(slot);
        bool pressedNow = (L.P.Buttons & PlayerButtons.Jump) != 0 && (last & PlayerButtons.Jump) == 0;
        if (!pressedNow) return;
        int used = _jumpsUsed.GetValueOrDefault(slot);
        if (used >= maxJumps) return;
        _jumpsUsed[slot] = used + 1;
        var v = L.Pawn.AbsVelocity;
        L.Pawn.Teleport(velocity: new Vector(v.X, v.Y, 300));
    }

    private Live? NearestEnemy(Live me, double maxFov, out double pitch, out double yaw)
    {
        pitch = yaw = 0;
        Live? best = null;
        double bestFov = maxFov;
        var ang = me.Pawn.EyeAngles;
        foreach (var o in _live)
        {
            if (o.Team == me.Team || o.P.Slot == me.P.Slot) continue;
            var (p, y) = AimMath.AnglesTo(me.X, me.Y, me.EyeZ, o.X, o.Y, o.EyeZ - 3);
            double fov = AimMath.Fov(ang.X, ang.Y, p, y);
            if (fov < bestFov) { bestFov = fov; best = o; pitch = p; yaw = y; }
        }
        return best;
    }

    /// Najbližší nepriateľ s modifikátorom "Terč" (magnet) v kuželi okolo zameriavača.
    private Live? NearestMagnet(Live me, out double pitch, out double yaw, out double strength)
    {
        pitch = yaw = strength = 0;
        Live? best = null;
        double bestFov = 20;
        var ang = me.Pawn.EyeAngles;
        foreach (var o in _live)
        {
            if (o.Team == me.Team || !E(o.P).Has("magnet")) continue;
            var (p, y) = AimMath.AnglesTo(me.X, me.Y, me.EyeZ, o.X, o.Y, o.EyeZ - 3);
            double fov = AimMath.Fov(ang.X, ang.Y, p, y);
            if (fov < bestFov) { bestFov = fov; best = o; pitch = p; yaw = y; strength = E(o.P).Pct("magnet"); }
        }
        return best;
    }

    /// Všetko, čo hýbe kamerou: aimbot, aimlock, aim repel, terč, opitý, spinbot, obrátená myš.
    /// Výsledné uhly nastavíme naraz jedným Teleportom.
    private void AimTick(Live L, EffectiveMods e, float now)
    {
        int slot = L.P.Slot;
        bool invert = e.Has("invertmouse");
        bool magnetNearby = _tick % 2 == 0 && _live.Any(o => o.Team != L.Team && E(o.P).Has("magnet"));
        bool drift = e.Has("gl_drift") && _tick % 2 == 0;
        if (!invert && !magnetNearby && !drift && !e.Has("aimbot") && !e.Has("aimlock") && !e.Has("aimrepel")
            && !e.Has("drunk") && !e.Has("spinbot"))
        {
            _lastSetAngles.Remove(slot);
            return;
        }

        var ang = L.Pawn.EyeAngles;
        double cp = ang.X, cy = ang.Y;
        bool changed = false;

        // obrátená myš: koľko sa hráč pohol od posledného ticku -> otočíme to opačne
        if (invert && _lastSetAngles.TryGetValue(slot, out var last))
        {
            double dyaw = AimMath.Norm(cy - last.y);
            cy = last.y - dyaw;
            changed = true;
        }

        bool shooting = (L.P.Buttons & PlayerButtons.Attack) != 0;
        if ((e.Has("aimlock") || (e.Has("aimbot") && shooting))
            && NearestEnemy(L, e.Has("aimlock") ? 60 : 35, out var tp, out var ty) != null)
        {
            // pri streľbe berieme silnejší z aimbot/aimlock
            double s = Math.Max(e.Has("aimlock") ? e.Pct("aimlock") : 0, shooting && e.Has("aimbot") ? e.Pct("aimbot") : 0);
            (cp, cy) = AimMath.Toward(cp, cy, tp, ty, Math.Clamp(s * 0.6, 0.03, 1));
            changed = true;
        }
        else if (e.Has("aimrepel") && NearestEnemy(L, 14, out var rp, out var ry) != null)
        {
            (cp, cy) = AimMath.Away(cp, cy, rp, ry, e.Pct("aimrepel") * 0.6, 14);
            changed = true;
        }

        if (magnetNearby && NearestMagnet(L, out var mp, out var my, out var ms) != null)
        {
            (cp, cy) = AimMath.Toward(cp, cy, mp, my, Math.Clamp(ms * 0.25, 0.02, 0.5));
            changed = true;
        }
        if (e.Has("drunk"))
        {
            double s = e.Pct("drunk");
            cy += Math.Sin(now * 1.3 + slot) * 0.45 * s;
            cp += Math.Cos(now * 0.9 + slot) * 0.25 * s;
            changed = true;
        }
        if (drift)
        {
            // pomalé ťahanie jedným smerom; smer sa raz za čas otočí, aby si to nevšimol
            double dir = Math.Sin(now * 0.07 + slot * 2.1) >= 0 ? 1 : -1;
            cy += 0.035 * dir * e.Pct("gl_drift");
            cp += 0.012 * e.Pct("gl_drift");
            changed = true;
        }
        if (e.Has("spinbot"))
        {
            cy += 25 * e.Pct("spinbot");
            changed = true;
        }

        if (!changed) { _lastSetAngles[slot] = (cp, cy); return; }
        cp = Math.Clamp(cp, -89, 89);
        cy = AimMath.Norm(cy);
        _lastSetAngles[slot] = (cp, cy);
        L.Pawn.Teleport(angles: new QAngle((float)cp, (float)cy, 0));
    }

    private void PickOutline(Live L)
    {
        var t = NearestEnemy(L, 25, out _, out _);
        if (t == null) _outlineTarget.Remove(L.P.Slot);
        else _outlineTarget[L.P.Slot] = t.P.Slot;
    }

    // ================================================================ OBRYSY
    private void ReconcileGlows()
    {
        foreach (var S in _live)
        {
            int slot = S.P.Slot;
            bool needWall = E(S.P).Has("beacon")
                || _live.Any(V => V.Team != S.Team && E(V.P).Has("wallhack"));
            if (needWall) _glows.Ensure(S.P, GlowKind.Wall); else _glows.Remove(slot, GlowKind.Wall);

            bool needOutline = _outlineTarget.ContainsValue(slot);
            if (needOutline) _glows.Ensure(S.P, GlowKind.Outline); else _glows.Remove(slot, GlowKind.Outline);
        }
    }

    private void OnCheckTransmit(CCheckTransmitInfoList infoList)
    {
        if (!_glows.All.Any()) return;
        foreach (var (info, viewer) in infoList)
        {
            if (viewer == null || !viewer.IsValid) continue;
            var ve = E(viewer);
            bool viewerAlive = viewer.PawnIsAlive;
            foreach (var (key, g) in _glows.All)
            {
                if (!g.Valid) continue;
                bool see = false;
                if (viewerAlive && key.slot != viewer.Slot)
                {
                    var subject = Utilities.GetPlayerFromSlot(key.slot);
                    bool enemy = subject != null && subject.Team != viewer.Team;
                    see = key.kind == GlowKind.Wall
                        ? enemy && (ve.Has("wallhack") || E(subject).Has("beacon"))
                        : _outlineTarget.TryGetValue(viewer.Slot, out var t) && t == key.slot;
                }
                if (!see)
                {
                    info.TransmitEntities.Remove(g.Glow);
                    info.TransmitEntities.Remove(g.Relay);
                }
            }
        }
    }

    // ======================================================= KAŽDÚ SEKUNDU
    private void OnSecond()
    {
        float now = Server.CurrentTime;
        if (_lobby && !_countdown && (int)now % 6 == 0)
            foreach (var h in Humans().Where(h => !_ready.Contains(KeyOf(h))))
                h.PrintToCenter("🏠 LOBBY – napíš !ready keď si pripravený");
        foreach (var p in Players())
        {
            var pawn = AlivePawn(p);
            if (pawn == null) continue;
            var e = E(p);
            if (e.Has("regen")) Heal(p, (int)e.Get("regen", 3));

            // gaslighting: miznúce náboje
            if (e.Has("gl_ammo") && Rng.NextDouble() < 0.12)
            {
                var w = pawn.WeaponServices?.ActiveWeapon.Value;
                if (w != null && w.IsValid && w.Clip1 > 3)
                {
                    w.Clip1 -= Rng.Next(1, 3);
                    Utilities.SetStateChanged(w, "CBasePlayerWeapon", "m_iClip1");
                }
            }
            // gaslighting: fake lag = vrátime ho na miesto, kde bol pred ~0,4 s
            if (e.Has("gl_lag") && Rng.NextDouble() < 0.18
                && _posHistory.TryGetValue(p.Slot, out var hist) && hist.Count >= 20)
            {
                var old = hist.Peek();
                pawn.Teleport(new Vector(old.X, old.Y, old.Z), null, new Vector(0, 0, 0));
                hist.Clear();
            }
            if (e.Has("sneeze"))
            {
                if (!_nextSneeze.TryGetValue(p.Slot, out var t)) _nextSneeze[p.Slot] = t = now + Rng.Next(4, 10);
                if (now >= t)
                {
                    double a = Rng.NextDouble() * Math.PI * 2;
                    Push(pawn, Math.Cos(a) * 450, Math.Sin(a) * 450, 260);
                    Hint(p, "🤧 HAPČÍ!");
                    _nextSneeze[p.Slot] = now + Rng.Next(6, 15);
                }
            }
        }
    }

    // ====================================== ŽIVÉ ZMENY (veľkosť, neviditeľnosť)
    private static int AlphaFor(EffectiveMods e) => e.Has("invis") ? (int)(255 * e.Get("invis", 100) / 100) : 255;

    private void ApplyLive(CCSPlayerController p)
    {
        var pawn = AlivePawn(p);
        if (pawn == null) return;
        var e = E(p);

        // veľkosť
        if (e.Has("size") || _sizeTouched.Contains(p.Slot))
        {
            float scale = (float)e.Pct("size");
            var skeleton = pawn.CBodyComponent?.SceneNode?.GetSkeletonInstance();
            if (skeleton != null) skeleton.Scale = scale;
            pawn.AcceptInput("SetScale", null, null, scale.ToString(System.Globalization.CultureInfo.InvariantCulture));
            Server.NextFrame(() => { if (pawn.IsValid) Utilities.SetStateChanged(pawn, "CBaseEntity", "m_CBodyComponent"); });
            if (e.Has("size")) _sizeTouched.Add(p.Slot); else _sizeTouched.Remove(p.Slot);
        }

        if (!e.Has("ninja")) SetAlpha(p, pawn, AlphaFor(e));
    }

    private void SetAlpha(CCSPlayerController p, CCSPlayerPawn pawn, int alpha)
    {
        if (_appliedAlpha.TryGetValue(p.Slot, out var cur) && cur == alpha) return;
        _appliedAlpha[p.Slot] = alpha;
        pawn.RenderMode = alpha < 255 ? RenderMode_t.kRenderTransAlpha : RenderMode_t.kRenderNormal;
        pawn.Render = Color.FromArgb(alpha, 255, 255, 255);
        Utilities.SetStateChanged(pawn, "CBaseModelEntity", "m_clrRender");
        if (pawn.WeaponServices != null)
            foreach (var wh in pawn.WeaponServices.MyWeapons)
            {
                var w = wh.Value;
                if (w == null || !w.IsValid) continue;
                w.RenderMode = alpha < 255 ? RenderMode_t.kRenderTransAlpha : RenderMode_t.kRenderNormal;
                w.Render = Color.FromArgb(alpha, 255, 255, 255);
                Utilities.SetStateChanged(w, "CBaseModelEntity", "m_clrRender");
            }
    }

    /// Nové pravidlo počas kola: veci, ktoré sa inak dávajú pri spawne (HP, kevlar, zbraň),
    /// dáme hneď všetkým živým hráčom, ktorých sa týka.
    private void ApplyInstant(List<Rule> rules)
    {
        foreach (var p in Players())
        {
            var pawn = AlivePawn(p);
            if (pawn == null) continue;
            var r = Ref(p);
            foreach (var rule in rules.Where(x => RuleStore.Matches(x, r)))
            {
                switch (rule.Mod)
                {
                    case "hp":
                        pawn.MaxHealth = Math.Max(100, (int)rule.Value);
                        pawn.Health = (int)rule.Value;
                        Utilities.SetStateChanged(pawn, "CBaseEntity", "m_iHealth");
                        Utilities.SetStateChanged(pawn, "CBaseEntity", "m_iMaxHealth");
                        break;
                    case "armor": p.GiveNamedItem("item_assaultsuit"); break;
                    case "givegun" when rule.Option != null: p.GiveNamedItem(rule.Option); break;
                }
            }
        }
    }

    private void ApplyLiveAll()
    {
        foreach (var p in Players()) ApplyLive(p);
    }

    // ==================================================================== LOBBY
    //  Lobby = nekonečná rozcvička. Hráči píšu !ready, keď sú pripravení všetci
    //  (aspoň 2), odpočítame 5 sekúnd a ukončíme rozcvičku = začne zápas.
    private bool _lobby;
    private readonly HashSet<string> _ready = new();
    private bool _countdown;

    // nastavenia lobby (ako "Lobby settings" na Xplay)
    public class LobbySettings
    {
        public string Name { get; set; } = "Yplay lobby";
        public string Map { get; set; } = "de_inferno";
        public string Mode { get; set; } = "competitive";
        public int TeamSize { get; set; } = 5;
        public bool Locked { get; set; } // zamknuté = na vstup treba heslo
    }
    private LobbySettings _lobbyCfg = new();
    private bool _lobbyPending; // lobby sa otvorí po načítaní novej mapy
    public volatile string PublicJson = "{}";

    public static readonly Dictionary<string, (string label, int type, int mode)> Modes = new()
    {
        ["competitive"] = ("5v5 Competitive", 0, 1),
        ["wingman"] = ("2v2 Wingman", 0, 2),
        ["casual"] = ("Casual", 0, 0),
        ["deathmatch"] = ("Deathmatch", 1, 2),
        ["armsrace"] = ("Arms Race", 1, 0),
    };
    public static readonly string[] Maps =
        { "de_inferno", "de_mirage", "de_dust2", "de_nuke", "de_ancient", "de_anubis", "de_vertigo", "de_overpass", "de_train", "cs_office", "cs_italy" };

    private void CreateLobby(LobbySettings cfg)
    {
        _lobbyCfg = cfg;
        if (!Modes.ContainsKey(cfg.Mode)) cfg.Mode = "competitive";
        if (!Maps.Contains(cfg.Map)) cfg.Map = "de_inferno";
        cfg.TeamSize = Math.Clamp(cfg.TeamSize, 1, 10);
        var (_, type, mode) = Modes[cfg.Mode];
        if (cfg.Locked && !string.IsNullOrEmpty(Config.ServerPassword)) SetCvar("sv_password", Config.ServerPassword);
        else RestoreCvar("sv_password");
        SetCvar("mp_autoteambalance", "0"); // tímy si hráči vyberajú sami
        if (Server.MapName == cfg.Map && _lastMode == cfg.Mode)
        {
            LobbyStart(); // netreba meniť mapu
            return;
        }
        _lastMode = cfg.Mode;
        _lobbyPending = true;
        ChatAlways($"🗺️ Prepínam na {cfg.Map} ({Modes[cfg.Mode].label})…");
        Server.ExecuteCommand($"game_type {type}; game_mode {mode}; changelevel {cfg.Map}");
    }
    private string _lastMode = "";

    /// Ako "Join" na Xplay: hráč si vyberie tím.
    private void JoinTeam(CCSPlayerController? p, CsTeam team)
    {
        if (p == null || !p.IsValid) return;
        if (team != CsTeam.Spectator && Players().Count(x => x.Team == team) >= _lobbyCfg.TeamSize && p.Team != team)
        {
            p.PrintToChat($" {ChatColors.Gold}[Yplay]{ChatColors.Default} Tím je plný ({_lobbyCfg.TeamSize}).");
            return;
        }
        p.ChangeTeam(team);
    }

    [ConsoleCommand("css_t", "Prejsť do tímu T")]
    public void OnT(CCSPlayerController? p, CommandInfo c) => JoinTeam(p, CsTeam.Terrorist);
    [ConsoleCommand("css_ct", "Prejsť do tímu CT")]
    public void OnCt(CCSPlayerController? p, CommandInfo c) => JoinTeam(p, CsTeam.CounterTerrorist);
    [ConsoleCommand("css_spec", "Ísť medzi divákov")]
    public void OnSpec(CCSPlayerController? p, CommandInfo c) => JoinTeam(p, CsTeam.Spectator);

    private (int t, int ct) TeamScores()
    {
        int t = 0, ct = 0;
        foreach (var team in Utilities.FindAllEntitiesByDesignerName<CCSTeam>("cs_team_manager"))
        {
            if (team.TeamNum == 2) t = team.Score;
            if (team.TeamNum == 3) ct = team.Score;
        }
        return (t, ct);
    }

    private List<CCSPlayerController> Humans() => Players().Where(p => !p.IsBot && (int)p.Team >= 2).ToList();

    private void LobbyStart()
    {
        _lobby = true;
        _countdown = false;
        _ready.Clear();
        Server.ExecuteCommand("mp_warmup_pausetimer 1; mp_warmup_start");
        ChatAlways($"{ChatColors.Lime}🏠 LOBBY{ChatColors.Default} – keď si pripravený, napíš {ChatColors.Lime}!ready");
    }

    private void LobbyGo(bool forced)
    {
        if (!_lobby || _countdown) return;
        _countdown = true;
        ChatAlways(forced ? "▶ Admin spúšťa zápas!" : "✅ Všetci sú pripravení!");
        for (int i = 5; i >= 1; i--)
        {
            int n = i;
            AddTimer(5 - n, () => { foreach (var p in Humans()) p.PrintToCenter($"Zápas začína o {n}…"); });
        }
        AddTimer(5f, () =>
        {
            if (!_lobby) return;
            _lobby = false;
            _countdown = false;
            Server.ExecuteCommand("mp_warmup_pausetimer 0; mp_warmup_end");
            ChatAlways($"{ChatColors.Lime}🔥 GL HF!");
        });
    }

    private void LobbyCheck()
    {
        if (!_lobby || _countdown) return;
        var humans = Humans();
        if (humans.Count >= 2 && humans.All(p => _ready.Contains(KeyOf(p)))) LobbyGo(false);
    }

    private void SetReady(CCSPlayerController? p, bool ready)
    {
        if (p == null || !p.IsValid) return;
        if (!_lobby) { p.PrintToChat($" {ChatColors.Gold}[Yplay]{ChatColors.Default} Teraz nie je lobby."); return; }
        if (ready) _ready.Add(KeyOf(p)); else _ready.Remove(KeyOf(p));
        var humans = Humans();
        ChatAlways($"{(ready ? "✅" : "⏳")} {p.PlayerName} {(ready ? "je pripravený" : "ešte nie je pripravený")} " +
                   $"({humans.Count(h => _ready.Contains(KeyOf(h)))}/{humans.Count})");
        LobbyCheck();
    }

    [ConsoleCommand("css_ready", "Som pripravený")]
    [ConsoleCommand("css_r", "Som pripravený")]
    public void OnReady(CCSPlayerController? player, CommandInfo cmd) => SetReady(player, true);

    [ConsoleCommand("css_unready", "Ešte nie som pripravený")]
    [ConsoleCommand("css_ur", "Ešte nie som pripravený")]
    public void OnUnready(CCSPlayerController? player, CommandInfo cmd) => SetReady(player, false);

    // =========================================================== PRÍKAZY V HRE
    [ConsoleCommand("css_fun", "Ukáže adresu fun panela")]
    public void OnFunCommand(CCSPlayerController? player, CommandInfo cmd)
    {
        var msg = $"Yplay panel: http://<IP servera>:{Config.PanelPort} (heslo je v konzole servera)";
        if (player == null) Console.WriteLine(msg + $"  heslo: {Config.PanelPassword}");
        else player.PrintToChat($" {ChatColors.Gold}[Yplay]{ChatColors.Default} {msg}");
    }

    [ConsoleCommand("css_funtest", "Pridá boty na skúšanie")]
    public void OnFunTest(CCSPlayerController? player, CommandInfo cmd)
    {
        _store.Globals["g_bots"] = 1; // na skúšanie botov povolíme
        Server.ExecuteCommand("bot_quota_mode normal; bot_quota 6; bot_difficulty 1; mp_autoteambalance 1");
        var msg = "🤖 Pridávam 6 botov. Odobereš ich: bot_kick";
        if (player == null) Console.WriteLine(msg); else player.PrintToChat($" {ChatColors.Gold}[Yplay]{ChatColors.Default} {msg}");
    }

    [ConsoleCommand("css_fundebug", "Vypíše, kto má aké modifikátory")]
    public void OnFunDebug(CCSPlayerController? player, CommandInfo cmd)
    {
        void Out(string line)
        {
            if (player == null) Console.WriteLine(line); else player.PrintToConsole(line);
        }
        Out($"[Yplay] mapa {Server.MapName}, pravidiel {_store.Rules.Count}, globálne: " +
            string.Join(", ", _store.Globals.Keys.Concat(_store.GlobalOptions.Select(kv => kv.Key + "=" + kv.Value))));
        foreach (var p in Players())
        {
            var e = E(p);
            Out($"  {p.PlayerName,-20} tím {(int)p.Team} HP {AlivePawn(p)?.Health ?? 0,4}  " +
                string.Join(" ", e.Values.Select(kv => $"{kv.Key}={kv.Value:0.#}{(e.SecretMods.Contains(kv.Key) ? "🔒" : "")}")));
        }
        if (player != null) player.PrintToChat($" {ChatColors.Gold}[Yplay]{ChatColors.Default} Výpis je v konzole (~).");
    }

    [ConsoleCommand("css_fun_reset", "Vypne všetky fun pravidlá")]
    [CommandHelper(whoCanExecute: CommandUsage.SERVER_ONLY)]
    public void OnFunReset(CCSPlayerController? player, CommandInfo cmd)
    {
        _store.Rules.Clear();
        _store.Globals.Clear();
        _store.GlobalOptions.Clear();
        AfterChange();
        Console.WriteLine("[Yplay] Všetko vypnuté.");
    }

    // ========================================================= API PRE PANEL
    /// Webový panel zavolá túto metódu z iného vlákna; samotná práca prebehne v hlavnom vlákne.
    public Task<string> RunOnMain(Func<string> work)
    {
        var tcs = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        _mainQueue.Enqueue(() =>
        {
            try { tcs.SetResult(work()); }
            catch (Exception e) { tcs.SetResult(JsonSerializer.Serialize(new { error = e.Message })); }
        });
        return tcs.Task;
    }

    private void AfterChange()
    {
        Recompute();
        ApplyGlobals();
        ApplyLiveAll();
        _store.Save(_statePath);
        BuildSnapshot();
    }

    public string HandleApi(string action, JsonElement body)
    {
        string? S(string n) => body.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        double? D(string n) => body.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : null;

        switch (action)
        {
            case "add_rules":
                var added = new List<Rule>();
                foreach (var el in body.GetProperty("rules").EnumerateArray())
                {
                    var r = JsonSerializer.Deserialize<Rule>(el.GetRawText(), ApiJson)!;
                    if (!Catalog.ById.TryGetValue(r.Mod, out var def) || def.Global) continue;
                    r.Id = Guid.NewGuid().ToString("N")[..8];
                    r.Value = Math.Clamp(r.Value, def.Min, def.Max);
                    if (r.Target.Type == "random")
                    {
                        var all = Players().Select(KeyOf).ToList();
                        r.Rolled = all.OrderBy(_ => Rng.Next()).Take(Math.Max(1, r.Target.Count)).ToHashSet();
                    }
                    if (r.Duration is not ("round" or "game")) r.Duration = "forever";
                    _store.Rules.Add(r);
                    added.Add(r);
                }
                Recompute();
                ApplyInstant(added);
                break;
            case "update_rule":
            {
                var r = _store.Rules.FirstOrDefault(x => x.Id == S("id"));
                if (r != null && Catalog.ById.TryGetValue(r.Mod, out var def))
                {
                    if (D("value") is double v) r.Value = Math.Clamp(v, def.Min, def.Max);
                    if (S("option") is string o) r.Option = o;
                    if (body.TryGetProperty("enabled", out var en)) r.Enabled = en.GetBoolean();
                    Recompute();
                    if (r.Enabled) ApplyInstant(new List<Rule> { r }); // HP/zbraň hneď, nie až pri spawne
                }
                break;
            }
            case "delete_rule":
                _store.Rules.RemoveAll(x => x.Id == S("id"));
                break;
            case "clear_player":
            {
                var key = S("player");
                foreach (var r in _store.Rules) r.Target.Players.Remove(key ?? "");
                _store.Rules.RemoveAll(r => r.Target.Type == "players" && r.Target.Players.Count == 0);
                break;
            }
            case "clear_rules":
                _store.Rules.Clear();
                _store.Globals.Clear();
                _store.GlobalOptions.Clear();
                break;
            case "set_global":
            {
                var id = S("mod") ?? "";
                if (!Catalog.ById.TryGetValue(id, out var def) || !def.Global) break;
                bool on = !body.TryGetProperty("on", out var onEl) || onEl.GetBoolean();
                if (def.Kind == ModKind.Select)
                {
                    var opt = S("option") ?? "normal";
                    if (opt == "normal") _store.GlobalOptions.Remove(id); else _store.GlobalOptions[id] = opt;
                }
                else if (!on) _store.Globals.Remove(id);
                else _store.Globals[id] = Math.Clamp(D("value") ?? def.Default, def.Min, def.Max);
                break;
            }
            case "reroll":
                foreach (var r in _store.Rules.Where(r => r.Target.Type == "random"))
                    r.Rolled = Players().Select(KeyOf).OrderBy(_ => Rng.Next()).Take(Math.Max(1, r.Target.Count)).ToHashSet();
                break;
            case "lobby_start":
                LobbyStart();
                break;
            case "lobby_create":
                CreateLobby(JsonSerializer.Deserialize<LobbySettings>(body.GetRawText(), ApiJson) ?? new());
                break;
            case "move_player":
            {
                var who = Players().FirstOrDefault(x => KeyOf(x) == S("player"));
                var team = S("team") switch { "t" => CsTeam.Terrorist, "ct" => CsTeam.CounterTerrorist, _ => CsTeam.Spectator };
                if (who != null) who.ChangeTeam(team);
                break;
            }
            case "lobby_go":
                LobbyGo(true);
                break;
            case "lobby_cancel":
                _lobby = false;
                Server.ExecuteCommand("mp_warmup_pausetimer 0; mp_warmup_end");
                break;
            case "restart_round":
                Server.ExecuteCommand("mp_restartgame 1");
                break;
            default:
                return JsonSerializer.Serialize(new { error = "neznáma akcia" });
        }
        AfterChange();
        return StateJson;
    }

    public static readonly JsonSerializerOptions ApiJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        Converters = { new JsonStringEnumConverter() }
    };

    /// Pripraví JSON so stavom servera pre panel (hráči, pravidlá, nastavenia).
    private void BuildSnapshot()
    {
        var players = Players().Where(p => !p.IsHLTV).Select(p =>
        {
            var e = E(p);
            var stats = p.ActionTrackingServices?.MatchStats;
            return new
            {
                key = KeyOf(p),
                name = p.PlayerName,
                team = (int)p.Team,
                bot = p.IsBot,
                alive = p.PawnIsAlive,
                hp = AlivePawn(p)?.Health ?? 0,
                kills = stats?.Kills ?? 0,
                deaths = stats?.Deaths ?? 0,
                balanced = (int)e.Get("_balanced", 0),
                mods = e.Values.Where(kv => !kv.Key.StartsWith('_')).Select(kv => new
                {
                    id = kv.Key,
                    value = Math.Round(kv.Value, 1),
                    secret = e.SecretMods.Contains(kv.Key)
                })
            };
        }).ToList();

        var names = Players().ToDictionary(KeyOf, p => p.PlayerName);
        JoinMap = Server.MapName;
        JoinPlayers = players.Count(p => !p.bot);
        var state = new
        {
            map = Server.MapName,
            joinAddress = Config.JoinAddress,
            tournamentPort = Config.TournamentPort,
            lobby = _lobby,
            lobbyCfg = _lobbyCfg,
            modes = Modes.Select(kv => new { id = kv.Key, label = kv.Value.label }),
            maps = Maps,
            countdown = _countdown,
            ready = _ready.ToList(),
            damageHook = _damageHookOk,
            players,
            rules = _store.Rules.Select(r => new
            {
                r.Id, r.Mod, r.Value, r.Option, r.Enabled, r.FromChaos, r.Duration,
                target = r.Target,
                rolled = r.Rolled.Select(k => names.GetValueOrDefault(k, k))
            }),
            globals = _store.Globals,
            globalOptions = _store.GlobalOptions,
            catalog = Catalog.All
        };
        StateJson = JsonSerializer.Serialize(state, ApiJson);

        // verejný stav pre stránku /join (BEZ modifikátorov — tie sú tajné)
        var (st, sct) = TeamScores();
        var pub = new
        {
            name = _lobbyCfg.Name,
            map = Server.MapName,
            mode = Modes.TryGetValue(_lobbyCfg.Mode, out var md) ? md.label : "",
            teamSize = _lobbyCfg.TeamSize,
            locked = _lobbyCfg.Locked,
            lobby = _lobby,
            countdown = _countdown,
            scoreT = st,
            scoreCT = sct,
            steamUrl = SteamUrl,
            console = ConsoleConnect,
            players = Players().Where(p => !p.IsBot).Select(p => new
            {
                name = p.PlayerName,
                team = (int)p.Team,
                ready = _ready.Contains(KeyOf(p)),
                ping = (int)p.Ping
            })
        };
        PublicJson = JsonSerializer.Serialize(pub, ApiJson);
    }
}

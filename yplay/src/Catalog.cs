// ============================================================================
//  Catalog.cs — ZOZNAM VŠETKÝCH FUN NASTAVENÍ
//
//  Každé nastavenie (modifikátor) je tu popísané raz: id, názov, popis, typ
//  a rozsah. Webový panel si tento zoznam stiahne a sám z neho vykreslí
//  prepínače a posuvníky — keď sem pridáš nový riadok, objaví sa aj v UI.
//  (Tomu sa hovorí "data-driven" dizajn: jedno miesto pravdy.)
// ============================================================================
namespace FunServer;

public enum ModKind
{
    Toggle,   // zapnuté / vypnuté
    Percent,  // posuvník v percentách
    Number,   // posuvník s číslom (HP, peniaze...)
    Select    // výber z možností
}

public record ModDef(
    string Id,
    string Name,
    string Icon,
    string Category,
    string Description,
    ModKind Kind,
    double Min = 0,
    double Max = 100,
    double Default = 100,
    double Step = 1,
    string Unit = "",
    string[]? Options = null,
    string[]? OptionLabels = null,
    bool Global = false // globálne nastavenie servera (netýka sa konkrétnych hráčov)
);

public static class Catalog
{
    public const string CatCheats = "Cheaty";
    public const string CatDamage = "Poškodenie";
    public const string CatBody = "Telo a pohyb";
    public const string CatGear = "Výbava";
    public const string CatTroll = "Trollovanie";
    public const string CatGaslight = "Gaslighting";
    public const string CatServer = "Server a módy";

    public static readonly string[] WeaponModes =
        { "normal", "pistols", "deagle", "awp", "scout", "shotguns", "knife", "nades", "negev", "roulette", "roulette_each" };
    public static readonly string[] WeaponModeLabels =
        { "Normálne", "Len pištole", "Len Deagle", "Len AWP", "Len Scout", "Len brokovnice", "Len nože",
          "Granátová vojna", "Negev chaos", "Ruleta (všetci rovnakú)", "Ruleta (každý inú)" };

    public static readonly string[] GiveGuns =
        { "weapon_ak47", "weapon_m4a1_silencer", "weapon_awp", "weapon_ssg08", "weapon_deagle", "weapon_p90",
          "weapon_negev", "weapon_nova", "weapon_taser", "weapon_hegrenade" };
    public static readonly string[] GiveGunLabels =
        { "AK-47", "M4A1-S", "AWP", "Scout", "Deagle", "P90", "Negev", "Nova", "Zeus", "HE granát" };

    public static readonly List<ModDef> All = new()
    {
        // ---------------------------------------------------------------- CHEATY
        new("wallhack", "Wallhack", "👁️", CatCheats,
            "Vidí nepriateľov cez steny (svietiaci obrys).", ModKind.Toggle),
        new("outline", "Obkreslovanie", "🎯", CatCheats,
            "Obkreslí nepriateľa najbližšie k zameriavaču. Každá strela ho automaticky zasiahne, ale len s touto šancou. Normálne zásahy sa nerátajú.",
            ModKind.Percent, 0, 100, 40, 5, "% šanca"),
        new("aimbot", "Aimbot", "🤖", CatCheats,
            "Keď strieľa, zameriavač sa sám ťahá na hlavu najbližšieho nepriateľa. 100 % = okamžité prichytenie.",
            ModKind.Percent, 5, 100, 35, 5, "% sila"),
        new("aimrepel", "Aim repel", "🧲", CatCheats,
            "Zameriavač je odpudzovaný od nepriateľov — trafiť niekoho je komédia.",
            ModKind.Percent, 5, 100, 40, 5, "% sila"),
        new("hitchance", "Smola", "🎲", CatCheats,
            "Len toto percento jeho zásahov naozaj zraní. Zvyšok sa stratí.",
            ModKind.Percent, 0, 100, 50, 5, "% zásahov"),
        new("aimlock", "Aimlock", "🔒", CatCheats,
            "Kamera je stále prilepená na najbližšieho nepriateľa, aj keď nestrieľa.",
            ModKind.Percent, 5, 100, 25, 5, "% sila"),
        new("silentaim", "Tichý aim", "🤫", CatCheats,
            "Keď strelí vedľa, guľka aj tak zasiahne nepriateľa v tomto kuželi okolo zameriavača. Kamera sa nehýbe.",
            ModKind.Number, 2, 45, 10, 1, "° kužeľ"),
        new("autohs", "Auto-headshot", "🗣️", CatCheats,
            "Každý zásah strelou sa počíta ako do hlavy.", ModKind.Toggle),
        new("magnet", "Terč", "🧲", CatCheats,
            "Nepriateľom sa zameriavač sám ťahá na neho. Handicap pre najlepšieho.",
            ModKind.Percent, 5, 100, 30, 5, "% sila"),
        new("hsonly", "Len headshoty", "💀", CatCheats,
            "Jeho strely zrania iba do hlavy.", ModKind.Toggle),
        new("beacon", "Maják", "🚨", CatCheats,
            "Svieti cez steny pre VŠETKÝCH nepriateľov. Ideálny handicap pre najlepšieho.", ModKind.Toggle),

        // ------------------------------------------------------------ POŠKODENIE
        new("dmg_out", "Spôsobené poškodenie", "⚔️", CatDamage,
            "Násobič poškodenia, ktoré dáva. 50 % = polovičné, 200 % = dvojnásobné.",
            ModKind.Percent, 10, 500, 70, 5, "%"),
        new("dmg_in", "Prijaté poškodenie", "🛡️", CatDamage,
            "Násobič poškodenia, ktoré dostáva. 50 % = je dvakrát odolnejší.",
            ModKind.Percent, 10, 500, 70, 5, "%"),
        new("onehit", "One-hit", "☠️", CatDamage,
            "Každý jeho zásah zabije.", ModKind.Toggle),
        new("vampire", "Upír", "🧛", CatDamage,
            "Časť spôsobeného poškodenia sa mu vráti ako HP.",
            ModKind.Percent, 5, 200, 50, 5, "% lifesteal"),
        new("thorns", "Tŕne", "🌵", CatDamage,
            "Kto ho zraní, dostane späť toto percento poškodenia.",
            ModKind.Percent, 5, 200, 50, 5, "% späť"),
        new("karma", "Karma", "🔁", CatDamage,
            "Keď niekoho zraní, sám dostane toto percento poškodenia.",
            ModKind.Percent, 5, 200, 30, 5, "%"),
        new("misspenalty", "Trest za netrafenie", "🩸", CatDamage,
            "Za každú strelu, ktorá nikoho netrafí, stratí HP (ako na Xplay).",
            ModKind.Number, 1, 25, 3, 1, "HP"),
        new("knockback", "Odhodenie", "💥", CatDamage,
            "Jeho zásahy odhadzujú obete do vzduchu.",
            ModKind.Percent, 10, 500, 150, 10, "% sila"),
        new("killheal", "Lieči sa killami", "💚", CatDamage,
            "Za každý kill dostane HP.", ModKind.Number, 5, 100, 30, 5, "HP"),

        // ---------------------------------------------------------- TELO A POHYB
        new("hp", "Zdravie", "❤️", CatBody,
            "Počet HP pri spawne.", ModKind.Number, 1, 1000, 150, 5, "HP"),
        new("armor", "Kevlar + helma", "🦺", CatBody,
            "Pri spawne dostane kevlar a helmu zadarmo.", ModKind.Toggle),
        new("regen", "Regenerácia", "➕", CatBody,
            "Každú sekundu sa mu doplní HP.", ModKind.Number, 1, 20, 3, 1, "HP/s"),
        new("speed", "Rýchlosť", "⚡", CatBody,
            "Rýchlosť pohybu.", ModKind.Percent, 20, 300, 150, 5, "%"),
        new("gravity", "Gravitácia", "🌙", CatBody,
            "Nižšia = vyššie skoky.", ModKind.Percent, 10, 300, 40, 5, "%"),
        new("size", "Veľkosť", "📏", CatBody,
            "Veľkosť postavy. Malý sa ťažšie trafí, obor ľahšie.",
            ModKind.Percent, 30, 300, 60, 5, "%"),
        new("invis", "Neviditeľnosť", "👻", CatBody,
            "Ako veľmi je vidieť. 0 % = úplne neviditeľný.",
            ModKind.Percent, 0, 90, 15, 5, "% viditeľnosti"),
        new("ninja", "Ninja", "🥷", CatBody,
            "Keď stojí na mieste, je neviditeľný.", ModKind.Toggle),
        new("doublejump", "Viacnásobný skok", "🦘", CatBody,
            "Môže skákať aj vo vzduchu.", ModKind.Number, 1, 5, 1, 1, "skokov"),

        // --------------------------------------------------------------- VÝBAVA
        new("infammo", "Nekonečné náboje", "♾️", CatGear,
            "Zásobník sa nikdy nevyprázdni.", ModKind.Toggle),
        new("money", "Bonus peniaze", "💰", CatGear,
            "Peniaze navyše každé kolo.", ModKind.Number, 500, 16000, 3000, 500, "$"),
        new("givegun", "Dostane zbraň", "🔫", CatGear,
            "Pri spawne dostane túto zbraň.", ModKind.Select, Options: GiveGuns, OptionLabels: GiveGunLabels),

        // ---------------------------------------------------------- TROLLOVANIE
        new("drunk", "Opitý", "🍺", CatTroll,
            "Kamera sa mu kníše zo strany na stranu.", ModKind.Percent, 10, 100, 50, 5, "% sila"),
        new("shaky", "Trasúce ruky", "🫨", CatTroll,
            "Pri každej strele mu náhodne myknie zameriavač.", ModKind.Percent, 10, 100, 50, 5, "% sila"),
        new("spinbot", "Spinbot", "🌪️", CatTroll,
            "Kamera sa mu točí dookola.", ModKind.Percent, 5, 100, 20, 5, "% rýchlosť"),
        new("invertmouse", "Obrátená myš", "🙃", CatTroll,
            "Pohyb myšou doľava/doprava ide opačne (experimentálne, môže sa trhať).", ModKind.Toggle),
        new("sneeze", "Nádcha", "🤧", CatTroll,
            "Každých pár sekúnd kýchne a odhodí ho to náhodným smerom.", ModKind.Toggle),
        new("kamikaze", "Kamikadze", "💣", CatTroll,
            "Keď zomrie, vybuchne a zraní všetkých okolo.", ModKind.Toggle),
        new("slowmo_hit", "Zmrazenie", "🧊", CatTroll,
            "Koho trafí, ten sa na chvíľu spomalí.", ModKind.Toggle),

        // ---------------------------------------------------------- GASLIGHTING
        new("gl_unlucky", "Nenápadná smola", "🕯️", CatGaslight,
            "Len toto percento zásahov naozaj zraní — bez akejkoľvek hlášky. Nastav okolo 75–85 %, nech to nie je nápadné.",
            ModKind.Percent, 30, 99, 80, 1, "% zásahov"),
        new("gl_drift", "Ťahajúca myš", "🖱️", CatGaslight,
            "Zameriavač mu pomaly a nenápadne uteká nabok.", ModKind.Percent, 5, 100, 30, 5, "% sila"),
        new("gl_ammo", "Miznúce náboje", "🔢", CatGaslight,
            "Občas mu zo zásobníka zmizne náboj.", ModKind.Toggle),
        new("gl_lag", "Fake lag", "📶", CatGaslight,
            "Občas ho to vráti o kúsok späť, ako keby lagoval.", ModKind.Toggle),
        new("gl_flash", "Dlhší flash", "😵", CatGaslight,
            "Oslepenie od flashky mu trvá dlhšie.", ModKind.Percent, 110, 300, 160, 10, "% dĺžky"),
        new("gl_money", "Miznúce peniaze", "💸", CatGaslight,
            "Každé kolo mu nenápadne zmizne časť peňazí.", ModKind.Number, 50, 1000, 200, 50, "$"),

        // ------------------------------------------------- SERVER (GLOBÁLNE)
        new("weaponmode", "Zbraňový mód", "🔫", CatServer,
            "Aké zbrane dostanú všetci. Pri inom ako Normálne sa nedá kupovať.",
            ModKind.Select, Options: WeaponModes, OptionLabels: WeaponModeLabels, Global: true),
        new("g_hsonly", "Len headshoty (všetci)", "💀", CatServer,
            "Celý server: zraňujú iba strely do hlavy.", ModKind.Toggle, Global: true),
        new("g_bhop", "Auto bunnyhop", "🐇", CatServer,
            "Držíš medzerník a skáčeš ako zajac.", ModKind.Toggle, Global: true),
        new("g_ff", "Friendly fire", "🤝", CatServer,
            "Môžeš zraniť aj spoluhráča.", ModKind.Toggle, Global: true),
        new("g_buyanywhere", "Nákup kdekoľvek", "🛒", CatServer,
            "Kupovať sa dá na celej mape.", ModKind.Toggle, Global: true),
        new("chaos", "Chaos mód", "🌀", CatServer,
            "Každé kolo sa náhodným hráčom zapne náhodný modifikátor.",
            ModKind.Number, 1, 4, 2, 1, "modifikátorov/kolo", Global: true),
        new("autobalance", "Auto-vyrovnávanie", "⚖️", CatServer,
            "Najlepší hráč (podľa killov) je automaticky oslabený, najhorší posilnený. Toto je sila efektu.",
            ModKind.Percent, 10, 60, 30, 5, "% efekt", Global: true),
        new("g_bots", "Povoliť botov", "🤖", CatServer,
            "Vypnuté = server botov automaticky vyhadzuje (zapne sa samo pri !funtest).",
            ModKind.Toggle, Global: true),
        new("g_hints", "Hlášky v hre", "💬", CatServer,
            "Ukazovať hlášky ako „smola!“, „HAPČÍ!“, oznamy chaosu a rulety. Vypnuté = nikto nič netuší.",
            ModKind.Toggle, Global: true),
        new("announce", "Oznamovať modifikátory", "📢", CatServer,
            "Na začiatku kola napíše do chatu, kto čo má (tajné pravidlá sa neoznamujú). Funguje aj pri vypnutých hláškach.",
            ModKind.Toggle, Global: true),
    };

    public static readonly Dictionary<string, ModDef> ById = All.ToDictionary(m => m.Id);

    /// Modifikátory, ktoré môže vybrať chaos mód (žiadne "vážne" veci ako hp 1000).
    public static readonly (string id, double value)[] ChaosPool =
    {
        ("wallhack", 1), ("aimbot", 40), ("aimrepel", 50), ("hitchance", 40), ("outline", 50),
        ("speed", 170), ("speed", 60), ("gravity", 30), ("size", 50), ("size", 200),
        ("invis", 10), ("ninja", 1), ("doublejump", 2), ("vampire", 60), ("thorns", 60),
        ("onehit", 1), ("knockback", 250), ("drunk", 60), ("sneeze", 1), ("kamikaze", 1),
        ("beacon", 1), ("infammo", 1), ("aimlock", 25), ("silentaim", 12), ("autohs", 1), ("magnet", 40),
        ("shaky", 60), ("spinbot", 15), ("hp", 200), ("hp", 50), ("dmg_out", 200), ("slowmo_hit", 1),
    };
}

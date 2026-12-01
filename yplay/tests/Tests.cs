using System.Text.Json; using System.Text.Json.Serialization; using FunServer;
int fails = 0;
void Check(bool ok, string name){ Console.WriteLine((ok ? "  OK   " : "  FAIL ") + name); if(!ok) fails++; }
var json = new JsonSerializerOptions{ PropertyNamingPolicy = JsonNamingPolicy.CamelCase, PropertyNameCaseInsensitive = true, Converters = { new JsonStringEnumConverter() } };

var players = new List<PlayerRef>{
  new("111","Šimon",2,10,2,true), new("222","Adam",3,3,8,true), new("bot:Bob","Bob",3,5,5,true), new("333","Divák",1,0,0,false)};

// --- pravidlá z JSONu ako ich posiela panel
var store = new RuleStore();
string[] uiRules = {
  """{"mod":"wallhack","value":1,"target":{"type":"t","players":[],"count":1,"secret":false}}""",
  """{"mod":"dmg_out","value":50,"target":{"type":"all"}}""",
  """{"mod":"dmg_out","value":50,"target":{"type":"players","players":["222"]}}""",
  """{"mod":"gl_unlucky","value":80,"target":{"type":"players","players":["222"],"secret":true}}""",
  """{"mod":"givegun","value":0,"option":"weapon_awp","target":{"type":"ct"}}""",
};
foreach (var r in uiRules) store.Rules.Add(JsonSerializer.Deserialize<Rule>(r, json)!);
var eff = store.Compute(players);
Check(eff["111"].Has("wallhack") && !eff["222"].Has("wallhack"), "wallhack len pre tím T");
Check(Math.Abs(eff["111"].Get("dmg_out",0) - 50) < 0.01, "dmg_out 50 % pre všetkých");
Check(Math.Abs(eff["222"].Get("dmg_out",0) - 25) < 0.01, "násobiče poškodenia sa násobia (50×50 = 25 %)");
Check(eff["222"].SecretMods.Contains("gl_unlucky") && !eff["222"].SecretMods.Contains("dmg_out"), "tajné pravidlo je označené ako tajné");
Check(eff["bot:Bob"].Options.GetValueOrDefault("givegun") == "weapon_awp", "Select hodnota (zbraň) sa prenesie");
Check(!eff["333"].Has("givegun") && eff["333"].Has("dmg_out"), "divák nie je v tíme CT, ale 'všetci' platí");

// --- vypnuté pravidlo
store.Rules[0].Enabled = false;
Check(!store.Compute(players)["111"].Has("wallhack"), "vypnuté pravidlo sa neuplatní");

// --- náhodný cieľ + losovanie
store.Rules.Add(new Rule{ Mod="speed", Value=150, Target = new RuleTarget{ Type="random", Count=2 }});
store.NewRound(players);
var rolled = store.Rules.Last().Rolled;
Check(rolled.Count == 2 && rolled.All(k => players.Any(p => p.Key == k)), "náhodný cieľ vylosuje 2 existujúcich hráčov");
Check(store.Compute(players).Count(kv => kv.Value.Has("speed")) == 2, "rýchlosť majú presne 2 hráči");

// --- auto-vyrovnávanie
store.Globals["autobalance"] = 30;
eff = store.Compute(players);
Check(eff["111"].Get("_balanced",0) == -1 && eff["111"].Get("dmg_out",0) < 50, "najlepší (Šimon) je oslabený");
Check(eff["222"].Get("_balanced",0) == 1, "najhorší (Adam) je posilnený");
store.Globals.Remove("autobalance");

// --- chaos
store.Globals["chaos"] = 3;
var msgs = store.NewRound(players);
Check(msgs.Count == 3 && store.Rules.Count(r => r.FromChaos) == 3, "chaos vytvorí 3 pravidlá a 3 správy");
Check(store.Rules.Where(r=>r.FromChaos).All(r => Catalog.ById.ContainsKey(r.Mod)), "chaos používa len existujúce modifikátory");
msgs = store.NewRound(players);
Check(store.Rules.Count(r => r.FromChaos) == 3, "staré chaos pravidlá sa na ďalšie kolo zmažú");

// --- uloženie a načítanie
var path = Path.GetTempFileName();
store.Save(path);
var loaded = RuleStore.Load(path);
Check(loaded.Rules.Count == store.Rules.Count(r => !r.FromChaos) && loaded.Globals["chaos"] == 3, "uloženie/načítanie zachová pravidlá (bez chaosu)");
Check(loaded.Rules.Any(r => r.Target.Secret), "tajný príznak prežije uloženie");

// --- katalóg
Check(Catalog.All.Select(m => m.Id).Distinct().Count() == Catalog.All.Count, "žiadne duplicitné id v katalógu");
Check(Catalog.All.All(m => m.Kind != ModKind.Select || (m.Options!.Length == m.OptionLabels!.Length)), "každá možnosť Selectu má popis");
Check(Catalog.All.Where(m => m.Kind is ModKind.Percent or ModKind.Number).All(m => m.Default >= m.Min && m.Default <= m.Max), "predvolené hodnoty sú v rozsahu");
Check(Catalog.ChaosPool.All(c => Catalog.ById.ContainsKey(c.id)), "chaos pool odkazuje na existujúce modifikátory");
Console.WriteLine($"  -> {Catalog.All.Count} nastavení ({Catalog.All.Count(m=>!m.Global)} pre hráčov, {Catalog.All.Count(m=>m.Global)} globálnych)");

// --- matematika mierenia
var (p0, y0) = AimMath.AnglesTo(0,0,0, 100,0,0);
Check(Math.Abs(p0) < 1e-9 && Math.Abs(y0) < 1e-9, "cieľ rovno pred tebou = uhly 0,0");
var (p1, y1) = AimMath.AnglesTo(0,0,0, 0,100,0);
Check(Math.Abs(y1 - 90) < 1e-9, "cieľ naľavo (os Y) = yaw 90");
var (p2, _) = AimMath.AnglesTo(0,0,0, 100,0,100);
Check(Math.Abs(p2 + 45) < 1e-9, "cieľ hore pod 45° = pitch -45 (v CS je hore záporné)");
Check(Math.Abs(AimMath.Norm(350) + 10) < 1e-9 && Math.Abs(AimMath.Norm(-190) - 170) < 1e-9, "normalizácia uhlov");
var t = AimMath.Toward(0, 170, 0, -170, 1);
Check(Math.Abs(AimMath.Norm(t.yaw + 170)) < 1e-9, "aimbot ide kratšou cestou cez 180°");
var half = AimMath.Toward(0, 170, 0, -170, 0.5);
Check(Math.Abs(Math.Abs(half.yaw) - 180) < 1e-9, "polovičná sila = polovica cesty (cez 180°)");
var a = AimMath.Away(0, 2, 0, 0, 1, 14);
Check(a.yaw > 2, "aim repel tlačí zameriavač preč od cieľa");
var far = AimMath.Away(0, 30, 0, 0, 1, 14);
Check(far.yaw == 30, "aim repel nepôsobí mimo kužeľa");
Check(Math.Abs(AimMath.Fov(0,0, 3,4) - 5) < 1e-9, "FOV vzdialenosť (3-4-5)");

// --- trvanie pravidiel
var ds = new RuleStore();
ds.Rules.Add(new Rule{ Mod="hp", Value=200, Duration="round" });
ds.Rules.Add(new Rule{ Mod="speed", Value=150, Duration="game" });
ds.Rules.Add(new Rule{ Mod="gravity", Value=50 });
ds.NewRound(players);
Check(ds.Rules.Count == 2 && !ds.Rules.Any(r => r.Duration == "round"), "pravidlo 'toto kolo' zmizne na ďalšie kolo");
ds.NewGame();
Check(ds.Rules.Count == 1 && ds.Rules[0].Mod == "gravity", "pravidlo 'táto hra' zmizne so zmenou mapy, natrvalo zostane");
var dr = JsonSerializer.Deserialize<Rule>("""{"mod":"hp","value":150,"duration":"round","target":{"type":"all"}}""", json)!;
Check(dr.Duration == "round", "trvanie z panela sa načíta");

// --- mock stav pre test panela
var refs = players;
eff = store.Compute(refs);
var state = new {
  map = "de_mirage", damageHook = true,
  players = refs.Select(p => new { key=p.Key, name=p.Name, team=p.Team, bot=p.Key.StartsWith("bot:"), alive=p.Alive, hp = p.Alive?87:0, kills=p.Kills, deaths=p.Deaths, balanced=0,
     mods = eff[p.Key].Values.Where(kv=>!kv.Key.StartsWith('_')).Select(kv => new { id=kv.Key, value=kv.Value, secret=eff[p.Key].SecretMods.Contains(kv.Key)}) }),
  rules = store.Rules.Select(r => new { r.Id, r.Mod, r.Value, r.Option, r.Enabled, r.FromChaos, target=r.Target, rolled = r.Rolled.Select(k => refs.First(p=>p.Key==k).Name) }),
  globals = store.Globals, globalOptions = new Dictionary<string,string>{{"weaponmode","awp"}}, catalog = Catalog.All };
File.WriteAllText("/tmp/mockstate.json", JsonSerializer.Serialize(state, json));
Console.WriteLine(fails == 0 ? "\nVŠETKO PREŠLO" : $"\n{fails} TESTOV ZLYHALO");
return fails;

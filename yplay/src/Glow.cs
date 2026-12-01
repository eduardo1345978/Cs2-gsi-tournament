// ============================================================================
//  Glow.cs — SVIETIACE OBRYSY (wallhack, maják, obkreslovanie)
//
//  Ako to funguje:
//  1) Ku každému hráčovi vytvoríme 2 neviditeľné kópie jeho modelu
//     ("prop_dynamic"). Prvá (relay) sa prilepí na hráča, druhá (glow) na
//     prvú a má zapnutý obrys, ktorý svieti cez steny.
//  2) Hra každý tick pýta, ktoré entity má poslať ktorému hráčovi
//     (CheckTransmit). Tam obrys "zmažeme" pre tých, ktorí ho vidieť nemajú.
//     Takto môže obrys vidieť len wallhacker, a nie všetci.
// ============================================================================
using System.Drawing;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;

namespace FunServer;

public enum GlowKind { Wall, Outline }

public class GlowPair
{
    public required CDynamicProp Relay;
    public required CDynamicProp Glow;
    public bool Valid => Relay.IsValid && Glow.IsValid;
    public void Remove()
    {
        if (Glow.IsValid) Glow.Remove();
        if (Relay.IsValid) Relay.Remove();
    }
}

public class GlowManager
{
    // kľúč = (slot hráča, druh obrysu)
    private readonly Dictionary<(int slot, GlowKind kind), GlowPair> _glows = new();

    public IEnumerable<KeyValuePair<(int slot, GlowKind kind), GlowPair>> All => _glows;

    public bool Has(int slot, GlowKind kind) =>
        _glows.TryGetValue((slot, kind), out var g) && g.Valid;

    public void Ensure(CCSPlayerController player, GlowKind kind)
    {
        if (Has(player.Slot, kind)) return;
        Remove(player.Slot, kind);
        var pawn = player.PlayerPawn.Value;
        if (pawn == null || !pawn.IsValid) return;

        var color = kind == GlowKind.Outline
            ? Color.FromArgb(255, 255, 230, 0) // žltá = obkreslovanie
            : player.Team == CounterStrikeSharp.API.Modules.Utils.CsTeam.Terrorist
                ? Color.FromArgb(255, 255, 120, 30)   // T = oranžová
                : Color.FromArgb(255, 60, 150, 255);  // CT = modrá

        var pair = Create(pawn, color);
        if (pair != null) _glows[(player.Slot, kind)] = pair;
    }

    private static GlowPair? Create(CCSPlayerPawn pawn, Color color)
    {
        var modelName = pawn.CBodyComponent?.SceneNode?.GetSkeletonInstance()?.ModelState.ModelName;
        if (string.IsNullOrEmpty(modelName)) return null;

        var relay = Utilities.CreateEntityByName<CDynamicProp>("prop_dynamic");
        var glow = Utilities.CreateEntityByName<CDynamicProp>("prop_dynamic");
        if (relay == null || glow == null) return null;

        relay.SetModel(modelName);
        relay.Spawnflags = 256u;               // bez kolízií
        relay.RenderMode = RenderMode_t.kRenderNone; // relay je neviditeľný
        relay.DispatchSpawn();

        glow.SetModel(modelName);
        glow.Spawnflags = 256u;
        glow.DispatchSpawn();
        glow.Render = Color.FromArgb(1, 255, 255, 255); // samotný model takmer priehľadný, svieti len obrys
        glow.Glow.GlowColorOverride = color;
        glow.Glow.GlowRange = 5000;
        glow.Glow.GlowRangeMin = 0;
        glow.Glow.GlowTeam = -1;
        glow.Glow.GlowType = 3; // 3 = svieti aj cez steny

        relay.AcceptInput("FollowEntity", pawn, relay, "!activator");
        glow.AcceptInput("FollowEntity", relay, glow, "!activator");
        return new GlowPair { Relay = relay, Glow = glow };
    }

    public void Remove(int slot, GlowKind kind)
    {
        if (_glows.Remove((slot, kind), out var g)) g.Remove();
    }

    public void RemovePlayer(int slot)
    {
        Remove(slot, GlowKind.Wall);
        Remove(slot, GlowKind.Outline);
    }

    public void RemoveAll()
    {
        foreach (var g in _glows.Values) g.Remove();
        _glows.Clear();
    }
}

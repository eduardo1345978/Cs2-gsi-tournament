// ============================================================================
//  AimMath.cs — MATEMATIKA ZAMIERIAVANIA
//
//  Pohľad hráča sú 2 uhly: pitch (hore/dole) a yaw (doľava/doprava).
//  Aby sme vedeli, kam hráč "mieri" vzhľadom na nepriateľa, spočítame,
//  aké uhly by musel mať, aby mieril presne na neho, a porovnáme ich
//  s tými, ktoré má. Rozdiel uhlov = ako ďaleko je zameriavač od cieľa.
// ============================================================================
namespace FunServer;

public static class AimMath
{
    const double Rad2Deg = 180.0 / Math.PI;

    /// Uhly (pitch, yaw), pod ktorými treba pozerať z bodu "from" na bod "to".
    public static (double pitch, double yaw) AnglesTo(
        double fx, double fy, double fz, double tx, double ty, double tz)
    {
        double dx = tx - fx, dy = ty - fy, dz = tz - fz;
        double yaw = Math.Atan2(dy, dx) * Rad2Deg;                      // vodorovne
        double pitch = -Math.Atan2(dz, Math.Sqrt(dx * dx + dy * dy)) * Rad2Deg; // v CS je "hore" záporné
        return (pitch, yaw);
    }

    /// Uhol upravíme do rozsahu -180..180 (aby 350° a -10° boli to isté).
    public static double Norm(double a)
    {
        a %= 360;
        if (a > 180) a -= 360;
        if (a < -180) a += 360;
        return a;
    }

    /// Celková "vzdialenosť" zameriavača od cieľa v stupňoch.
    public static double Fov(double curPitch, double curYaw, double wantPitch, double wantYaw)
    {
        double dp = Norm(wantPitch - curPitch), dy = Norm(wantYaw - curYaw);
        return Math.Sqrt(dp * dp + dy * dy);
    }

    /// Posunie uhly smerom k cieľu (t = 0..1, 1 = hneď na cieli).
    public static (double pitch, double yaw) Toward(
        double curPitch, double curYaw, double wantPitch, double wantYaw, double t)
    {
        double p = curPitch + Norm(wantPitch - curPitch) * t;
        double y = curYaw + Norm(wantYaw - curYaw) * t;
        return (Math.Clamp(p, -89, 89), Norm(y));
    }

    /// Posunie uhly OD cieľa (aim repel). Čím bližšie je zameriavač k cieľu, tým silnejšie odpudzuje.
    public static (double pitch, double yaw) Away(
        double curPitch, double curYaw, double wantPitch, double wantYaw, double strength, double radius)
    {
        double dp = Norm(wantPitch - curPitch), dy = Norm(wantYaw - curYaw);
        double dist = Math.Sqrt(dp * dp + dy * dy);
        if (dist >= radius) return (curPitch, curYaw);
        if (dist < 0.01) { dy = 1; dist = 1; } // presne na cieli -> uhni doboku
        double push = (radius - dist) / radius * strength * 2.5; // stupne za tick
        double p = curPitch - dp / dist * push;
        double y = curYaw - dy / dist * push;
        return (Math.Clamp(p, -89, 89), Norm(y));
    }
}

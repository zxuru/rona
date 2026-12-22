namespace RonaWin.Models;

/// <summary>
/// Un intervalo saltable de un episodio (apertura, cierre o resumen), tal como
/// lo publica GET /api/skip-times/:anilistId/:episode.
/// </summary>
public sealed class SkipInterval
{
    /// <summary>«op» (apertura), «ed» (ending) o «recap» (resumen).</summary>
    public string Type { get; set; } = "";
    public double Start { get; set; }
    public double End { get; set; }
}

using RonaWin.Models;

namespace RonaWin.Views;

public sealed record DetailArgs(string ProviderId, string Referencia, IReadOnlyList<AnimeSummary>? Variantes = null);

public sealed record PlayerArgs(
    ProviderRef AnimeRef,
    ProviderRef EpisodeRef,
    string Modo,
    string Titulo,
    double EpisodioNumero,
    double StartAtS,
    int? Temporada = null);

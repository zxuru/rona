using RonaWin.Models;

namespace RonaWin.Views;

public sealed record DetailArgs(string ProviderId, string Referencia, IReadOnlyList<AnimeSummary>? Variantes = null);

/// <summary>Una lista personalizada abierta desde «Mis listas» o desde Inicio.</summary>
public sealed record ListaArgs(long Id, string Nombre);

/// <summary>
/// Lo que necesita el reproductor para abrir un episodio. Si <see cref="DescargaId"/>
/// es mayor que cero se reproduce la descarga local en lugar de resolver el stream
/// en el proveedor; <see cref="DescargaKind"/> dice si es un MP4 o una playlist.
/// </summary>
public sealed record PlayerArgs(
    ProviderRef AnimeRef,
    ProviderRef EpisodeRef,
    string Modo,
    string Titulo,
    double EpisodioNumero,
    double StartAtS,
    int? Temporada = null,
    long DescargaId = 0,
    string? DescargaKind = null,
    string? EtiquetaEpisodio = null);

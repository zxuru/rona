using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace RonaWin.Models;

/// <summary>Referencia opaca a un título o episodio dentro de un proveedor.</summary>
public sealed class ProviderRef
{
    public string ProviderId { get; set; } = "";
    public string Value { get; set; } = "";
}

/// <summary>Nombres legibles de los proveedores; el id crudo queda para depurar.</summary>
public static partial class Proveedores
{
    public static string Nombre(string? id) => id switch
    {
        "jkanime" => "JKAnime",
        "animeav1" => "AnimeAV1",
        "animex" => "AnimeX",
        "cuevana3" => "Cuevana3",
        "gnula" => "Gnula",
        "pelisplushd" => "PelisPlusHD",
        "catalog" => "Catálogo RoNa",
        null or "" => "RoNa",
        _ => char.ToUpperInvariant(id[0]) + id[1..],
    };

    public static string Tipo(string? kind) => kind?.Trim().ToLowerInvariant() switch
    {
        "tv" or "series" => "Serie",
        "movie" or "pelicula" or "película" => "Película",
        "ova" => "OVA",
        "ona" => "ONA",
        "special" => "Especial",
        "music" => "Música",
        null or "" => "",
        var otro => char.ToUpperInvariant(otro[0]) + otro[1..],
    };

    /// <summary>Normaliza un título para agrupar la misma obra en distintos proveedores.</summary>
    public static string ClaveTitulo(string? titulo)
    {
        if (string.IsNullOrWhiteSpace(titulo)) return "";
        var texto = titulo.Normalize(System.Text.NormalizationForm.FormD);
        var sb = new System.Text.StringBuilder(texto.Length);
        foreach (var c in texto)
        {
            if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) == System.Globalization.UnicodeCategory.NonSpacingMark) continue;
            if (char.IsLetterOrDigit(c)) sb.Append(char.ToLowerInvariant(c));
        }
        return sb.ToString();
    }

    public static string Iniciales(string? titulo)
    {
        if (string.IsNullOrWhiteSpace(titulo)) return "?";
        var partes = Partes().Split(titulo.Trim()).Where(p => p.Length > 0).ToArray();
        if (partes.Length == 0) return "?";
        if (partes.Length == 1) return partes[0][..Math.Min(2, partes[0].Length)].ToUpperInvariant();
        return (char.ToUpperInvariant(partes[0][0]).ToString() + char.ToUpperInvariant(partes[1][0])).Trim();
    }

    [GeneratedRegex(@"\s+")]
    private static partial Regex Partes();
}

public class AnimeSummary
{
    public ProviderRef Ref { get; set; } = new();
    public string Title { get; set; } = "";
    public string? TitleAlt { get; set; }
    public string? CoverUrl { get; set; }
    public int? Year { get; set; }
    public string? Kind { get; set; }
    public string? Format { get; set; }

    [JsonIgnore]
    public string AnioTexto => Year is > 0 ? Year.Value.ToString() : "";

    [JsonIgnore]
    public string ProveedorNombre => Proveedores.Nombre(Ref.ProviderId);

    [JsonIgnore]
    public string TipoTexto => Proveedores.Tipo(Kind ?? Format);

    /// <summary>«2024 · Serie» para la línea secundaria de una tarjeta.</summary>
    [JsonIgnore]
    public string FichaTexto
    {
        get
        {
            var partes = new List<string>(2);
            if (Year is > 0) partes.Add(Year.Value.ToString());
            var tipo = TipoTexto;
            if (tipo.Length > 0) partes.Add(tipo);
            if (partes.Count == 0) partes.Add(ProveedorNombre);
            return string.Join("  ·  ", partes);
        }
    }
}

public sealed class FeedItem : AnimeSummary
{
    public string? PublishedAt { get; set; }
    public bool? Adult { get; set; }
    public bool? InPlanToWatch { get; set; }
}

public sealed class ContinueItem
{
    public ProviderRef AnimeRef { get; set; } = new();
    public string Title { get; set; } = "";
    public string? CoverUrl { get; set; }
    public string? Format { get; set; }
    public ProviderRef EpisodeRef { get; set; } = new();
    public double EpisodeNumber { get; set; }
    public int? Season { get; set; }
    public string Mode { get; set; } = "sub";
    public double PositionS { get; set; }
    public double DurationS { get; set; }
    public double Ratio { get; set; }
    public string WatchedAt { get; set; } = "";

    /// <summary>Alias para que la plantilla de portada pueda enlazar Ref.ProviderId.</summary>
    [JsonIgnore]
    public ProviderRef Ref => AnimeRef;

    [JsonIgnore]
    public string EpisodioTexto
    {
        get
        {
            var n = EpisodeNumber % 1 == 0 ? ((int)EpisodeNumber).ToString() : EpisodeNumber.ToString("0.##");
            return Season is > 0 ? $"T{Season} · Episodio {n}" : $"Episodio {n}";
        }
    }

    [JsonIgnore]
    public string ProgresoTexto
    {
        get
        {
            var total = Math.Max(0, (int)DurationS);
            var actual = Math.Max(0, (int)PositionS);
            return $"{actual / 60}:{actual % 60:00} / {total / 60}:{total % 60:00}";
        }
    }

    [JsonIgnore]
    public string RestanteTexto
    {
        get
        {
            var restante = Math.Max(0, (int)(DurationS - PositionS));
            return restante <= 0 ? "Casi terminado" : $"Quedan {restante / 60}:{restante % 60:00}";
        }
    }

    [JsonIgnore]
    public double ProgresoEscala => Math.Clamp(Ratio > 0 ? Ratio : (DurationS > 0 ? PositionS / DurationS : 0), 0, 1);
}

public sealed class AnimeDetail : AnimeSummary
{
    public string? Synopsis { get; set; }
    public string? Status { get; set; }
    public int? EpisodeCount { get; set; }
    public List<string> Genres { get; set; } = [];
    public List<string> Studios { get; set; } = [];

    [JsonIgnore]
    public string GenerosTexto => Genres.Count > 0 ? string.Join(" · ", Genres) : "";
    [JsonIgnore]
    public string EstudiosTexto => Studios.Count > 0 ? string.Join(" · ", Studios) : "";

    [JsonIgnore]
    public string EstadoTexto => Status?.Trim().ToLowerInvariant() switch
    {
        "finished" or "finalizado" => "Finalizado",
        "releasing" or "airing" or "currently airing" or "en emisión" => "En emisión",
        "not yet aired" or "upcoming" => "Próximamente",
        null or "" => "",
        var otro => char.ToUpperInvariant(otro[0]) + otro[1..],
    };

    [JsonIgnore]
    public string MetaTexto
    {
        get
        {
            var partes = new List<string>();
            if (Year is > 0) partes.Add(Year.Value.ToString());
            var tipo = TipoTexto;
            if (tipo.Length > 0) partes.Add(tipo);
            if (EpisodeCount is > 0) partes.Add(EpisodeCount.Value == 1 ? "1 episodio" : $"{EpisodeCount} episodios");
            var estado = EstadoTexto;
            if (estado.Length > 0) partes.Add(estado);
            return string.Join("  ·  ", partes);
        }
    }
}

public sealed class Episode
{
    public ProviderRef Ref { get; set; } = new();
    public ProviderRef AnimeRef { get; set; } = new();
    public double Number { get; set; }
    public int? Season { get; set; }
    public string? Title { get; set; }
    public double? DurationS { get; set; }
    public string Mode { get; set; } = "sub";

    [JsonIgnore]
    public string NumeroTexto
    {
        get
        {
            var n = Number % 1 == 0 ? ((int)Number).ToString() : Number.ToString("0.##");
            return Season is > 0 ? $"T{Season} E{n}" : $"Episodio {n}";
        }
    }

    [JsonIgnore]
    public string NumeroCorto
    {
        get
        {
            var n = Number % 1 == 0 ? ((int)Number).ToString() : Number.ToString("0.##");
            return Season is > 0 ? $"T{Season}·E{n}" : $"E{n}";
        }
    }

    [JsonIgnore]
    public string SubtituloTexto => string.IsNullOrWhiteSpace(Title) ? ModeLabel : Title!;

    [JsonIgnore]
    public string ModeLabel => Mode switch
    {
        "dub" => "Doblaje",
        "raw" => "Original",
        _ => "Subtítulos",
    };

    [JsonIgnore]
    public string DuracionTexto
    {
        get
        {
            if (DurationS is not > 0) return "";
            var s = (int)DurationS.Value;
            return $"{s / 60}:{s % 60:00}";
        }
    }
}

public sealed class EpisodeSeason
{
    public int Season { get; set; }
    public int Count { get; set; }
}

public sealed class EpisodesResponse
{
    public List<Episode> Episodes { get; set; } = [];
    public int Page { get; set; } = 1;
    public bool HasMore { get; set; }
    public int? Total { get; set; }
    public List<EpisodeSeason>? Seasons { get; set; }
}

public sealed class SubtitleTrack
{
    public string Lang { get; set; } = "";
    public string Label { get; set; } = "";
    public string Url { get; set; } = "";
    public string Format { get; set; } = "";
    public bool? Default { get; set; }
}

public sealed class StreamSource
{
    public string Url { get; set; } = "";
    public string Kind { get; set; } = "file";
    public string? Quality { get; set; }
    public List<SubtitleTrack> Subtitles { get; set; } = [];

    [JsonIgnore]
    public string Etiqueta
    {
        get
        {
            var tipo = Kind == "hls" ? "HLS" : "Archivo";
            return string.IsNullOrWhiteSpace(Quality) ? tipo : $"{tipo} · {Quality}";
        }
    }
}

public sealed class ItemsResponse<T>
{
    public List<T> Items { get; set; } = [];
}

public sealed class FavoritesResponse
{
    public List<AnimeSummary> Favorites { get; set; } = [];
}

public sealed class StreamResolveResponse
{
    public List<StreamSource> Sources { get; set; } = [];
}

public sealed class WatchStartResponse
{
    public long Id { get; set; }
}

public sealed class ProviderSpeedDto
{
    public string Id { get; set; } = "";
    public int? ApiMs { get; set; }
    public int? MediaMs { get; set; }
    public int ApiSamples { get; set; }
    public int MediaSamples { get; set; }
}

public sealed class ProviderSummaryDto
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Status { get; set; } = "";
    public string? Reason { get; set; }
    public string? LastError { get; set; }
    public string? Warning { get; set; }

    [JsonIgnore]
    public bool Activo => Status == "active";
}

public sealed class SettingsDto
{
    public string Language { get; set; } = "es";
    public string Theme { get; set; } = "dark";
    public bool AutoSpeedPriority { get; set; } = true;
    public List<string> ProviderPriority { get; set; } = [];
    public List<string> DisabledProviders { get; set; } = [];
    public List<ProviderSpeedDto> ProviderSpeeds { get; set; } = [];
    public List<ProviderSummaryDto> Providers { get; set; } = [];
    public bool Locked { get; set; }
}

/// <summary>
/// Una obra en los resultados de búsqueda: una tarjeta por título aunque varios
/// proveedores la tengan. El primero que contesta (orden de velocidad) es la
/// fuente principal; las demás quedan como variantes para cambiar de proveedor.
/// </summary>
public sealed class SearchGroup : INotifyPropertyChanged
{
    public SearchGroup(AnimeSummary principal)
    {
        Principal = principal;
        Title = principal.Title;
        Variantes.Add(principal);
    }

    public AnimeSummary Principal { get; }
    public string Title { get; }
    public ObservableCollection<AnimeSummary> Variantes { get; } = [];

    public string ProveedorPrincipal => Proveedores.Nombre(Principal.Ref.ProviderId);

    public string FichaTexto
    {
        get
        {
            var anio = Principal.Year is > 0 ? Principal.Year.Value.ToString() : "";
            var tipo = Principal.TipoTexto;
            var extras = string.Join("  ·  ", new[] { anio, tipo }.Where(s => s.Length > 0));
            return extras.Length > 0 ? $"{ProveedorPrincipal}  ·  {extras}" : ProveedorPrincipal;
        }
    }

    public string FuentesTexto
    {
        get
        {
            var nombres = Variantes.Select(v => Proveedores.Nombre(v.Ref.ProviderId)).Distinct().ToList();
            if (nombres.Count <= 2) return string.Join("  ·  ", nombres);
            return string.Join("  ·  ", nombres.Take(2)) + $"  +{nombres.Count - 2}";
        }
    }

    public bool TieneVariasFuentes => Variantes.Count > 1;

    public string FuentesBadge => Variantes.Count > 1 ? $"{Variantes.Count} fuentes" : "";

    /// <summary>Añade otro proveedor para la misma obra. Devuelve false si ya estaba.</summary>
    public bool Agregar(AnimeSummary item)
    {
        if (Variantes.Any(v => v.Ref.ProviderId == item.Ref.ProviderId && v.Ref.Value == item.Ref.Value)) return false;
        Variantes.Add(item);
        Raise(nameof(FuentesTexto));
        Raise(nameof(TieneVariasFuentes));
        Raise(nameof(FuentesBadge));
        return true;
    }

    public event PropertyChangedEventHandler? PropertyChanged;

    private void Raise([CallerMemberName] string? propiedad = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propiedad));
}

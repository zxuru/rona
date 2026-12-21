using System.ComponentModel;
using System.Globalization;
using System.Text.Json.Serialization;
using Microsoft.UI.Xaml.Media;

namespace RonaWin.Models;

/// <summary>Una obra de las listas de AniList (Top 100, popular ahora, películas).</summary>
public sealed class DiscoverItem
{
    public int AnilistId { get; set; }
    public string Title { get; set; } = "";
    /// <summary>Ruta local de la portada, p. ej. /api/anilist/image/cover/154587.</summary>
    public string Cover { get; set; } = "";
    public double? Score { get; set; }
    public int? Year { get; set; }
    public bool Adult { get; set; }
    public string? Kind { get; set; }
    public string? Format { get; set; }
    public int? Episodes { get; set; }
    /// <summary>Referencia en un proveedor local si la obra ya está en el catálogo de RoNa.</summary>
    public ProviderRef? Ref { get; set; }
}

public sealed class DiscoverResponse
{
    public List<DiscoverItem> Items { get; set; } = [];
}

/// <summary>Una obra de AniList lista para pintar en una fila de Inicio.</summary>
public sealed class DiscoverVista : INotifyPropertyChanged
{
    private static readonly CultureInfo Cultura = CultureInfo.GetCultureInfo("es-ES");
    private ImageSource? _portada;

    public DiscoverVista(DiscoverItem item, int rango = 0)
    {
        Item = item;
        Rango = rango;
    }

    public DiscoverItem Item { get; }
    public int Rango { get; }
    public string Titulo => Item.Title;
    public string RutaPortada => Item.Cover;

    [JsonIgnore]
    public string Iniciales => Proveedores.Iniciales(Item.Title);

    [JsonIgnore]
    public string RangoTexto => $"#{Rango}";

    [JsonIgnore]
    public bool TieneRango => Rango > 0;

    /// <summary>La nota media de AniList (0-100) en escala de 10: «8,6 ★».</summary>
    [JsonIgnore]
    public string PuntajeTexto => Item.Score is > 0
        ? (Item.Score.Value / 10).ToString("0.0", Cultura) + " ★"
        : "";

    [JsonIgnore]
    public bool TienePuntaje => PuntajeTexto.Length > 0;

    [JsonIgnore]
    public string FormatoTexto
    {
        get
        {
            var formato = (Item.Format ?? "").ToUpperInvariant();
            if (formato == "MOVIE" || Item.Kind == "movie") return "Película";
            return formato switch
            {
                "TV" or "TV_SHORT" => "Serie",
                "OVA" => "OVA",
                "ONA" => "ONA",
                "SPECIAL" => "Especial",
                "MUSIC" => "Música",
                "" => "",
                _ => char.ToUpperInvariant(formato[0]) + formato[1..].ToLowerInvariant(),
            };
        }
    }

    [JsonIgnore]
    public string FichaTexto
    {
        get
        {
            var partes = new List<string>(3);
            if (Item.Year is > 0) partes.Add(Item.Year.Value.ToString());
            var formato = FormatoTexto;
            if (formato.Length > 0) partes.Add(formato);
            if (TienePuntaje) partes.Add(PuntajeTexto);
            return string.Join("  ·  ", partes);
        }
    }

    /// <summary>Si la obra ya tiene ficha en un proveedor local se abre directamente.</summary>
    [JsonIgnore]
    public bool TieneRef => Item.Ref is { } r
        && !string.IsNullOrWhiteSpace(r.ProviderId)
        && !string.IsNullOrWhiteSpace(r.Value);

    public ImageSource? Portada
    {
        get => _portada;
        set
        {
            if (ReferenceEquals(_portada, value)) return;
            _portada = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Portada)));
        }
    }

    public event PropertyChangedEventHandler? PropertyChanged;
}

// --- Listas personalizadas ---

/// <summary>Resumen de una lista del usuario (GET /api/lists).</summary>
public sealed class AnimeListSummary : INotifyPropertyChanged
{
    private int _itemCount;

    public long Id { get; set; }
    public string Name { get; set; } = "";

    public int ItemCount
    {
        get => _itemCount;
        set
        {
            if (_itemCount == value) return;
            _itemCount = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(ItemCount)));
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Resumen)));
        }
    }

    public string? UpdatedAt { get; set; }

    /// <summary>Solo viene en la consulta de pertenencia: si la obra está en esta lista.</summary>
    public bool? Contains { get; set; }

    [JsonIgnore]
    public string Resumen => ItemCount == 1 ? "1 título" : $"{ItemCount} títulos";

    public event PropertyChangedEventHandler? PropertyChanged;
}

public sealed class AnimeListsResponse
{
    public List<AnimeListSummary> Lists { get; set; } = [];
}

/// <summary>Una lista con sus títulos (GET /api/lists/:id).</summary>
public sealed class AnimeListDetail
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public List<AnimeSummary> Items { get; set; } = [];

    [JsonIgnore]
    public string Resumen => Items.Count == 1 ? "1 título" : $"{Items.Count} títulos";
}

/// <summary>Una lista tal como se pinta en su fila de Inicio.</summary>
public sealed class ListaEnInicio
{
    public long Id { get; set; }
    public string Nombre { get; set; } = "";
    public string CuentaTexto { get; set; } = "";
    public List<AnimeSummary> Items { get; set; } = [];
    public bool Vacia => Items.Count == 0;
    public bool TieneItems => Items.Count > 0;
}

using RonaWin.Models;

namespace RonaWin.Services;

/// <summary>
/// Decisiones puras de los saltos de apertura, ending y resumen. Están fuera de
/// la página para poder razonarlas y probarlas sin un reproductor delante.
/// </summary>
public static class SaltosReproductor
{
    public const int MargenMaximoS = 5;
    public const int MargenMinimoS = 0;

    private static readonly IReadOnlyDictionary<string, int> Preferencia =
        new Dictionary<string, int>(StringComparer.Ordinal)
        {
            ["op"] = 0,
            ["ed"] = 1,
            ["recap"] = 2,
        };

    /// <summary>Entero entre 0 y 5; lo que llegue fuera de rango se recorta.</summary>
    public static int MargenValido(int margenS) =>
        Math.Min(Math.Max(margenS, MargenMinimoS), MargenMaximoS);

    /// <summary>La posición está dentro del intervalo (el final no cuenta).</summary>
    public static bool DentroDelIntervalo(SkipInterval intervalo, double posicionS) =>
        posicionS >= intervalo.Start && posicionS < intervalo.End;

    /// <summary>
    /// El intervalo activo en esa posición. Si varios se solapan (AniSkip publica
    /// mixed-op y op a la vez), se elige el que termina más lejos para no dejar
    /// la reproducción dentro del otro; a igual final manda op, luego ed y recap.
    /// </summary>
    public static SkipInterval? IntervaloActivo(IReadOnlyList<SkipInterval> intervalos, double posicionS)
    {
        SkipInterval? elegido = null;
        foreach (var intervalo in intervalos)
        {
            if (!DentroDelIntervalo(intervalo, posicionS)) continue;
            if (elegido is null)
            {
                elegido = intervalo;
                continue;
            }
            if (intervalo.End > elegido.End)
            {
                elegido = intervalo;
                continue;
            }
            if (intervalo.End == elegido.End &&
                Rango(intervalo.Type) < Rango(elegido.Type))
            {
                elegido = intervalo;
            }
        }
        return elegido;
    }

    private static int Rango(string? tipo) =>
        tipo is not null && Preferencia.TryGetValue(tipo, out var rango) ? rango : 3;

    /// <summary>
    /// Segundo al que lleva el salto: el final menos el margen, nunca antes del
    /// inicio del intervalo y nunca más allá de la duración real del vídeo.
    /// </summary>
    public static double DestinoDeSalto(SkipInterval intervalo, int margenS, double duracionS)
    {
        var destino = Math.Max(intervalo.Start, intervalo.End - MargenValido(margenS));
        if (!double.IsFinite(duracionS) || duracionS <= 0) return destino;
        return Math.Min(destino, duracionS);
    }

    /// <summary>Texto del botón según el tipo de intervalo.</summary>
    public static string EtiquetaDeSalto(string? tipo) => tipo switch
    {
        "op" => "Saltar opening",
        "ed" => "Saltar ending",
        "recap" => "Saltar resumen",
        _ => "Saltar",
    };

    /// <summary>
    /// Clave que recuerda un intervalo ya saltado. Lleva el episodio para que el
    /// «op» de 5 a 20 s del capítulo 1 no tape el del capítulo 2, y los extremos
    /// para que un intervalo corregido no herede la marca del viejo.
    /// </summary>
    public static string ClaveDeIntervalo(string episodio, SkipInterval intervalo) =>
        $"{episodio}|{intervalo.Type}|{intervalo.Start.ToString("R", System.Globalization.CultureInfo.InvariantCulture)}|{intervalo.End.ToString("R", System.Globalization.CultureInfo.InvariantCulture)}";

    /// <summary>Solo se piden saltos para episodios numerados y con duración conocida.</summary>
    public static bool SePuedenPedir(double numeroEpisodio, double duracionS) =>
        double.IsFinite(numeroEpisodio) &&
        numeroEpisodio > 0 &&
        Math.Floor(numeroEpisodio) == numeroEpisodio &&
        double.IsFinite(duracionS) &&
        duracionS > 0;
}

/// <summary>Búsqueda del episodio siguiente dentro de la lista cargada de la obra.</summary>
public static class SiguienteEpisodio
{
    /// <summary>
    /// El episodio que va justo después del actual en la lista del proveedor.
    /// Solo se consideran episodios del mismo proveedor y se empareja por la
    /// referencia exacta; si el actual no está en la lista no se adivina.
    ///
    /// Si el proveedor lista el mismo capítulo en varios modos (subtitulado y
    /// doblado), se salta la fila del mismo número y se prefiere el modo que se
    /// está viendo; sin coincidencia se acepta el primero de los siguientes.
    /// </summary>
    public static Episode? DespuesDe(
        IReadOnlyList<Episode> episodios,
        string proveedorId,
        string episodioRef,
        string? modoPreferido = null)
    {
        var propios = episodios
            .Where(e => string.Equals(e.Ref?.ProviderId, proveedorId, StringComparison.Ordinal))
            .ToList();
        var indice = propios.FindIndex(e => string.Equals(e.Ref?.Value, episodioRef, StringComparison.Ordinal));
        if (indice < 0 || indice + 1 >= propios.Count) return null;

        var actual = propios[indice];
        Episode? primero = null;
        foreach (var candidato in propios.Skip(indice + 1))
        {
            // La misma fila del capítulo en otro modo comparte número y temporada;
            // un número repetido en otra temporada sí es un episodio distinto.
            if (candidato.Number == actual.Number && candidato.Season == actual.Season) continue;
            primero ??= candidato;
            if (string.IsNullOrWhiteSpace(modoPreferido) ||
                string.Equals(candidato.Mode, modoPreferido, StringComparison.OrdinalIgnoreCase))
                return candidato;
        }
        return primero;
    }

    /// <summary>Nombre legible para la tarjeta de fin de episodio.</summary>
    public static string NombreVisible(Episode episodio)
    {
        var numero = episodio.NumeroTexto;
        var titulo = episodio.Title?.Trim() ?? "";
        if (titulo.Length == 0) return numero;
        if (string.Equals(titulo, numero, StringComparison.OrdinalIgnoreCase)) return numero;

        var n = episodio.Number % 1 == 0 ? ((int)episodio.Number).ToString() : episodio.Number.ToString("0.##");
        if (string.Equals(titulo, $"Episodio {n}", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(titulo, $"Episode {n}", StringComparison.OrdinalIgnoreCase))
            return numero;

        return $"{numero}  ·  {titulo}";
    }
}

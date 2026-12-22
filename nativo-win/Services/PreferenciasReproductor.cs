using System.Text.Json;

namespace RonaWin.Services;

/// <summary>Preferencias del reproductor que viven solo en este equipo.</summary>
public sealed class AjustesReproductor
{
    /// <summary>Al terminar un episodio, cuenta atrás y pasa al siguiente.</summary>
    public bool AutoReproduccion { get; set; } = true;
    /// <summary>Salta sola la apertura, el ending y el resumen. Apagado por defecto.</summary>
    public bool SaltarAutomatico { get; set; }
    /// <summary>Segundos antes del final que se dejan al saltar (0 a 5).</summary>
    public int MargenSalto { get; set; }
    /// <summary>Permiso para preguntar a AniSkip por los intervalos.</summary>
    public bool ConsultarAniSkip { get; set; } = true;
}

/// <summary>
/// Lee y guarda las preferencias del reproductor en un JSON pequeño dentro de
/// %LOCALAPPDATA%\RoNa. Igual que en la versión React, no viajan al servidor ni
/// se mezclan con los ajustes de la instalación. Un fallo de disco nunca rompe
/// la reproducción: se usan los valores por defecto.
/// </summary>
public static class PreferenciasReproductor
{
    private static readonly object Candado = new();
    private static readonly JsonSerializerOptions Opciones = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true,
    };
    private static AjustesReproductor? _actuales;
    private static string? _ruta;

    public static string Ruta
    {
        get
        {
            lock (Candado) return ObtenerRuta();
        }
    }

    private static string ObtenerRuta()
    {
        // Solo para pruebas: permite aislar las preferencias en una carpeta temporal.
        var personalizada = Environment.GetEnvironmentVariable("RONA_PREFERENCIAS_REPRODUCTOR");
        if (!string.IsNullOrWhiteSpace(personalizada)) return personalizada!;
        return _ruta ??= Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "RoNa",
            "reproductor.json");
    }

    /// <summary>Copia de las preferencias actuales; si el archivo no existe o está roto, las de fábrica.</summary>
    public static AjustesReproductor Leer()
    {
        lock (Candado)
        {
            var actual = ObtenerActuales();
            return new AjustesReproductor
            {
                AutoReproduccion = actual.AutoReproduccion,
                SaltarAutomatico = actual.SaltarAutomatico,
                MargenSalto = actual.MargenSalto,
                ConsultarAniSkip = actual.ConsultarAniSkip,
            };
        }
    }

    private static AjustesReproductor ObtenerActuales()
    {
        if (_actuales is not null) return _actuales;

        var ajustes = new AjustesReproductor();
        try
        {
            var ruta = ObtenerRuta();
            if (File.Exists(ruta))
            {
                var cargados = JsonSerializer.Deserialize<AjustesReproductor>(File.ReadAllText(ruta), Opciones);
                if (cargados is not null) ajustes = cargados;
            }
        }
        catch
        {
            // Archivo corrupto o sin permisos: se sigue con los valores por defecto.
            ajustes = new AjustesReproductor();
        }

        ajustes.MargenSalto = SaltosReproductor.MargenValido(ajustes.MargenSalto);
        _actuales = ajustes;
        return ajustes;
    }

    /// <summary>Aplica un cambio, lo guarda en disco y lo deja en memoria para el resto de la sesión.</summary>
    public static void Guardar(Action<AjustesReproductor> cambio)
    {
        lock (Candado)
        {
            var actual = ObtenerActuales();
            cambio(actual);
            actual.MargenSalto = SaltosReproductor.MargenValido(actual.MargenSalto);
            try
            {
                var ruta = ObtenerRuta();
                var carpeta = Path.GetDirectoryName(ruta);
                if (!string.IsNullOrEmpty(carpeta)) Directory.CreateDirectory(carpeta);
                File.WriteAllText(ruta, JsonSerializer.Serialize(actual, Opciones));
            }
            catch
            {
                // Sin sitio para escribir, el cambio vale para esta sesión.
            }
        }
    }
}

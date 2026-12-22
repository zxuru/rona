using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace RonaWin.Services;

/// <summary>Una release más nueva publicada en GitHub, con el autoextraible de Windows.</summary>
public sealed record ActualizacionDisponible(
    string Version,
    string Etiqueta,
    string NombreExe,
    long TamanoBytes,
    string UrlExe,
    string UrlSumas,
    string UrlRelease);

public sealed record ResultadoComprobacion(ActualizacionDisponible? Descarga, string? Error);

/// <summary>
/// Actualizaciones del cliente WinUI: mira la última release de GitHub, descarga el
/// autoextraible oficial y comprueba su SHA-256 contra el que publica la release.
/// No instala nada por su cuenta: el autoextraible extrae la versión nueva en su
/// carpeta y arranca RoNa; los datos del usuario quedan donde estaban.
/// </summary>
public static class Actualizaciones
{
    public const string Repositorio = "zxuru/rona";
    private const string NombreSumas = "SHA256SUMS-winui-windows.txt";

    private static readonly Uri ApiUltimaRelease = new($"https://api.github.com/repos/{Repositorio}/releases/latest");
    private static readonly HttpClient Http = CrearCliente();
    private static readonly SemaphoreSlim Candado = new(1, 1);
    private static readonly TimeSpan VigenciaComprobacion = TimeSpan.FromMinutes(10);

    private static ResultadoComprobacion? _ultimoResultado;
    private static DateTime _ultimaComprobacionUtc;
    private static bool _comprobada;

    public static string VersionActual { get; } = LeerVersionActual();

    /// <summary>Última release con actualización disponible para esta versión, si la hay.</summary>
    public static ActualizacionDisponible? Ultima { get; private set; }

    public static bool HayActualizacion => Ultima is { } ultima && EsMasNueva(ultima.Version, VersionActual);

    /// <summary>Se dispara cuando termina una comprobación correcta (puede llegar desde un hilo de fondo).</summary>
    public static event Action? Cambio;

    /// <summary>
    /// Carpeta oficial donde el autoextraible instala cada versión (como hermana de
    /// "Updates"). La variable de entorno es solo para pruebas.
    /// </summary>
    public static string CarpetaInstalacion
    {
        get
        {
            var prueba = Environment.GetEnvironmentVariable("RONA_INSTALACIONES_DIR");
            if (!string.IsNullOrWhiteSpace(prueba)) return Path.GetFullPath(prueba);
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs", "RoNa");
        }
    }

    /// <summary>Carpeta donde se guarda el autoextraible descargado. La variable de entorno es solo para pruebas.</summary>
    public static string CarpetaDescargas
    {
        get
        {
            var prueba = Environment.GetEnvironmentVariable("RONA_ACTUALIZACIONES_DIR");
            if (!string.IsNullOrWhiteSpace(prueba)) return prueba;
            return Path.Combine(CarpetaInstalacion, "Updates");
        }
    }

    private static HttpClient CrearCliente()
    {
        var cliente = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        cliente.DefaultRequestHeaders.UserAgent.ParseAdd("RoNa-Windows");
        return cliente;
    }

    private static string LeerVersionActual()
    {
        var ensamblado = typeof(Actualizaciones).Assembly;
        var informativa = ensamblado.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        var deInformacion = NormalizarVersion(informativa);
        if (deInformacion is not null) return deInformacion;
        var version = ensamblado.GetName().Version;
        return version is null ? "0.0.0" : $"{version.Major}.{version.Minor}.{Math.Max(version.Build, 0)}";
    }

    /// <summary>Deja solo la parte numérica de una versión ("v0.19.0" o "0.19.0+abc" dan "0.19.0").</summary>
    public static string? NormalizarVersion(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto)) return null;
        var coincidencia = Regex.Match(texto.Trim(), @"^[vV]?(\d+(?:\.\d+){0,3})");
        return coincidencia.Success ? coincidencia.Groups[1].Value : null;
    }

    /// <summary>Compara versiones por partes numéricas: 0.19.0 es más nueva que 0.18.0 y que 0.18.0.9.</summary>
    public static bool EsMasNueva(string? remota, string? actual)
    {
        var partesRemota = Partes(remota);
        var partesActual = Partes(actual);
        if (partesRemota is null || partesActual is null) return false;
        for (var i = 0; i < 4; i++)
        {
            if (partesRemota[i] != partesActual[i]) return partesRemota[i] > partesActual[i];
        }
        return false;
    }

    private static int[]? Partes(string? version)
    {
        var normalizada = NormalizarVersion(version);
        if (normalizada is null) return null;
        var partes = normalizada.Split('.');
        var numeros = new int[4];
        for (var i = 0; i < partes.Length && i < 4; i++)
        {
            if (!int.TryParse(partes[i], out numeros[i])) return null;
        }
        return numeros;
    }

    /// <summary>Lee las líneas "sha256  nombre" de un SHA256SUMS.</summary>
    public static Dictionary<string, string> ParsearSumas(string? contenido)
    {
        var sumas = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var linea in (contenido ?? "").Split('\n'))
        {
            var coincidencia = Regex.Match(linea.Trim(), @"^([0-9a-fA-F]{64})\s+\*?(.+)$");
            if (!coincidencia.Success) continue;
            var nombre = coincidencia.Groups[2].Value.Trim();
            if (nombre.StartsWith("./", StringComparison.Ordinal)) nombre = nombre[2..];
            if (nombre.Length == 0) continue;
            sumas[nombre] = coincidencia.Groups[1].Value.ToLowerInvariant();
        }
        return sumas;
    }

    private static bool EsUrlDeRelease(string? url)
    {
        return Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && uri.Scheme == Uri.UriSchemeHttps
            && string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase)
            && uri.AbsolutePath.StartsWith($"/{Repositorio}/releases/download/", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Mira la última release de GitHub. Guarda el resultado 10 minutos para no gastar
    /// el límite de peticiones de GitHub; con <paramref name="forzar"/> se salta la caché.
    /// </summary>
    public static async Task<ResultadoComprobacion> ComprobarAsync(bool forzar = false, CancellationToken ct = default)
    {
        await Candado.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!forzar && _comprobada && _ultimoResultado is not null
                && DateTime.UtcNow - _ultimaComprobacionUtc < VigenciaComprobacion)
            {
                return _ultimoResultado;
            }

            ResultadoComprobacion resultado;
            try
            {
                using var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
                limite.CancelAfter(TimeSpan.FromSeconds(20));
                using var peticion = new HttpRequestMessage(HttpMethod.Get, ApiUltimaRelease);
                peticion.Headers.Accept.ParseAdd("application/vnd.github+json");
                peticion.Headers.TryAddWithoutValidation("X-GitHub-Api-Version", "2022-11-28");
                using var respuesta = await Http.SendAsync(peticion, HttpCompletionOption.ResponseHeadersRead, limite.Token).ConfigureAwait(false);
                if (!respuesta.IsSuccessStatusCode)
                {
                    var limitada = respuesta.StatusCode == HttpStatusCode.Forbidden
                        && respuesta.Headers.TryGetValues("X-RateLimit-Remaining", out var restantes)
                        && restantes.FirstOrDefault() == "0";
                    var mensaje = limitada
                        ? "GitHub ha limitado las comprobaciones por ahora. Inténtalo dentro de un rato."
                        : $"GitHub respondió con un error ({(int)respuesta.StatusCode}). Inténtalo de nuevo más tarde.";
                    resultado = new ResultadoComprobacion(null, mensaje);
                }
                else
                {
                    await using var flujo = await respuesta.Content.ReadAsStreamAsync(limite.Token).ConfigureAwait(false);
                    using var documento = await JsonDocument.ParseAsync(flujo, cancellationToken: limite.Token).ConfigureAwait(false);
                    resultado = InterpretarRelease(documento.RootElement);
                }
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                resultado = new ResultadoComprobacion(null, "GitHub tardó demasiado en responder. Inténtalo de nuevo.");
            }
            catch (HttpRequestException)
            {
                resultado = new ResultadoComprobacion(null, "No se pudo conectar con GitHub. Comprueba tu conexión a internet.");
            }
            catch (JsonException)
            {
                resultado = new ResultadoComprobacion(null, "GitHub devolvió una respuesta que no se pudo leer. Inténtalo de nuevo.");
            }

            _ultimoResultado = resultado;
            if (resultado.Error is null)
            {
                _comprobada = true;
                _ultimaComprobacionUtc = DateTime.UtcNow;
                Ultima = resultado.Descarga;
                Cambio?.Invoke();
            }
            return resultado;
        }
        finally
        {
            Candado.Release();
        }
    }

    private static ResultadoComprobacion InterpretarRelease(JsonElement raiz)
    {
        if (raiz.ValueKind != JsonValueKind.Object)
            return new ResultadoComprobacion(null, "GitHub devolvió una respuesta inesperada.");

        var etiqueta = Texto(raiz, "tag_name");
        var version = NormalizarVersion(etiqueta);
        if (string.IsNullOrWhiteSpace(etiqueta) || version is null)
            return new ResultadoComprobacion(null, "La última release de GitHub no tiene una versión válida.");
        if (EsVerdadero(raiz, "draft") || EsVerdadero(raiz, "prerelease"))
            return new ResultadoComprobacion(null, null);
        if (!EsMasNueva(version, VersionActual))
            return new ResultadoComprobacion(null, null);

        if (!raiz.TryGetProperty("assets", out var assets) || assets.ValueKind != JsonValueKind.Array)
            return new ResultadoComprobacion(null, "La release nueva no publica archivos para Windows.");

        var nombreEsperado = $"rona-{version}-winui-windows-x64-autoextraible.exe";
        string? nombreExe = null;
        string? urlExe = null;
        string? urlSumas = null;
        long tamano = 0;

        foreach (var asset in assets.EnumerateArray())
        {
            if (asset.ValueKind != JsonValueKind.Object) continue;
            var nombre = Texto(asset, "name");
            var url = Texto(asset, "browser_download_url");
            if (nombre is null || url is null) continue;
            if (string.Equals(nombre, nombreEsperado, StringComparison.OrdinalIgnoreCase))
            {
                nombreExe = nombre;
                urlExe = url;
                tamano = Numero(asset, "size");
            }
            else if (string.Equals(nombre, NombreSumas, StringComparison.OrdinalIgnoreCase))
            {
                urlSumas = url;
            }
        }

        // Si el nombre del archivo no coincide exactamente con la versión del tag,
        // se acepta cualquier autoextraible de Windows de esa misma release.
        if (urlExe is null)
        {
            foreach (var asset in assets.EnumerateArray())
            {
                var nombre = Texto(asset, "name");
                var url = Texto(asset, "browser_download_url");
                if (nombre is null || url is null) continue;
                if (nombre.EndsWith("-winui-windows-x64-autoextraible.exe", StringComparison.OrdinalIgnoreCase))
                {
                    nombreExe = nombre;
                    urlExe = url;
                    tamano = Numero(asset, "size");
                    break;
                }
            }
        }

        if (nombreExe is null || urlExe is null || urlSumas is null || !EsUrlDeRelease(urlExe) || !EsUrlDeRelease(urlSumas))
            return new ResultadoComprobacion(null, "La release nueva no trae el autoextraible de Windows o le faltan las sumas SHA-256.");

        return new ResultadoComprobacion(
            new ActualizacionDisponible(
                version,
                etiqueta!,
                nombreExe,
                tamano,
                urlExe,
                urlSumas,
                Texto(raiz, "html_url") ?? ""),
            null);
    }

    private static string? Texto(JsonElement objeto, string propiedad) =>
        objeto.TryGetProperty(propiedad, out var valor) && valor.ValueKind == JsonValueKind.String ? valor.GetString() : null;

    private static bool EsVerdadero(JsonElement objeto, string propiedad) =>
        objeto.TryGetProperty(propiedad, out var valor) && valor.ValueKind == JsonValueKind.True;

    private static long Numero(JsonElement objeto, string propiedad) =>
        objeto.TryGetProperty(propiedad, out var valor) && valor.TryGetInt64(out var numero) ? numero : 0;

    /// <summary>
    /// Descarga el autoextraible en la carpeta de actualizaciones y lo deja en disco solo
    /// si su SHA-256 coincide con el que publica la release. Informa del progreso de 0 a 1.
    /// </summary>
    public static async Task<string> DescargarYVerificarAsync(
        ActualizacionDisponible actualizacion,
        IProgress<double>? progreso = null,
        CancellationToken ct = default)
    {
        if (!EsUrlDeRelease(actualizacion.UrlExe) || !EsUrlDeRelease(actualizacion.UrlSumas))
            throw new InvalidOperationException("La dirección de descarga no apunta a una release oficial de RoNa en GitHub.");
        if (string.IsNullOrWhiteSpace(actualizacion.NombreExe)
            || actualizacion.NombreExe.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0
            || actualizacion.NombreExe.Contains("..", StringComparison.Ordinal)
            || !actualizacion.NombreExe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("El nombre del archivo de actualización no es válido.");
        }

        var carpeta = CarpetaDescargas;
        Directory.CreateDirectory(carpeta);

        var sumas = await DescargarSumasAsync(actualizacion, ct).ConfigureAwait(false);
        if (!sumas.TryGetValue(actualizacion.NombreExe, out var esperado))
            throw new InvalidOperationException("La release no publica la suma SHA-256 del autoextraible. No se instaló nada.");

        var destino = Path.Combine(carpeta, actualizacion.NombreExe);
        if (File.Exists(destino) && await CoincideHashAsync(destino, esperado, ct).ConfigureAwait(false))
        {
            LimpiarDescargasViejas(carpeta, destino);
            progreso?.Report(1);
            return destino;
        }

        var parcial = destino + ".parcial";
        try
        {
            using var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
            limite.CancelAfter(TimeSpan.FromMinutes(30));
            using var respuesta = await Http.GetAsync(actualizacion.UrlExe, HttpCompletionOption.ResponseHeadersRead, limite.Token).ConfigureAwait(false);
            respuesta.EnsureSuccessStatusCode();
            var total = respuesta.Content.Headers.ContentLength ?? actualizacion.TamanoBytes;
            await using (var origen = await respuesta.Content.ReadAsStreamAsync(limite.Token).ConfigureAwait(false))
            await using (var salida = new FileStream(parcial, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                var buffer = new byte[81920];
                long leidos = 0;
                var ultimo = -1.0;
                int n;
                while ((n = await origen.ReadAsync(buffer, limite.Token).ConfigureAwait(false)) > 0)
                {
                    await salida.WriteAsync(buffer.AsMemory(0, n), limite.Token).ConfigureAwait(false);
                    leidos += n;
                    if (total > 0)
                    {
                        var fraccion = Math.Clamp((double)leidos / total, 0, 1);
                        if (fraccion - ultimo >= 0.005 || fraccion >= 1)
                        {
                            ultimo = fraccion;
                            progreso?.Report(fraccion);
                        }
                    }
                }
            }

            var real = await CalcularSha256Async(parcial, ct).ConfigureAwait(false);
            if (!string.Equals(real, esperado, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("La suma SHA-256 del archivo descargado no coincide con la publicada. Se borró la descarga y no se instaló nada.");

            File.Move(parcial, destino, overwrite: true);
            LimpiarDescargasViejas(carpeta, destino);
            progreso?.Report(1);
            return destino;
        }
        catch
        {
            try { if (File.Exists(parcial)) File.Delete(parcial); } catch { /* nada que limpiar */ }
            throw;
        }
    }

    private static async Task<Dictionary<string, string>> DescargarSumasAsync(ActualizacionDisponible actualizacion, CancellationToken ct)
    {
        using var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limite.CancelAfter(TimeSpan.FromSeconds(20));
        using var respuesta = await Http.GetAsync(actualizacion.UrlSumas, limite.Token).ConfigureAwait(false);
        respuesta.EnsureSuccessStatusCode();
        var texto = await respuesta.Content.ReadAsStringAsync(limite.Token).ConfigureAwait(false);
        return ParsearSumas(texto);
    }

    private static async Task<bool> CoincideHashAsync(string ruta, string esperado, CancellationToken ct)
    {
        var real = await CalcularSha256Async(ruta, ct).ConfigureAwait(false);
        return string.Equals(real, esperado, StringComparison.OrdinalIgnoreCase) && real.Length == 64;
    }

    private static async Task<string> CalcularSha256Async(string ruta, CancellationToken ct)
    {
        await using var flujo = new FileStream(ruta, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        var hash = await SHA256.HashDataAsync(flujo, ct).ConfigureAwait(false);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    private static bool MismaVersion(string? una, string? otra)
    {
        var partesUna = Partes(una);
        var partesOtra = Partes(otra);
        if (partesUna is null || partesOtra is null) return false;
        for (var i = 0; i < 4; i++)
        {
            if (partesUna[i] != partesOtra[i]) return false;
        }
        return true;
    }

    private static bool BorrarCarpetaSegura(string ruta, string baseDir)
    {
        try
        {
            var completa = Path.GetFullPath(ruta).TrimEnd(Path.DirectorySeparatorChar);
            var raiz = baseDir.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            if (!completa.StartsWith(raiz, StringComparison.OrdinalIgnoreCase)) return false;
            // No se siguen accesos directos ni uniones: podrían apuntar fuera de la carpeta oficial.
            if ((File.GetAttributes(completa) & FileAttributes.ReparsePoint) != 0) return false;
            Directory.Delete(completa, true);
            return true;
        }
        catch
        {
            return false;
        }
    }

    /// <summary>
    /// Libera lo que dejan las versiones anteriores cuando RoNa arranca desde una carpeta
    /// extraída por el autoextraible: versiones viejas, restos ".parcial" de extracciones
    /// interrumpidas hace más de un día y autoextraibles de versiones anteriores. Solo
    /// actúa si la carpeta actual es una versión dentro de la carpeta oficial; nunca toca
    /// datos del usuario ni carpetas ajenas (por ejemplo, un ZIP descomprimido a mano).
    /// Devuelve cuántas entradas eliminó.
    /// </summary>
    public static int LimpiarInstalacionesAnteriores(
        string? baseInstalacion = null,
        string? carpetaActual = null,
        string? versionActual = null)
    {
        var eliminados = 0;
        try
        {
            var baseDir = Path.GetFullPath(baseInstalacion ?? CarpetaInstalacion)
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            var actual = Path.GetFullPath(carpetaActual ?? AppContext.BaseDirectory)
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            var version = NormalizarVersion(versionActual ?? VersionActual);
            if (version is null) return 0;

            // Solo limpia si la app corre desde "<carpeta oficial>\<versión>".
            var padre = Path.GetDirectoryName(actual);
            if (padre is null
                || !string.Equals(Path.GetFullPath(padre).TrimEnd(Path.DirectorySeparatorChar), baseDir, StringComparison.OrdinalIgnoreCase))
            {
                return 0;
            }

            var nombreActual = Path.GetFileName(actual);
            if (NormalizarVersion(nombreActual) is null || !MismaVersion(nombreActual, version)) return 0;

            foreach (var dir in Directory.EnumerateDirectories(baseDir))
            {
                var nombre = Path.GetFileName(dir);
                var ruta = Path.GetFullPath(dir).TrimEnd(Path.DirectorySeparatorChar);
                if (string.Equals(ruta, actual, StringComparison.OrdinalIgnoreCase)) continue;

                if (nombre.EndsWith(".parcial", StringComparison.OrdinalIgnoreCase))
                {
                    try
                    {
                        if (Directory.GetLastWriteTimeUtc(dir) > DateTime.UtcNow.AddHours(-24)) continue;
                    }
                    catch { continue; }
                    if (BorrarCarpetaSegura(ruta, baseDir)) eliminados++;
                    continue;
                }

                var versionCarpeta = NormalizarVersion(nombre);
                if (versionCarpeta is null || !EsMasNueva(version, versionCarpeta)) continue;
                if (BorrarCarpetaSegura(ruta, baseDir)) eliminados++;
            }

            var updates = CarpetaDescargas;
            if (Directory.Exists(updates))
            {
                foreach (var archivo in Directory.EnumerateFiles(updates))
                {
                    var nombre = Path.GetFileName(archivo);
                    if (nombre.EndsWith(".parcial", StringComparison.OrdinalIgnoreCase))
                    {
                        try
                        {
                            if (File.GetLastWriteTimeUtc(archivo) > DateTime.UtcNow.AddHours(-24)) continue;
                            File.Delete(archivo);
                            eliminados++;
                        }
                        catch { /* en uso: se deja para la próxima */ }
                        continue;
                    }

                    if (!nombre.StartsWith("rona-", StringComparison.OrdinalIgnoreCase)
                        || !nombre.Contains("-winui-windows-x64-autoextraible", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }
                    var resto = nombre.Substring("rona-".Length);
                    var corte = resto.IndexOf("-winui-windows-x64-autoextraible", StringComparison.OrdinalIgnoreCase);
                    var versionArchivo = corte > 0 ? NormalizarVersion(resto.Substring(0, corte)) : null;
                    if (versionArchivo is null || !EsMasNueva(version, versionArchivo)) continue;
                    try
                    {
                        File.Delete(archivo);
                        eliminados++;
                    }
                    catch { /* en uso: se deja para la próxima */ }
                }
            }
        }
        catch
        {
            // La limpieza es opcional: nunca debe impedir que RoNa arranque.
        }
        return eliminados;
    }

    private static void LimpiarDescargasViejas(string carpeta, string destinoActual)
    {
        try
        {
            foreach (var archivo in Directory.EnumerateFiles(carpeta))
            {
                if (string.Equals(archivo, destinoActual, StringComparison.OrdinalIgnoreCase)) continue;
                var nombre = Path.GetFileName(archivo);
                if (nombre.StartsWith("rona-", StringComparison.OrdinalIgnoreCase)
                    && nombre.Contains("winui-windows-x64-autoextraible", StringComparison.OrdinalIgnoreCase))
                {
                    try { File.Delete(archivo); } catch { /* si está en uso se deja para la próxima */ }
                }
            }
        }
        catch
        {
            // La limpieza es opcional: no debe impedir actualizar.
        }
    }

    /// <summary>
    /// Abre el autoextraible cuando RoNa ya se cerró (para que la instancia única no
    /// rechace la versión nueva). El lanzador es un PowerShell oculto que espera al
    /// proceso actual y arranca el ejecutable; luego la app puede cerrarse.
    /// </summary>
    public static void InstalarYReiniciar(string rutaExe)
    {
        if (!File.Exists(rutaExe))
            throw new FileNotFoundException("No se encontró el autoextraible descargado.", rutaExe);

        var carpeta = Path.GetFullPath(CarpetaDescargas).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var rutaCompleta = Path.GetFullPath(rutaExe);
        if (!rutaCompleta.StartsWith(carpeta, StringComparison.OrdinalIgnoreCase)
            || !rutaCompleta.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Solo se puede instalar un autoextraible descargado por RoNa en su carpeta de actualizaciones.");
        }

        var rutaSegura = rutaCompleta.Replace("'", "''", StringComparison.Ordinal);
        // "--abrir" extrae la version nueva y la abre directamente, sin la ventana de bienvenida
        // del autoextraible (esa solo sale en la primera instalacion manual).
        var comando = $"Wait-Process -Id {Environment.ProcessId} -Timeout 60 -ErrorAction SilentlyContinue; Start-Process -FilePath '{rutaSegura}' -ArgumentList '--abrir'";
        var inicio = new ProcessStartInfo
        {
            FileName = "powershell.exe",
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden,
        };
        inicio.ArgumentList.Add("-NoProfile");
        inicio.ArgumentList.Add("-NonInteractive");
        inicio.ArgumentList.Add("-WindowStyle");
        inicio.ArgumentList.Add("Hidden");
        inicio.ArgumentList.Add("-Command");
        inicio.ArgumentList.Add(comando);
        if (Process.Start(inicio) is null)
            throw new InvalidOperationException("No se pudo preparar el reinicio para instalar la actualización.");
    }
}

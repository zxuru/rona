using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using RonaWin.Models;

namespace RonaWin.Services;

/// <summary>
/// Cliente HTTP contra la API local de RoNa. Usa la misma cookie de sesión y el
/// mismo contrato que el cliente Qt; no reimplementa lógica de proveedores.
/// </summary>
public sealed class RonaApi
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private readonly HttpClient _http;
    private readonly string _baseUrl;
    private readonly string _cookie;
    private readonly ConcurrentDictionary<string, byte[]?> _portadas = new();

    public RonaApi(string baseUrl, string cookie)
    {
        _baseUrl = baseUrl.TrimEnd('/');
        _cookie = cookie;
        _http = new HttpClient { Timeout = TimeSpan.FromMinutes(3) };
        _http.DefaultRequestHeaders.TryAddWithoutValidation("Cookie", _cookie);
        _http.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
    }

    public string BaseUrl => _baseUrl;
    public string Cookie => _cookie;

    private HttpRequestMessage Crear(HttpMethod metodo, string ruta, bool muta = false, HttpContent? cuerpo = null)
    {
        var req = new HttpRequestMessage(metodo, _baseUrl + ruta);
        if (muta) req.Headers.TryAddWithoutValidation("Origin", _baseUrl);
        if (cuerpo is not null) req.Content = cuerpo;
        return req;
    }

    private static StringContent Json(object? valor) =>
        new(JsonSerializer.Serialize(valor, JsonOptions), Encoding.UTF8, "application/json");

    private static async Task<string> LeerErrorAsync(HttpResponseMessage response, CancellationToken ct)
    {
        var status = (int)response.StatusCode;
        if (status == 401) return "La sesión con el servidor ha caducado. Reinicia la aplicación.";
        try
        {
            var texto = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            using var doc = JsonDocument.Parse(texto);
            if (doc.RootElement.TryGetProperty("error", out var error) && error.ValueKind == JsonValueKind.String)
            {
                var mensaje = error.GetString();
                if (!string.IsNullOrWhiteSpace(mensaje)) return mensaje!;
            }
        }
        catch { }
        return $"El servidor respondió con error {status}.";
    }

    private async Task<T> ObtenerAsync<T>(string ruta, CancellationToken ct = default)
    {
        using var response = await _http.GetAsync(_baseUrl + ruta, ct).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException(await LeerErrorAsync(response, ct).ConfigureAwait(false));
        var json = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        return JsonSerializer.Deserialize<T>(json, JsonOptions)
               ?? throw new InvalidOperationException("Respuesta vacía del servidor.");
    }

    private async Task EnviarSinRespuestaAsync(HttpMethod metodo, string ruta, object? cuerpo, CancellationToken ct = default)
    {
        using var req = Crear(metodo, ruta, muta: true, cuerpo: cuerpo is null ? null : Json(cuerpo));
        using var response = await _http.SendAsync(req, ct).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException(await LeerErrorAsync(response, ct).ConfigureAwait(false));
    }

    // --- Inicio y búsqueda ---

    public async Task<List<FeedItem>> GetFeedAsync(CancellationToken ct = default) =>
        (await ObtenerAsync<ItemsResponse<FeedItem>>("/api/feed", ct).ConfigureAwait(false)).Items;

    public async Task<List<FeedItem>> GetTrendingAsync(CancellationToken ct = default) =>
        (await ObtenerAsync<ItemsResponse<FeedItem>>("/api/trending", ct).ConfigureAwait(false)).Items;

    public async Task<List<ContinueItem>> GetContinueAsync(CancellationToken ct = default) =>
        (await ObtenerAsync<ItemsResponse<ContinueItem>>("/api/watch/recent", ct).ConfigureAwait(false)).Items;

    public async Task<List<AnimeSummary>> GetFavoritesAsync(CancellationToken ct = default) =>
        (await ObtenerAsync<FavoritesResponse>("/api/favorites", ct).ConfigureAwait(false)).Favorites;

    public async Task<List<AnimeSummary>> GetPlanToWatchAsync(CancellationToken ct = default) =>
        (await ObtenerAsync<ItemsResponse<AnimeSummary>>("/api/plan-to-watch", ct).ConfigureAwait(false)).Items;

    public async Task<List<AnimeSummary>> GetWatchedTitlesAsync(CancellationToken ct = default) =>
        (await ObtenerAsync<ItemsResponse<AnimeSummary>>("/api/watched-titles", ct).ConfigureAwait(false)).Items;

    /// <summary>
    /// Lee el flujo SSE de /api/search y entrega cada lote de resultados en cuanto llega.
    /// </summary>
    public async Task BuscarAsync(string consulta, Action<List<AnimeSummary>> alRecibirLote, CancellationToken ct)
    {
        var url = $"{_baseUrl}/api/search?q={Uri.EscapeDataString(consulta)}";
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        req.Headers.TryAddWithoutValidation("Accept", "text/event-stream");
        req.Headers.TryAddWithoutValidation("Cookie", _cookie);
        using var response = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException(await LeerErrorAsync(response, ct).ConfigureAwait(false));

        await using var stream = await response.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
        using var reader = new StreamReader(stream, Encoding.UTF8);
        while (!ct.IsCancellationRequested)
        {
            var linea = await reader.ReadLineAsync(ct).ConfigureAwait(false);
            if (linea is null) break;
            if (!linea.StartsWith("data:", StringComparison.Ordinal)) continue;
            var datos = linea[5..].Trim();
            if (datos.Length == 0) continue;

            try
            {
                using var doc = JsonDocument.Parse(datos);
                var root = doc.RootElement;
                if (!root.TryGetProperty("type", out var tipo) || tipo.GetString() != "results") continue;
                if (!root.TryGetProperty("results", out var resultados) || resultados.ValueKind != JsonValueKind.Array) continue;
                var lote = JsonSerializer.Deserialize<List<AnimeSummary>>(resultados.GetRawText(), JsonOptions) ?? [];
                if (lote.Count > 0) alRecibirLote(lote);
            }
            catch (JsonException)
            {
                // Un evento incompleto o de otro tipo no corta la búsqueda.
            }
        }
    }

    // --- Ficha ---

    private static string RutaAnime(string proveedor, string referencia) =>
        $"/api/anime/{Uri.EscapeDataString(proveedor)}/{Uri.EscapeDataString(referencia)}";

    public Task<AnimeDetail> GetAnimeAsync(string proveedor, string referencia, CancellationToken ct = default) =>
        ObtenerAsync<AnimeDetail>(RutaAnime(proveedor, referencia), ct);

    public async Task<List<Episode>> GetEpisodesAsync(string proveedor, string referencia, CancellationToken ct = default)
    {
        var todos = new List<Episode>();
        var baseRuta = RutaAnime(proveedor, referencia) + "/episodes";
        var primera = await ObtenerAsync<EpisodesResponse>(baseRuta, ct).ConfigureAwait(false);
        todos.AddRange(primera.Episodes);
        if (!primera.HasMore || primera.Episodes.Count == 0) return todos;

        // El servidor pagina de 100 en 100: con «total» se saben las páginas que
        // faltan y se piden a la vez. Antes se encadenaban una detrás de otra y
        // una ficha de 220 episodios tardaba una eternidad en abrirse.
        var tamano = primera.Episodes.Count;
        if (primera.Total is int total && total > tamano)
        {
            var paginas = Math.Min(50, (int)Math.Ceiling(total / (double)tamano));
            var tareas = Enumerable.Range(2, Math.Max(0, paginas - 1))
                .Select(pagina => ObtenerAsync<EpisodesResponse>($"{baseRuta}?page={pagina}", ct))
                .ToList();
            foreach (var respuesta in await Task.WhenAll(tareas).ConfigureAwait(false))
            {
                if (!respuesta.HasMore && respuesta.Episodes.Count == 0) break;
                todos.AddRange(respuesta.Episodes);
                if (!respuesta.HasMore) break;
            }
            return todos;
        }

        // Sin total fiable, por lotes pequeños y en orden hasta que una página diga que no hay más.
        for (var pagina = 2; pagina <= 50; pagina += 2)
        {
            var lote = new List<int> { pagina };
            if (pagina + 1 <= 50) lote.Add(pagina + 1);
            var respuestas = await Task.WhenAll(lote.Select(p => ObtenerAsync<EpisodesResponse>($"{baseRuta}?page={p}", ct))).ConfigureAwait(false);
            var seguir = true;
            for (var i = 0; i < respuestas.Length && seguir; i++)
            {
                todos.AddRange(respuestas[i].Episodes);
                if (!respuestas[i].HasMore || respuestas[i].Episodes.Count == 0) seguir = false;
            }
            if (!seguir) break;
        }
        return todos;
    }

    public async Task<List<AnimeSummary>> GetRelatedAsync(string proveedor, string referencia, CancellationToken ct = default)
    {
        try
        {
            return (await ObtenerAsync<ItemsResponse<AnimeSummary>>(RutaAnime(proveedor, referencia) + "/related", ct).ConfigureAwait(false)).Items;
        }
        catch
        {
            return [];
        }
    }

    // --- Marcas de biblioteca ---

    private Task MarcarAsync(string ruta, ProviderRef animeRef, bool valor, CancellationToken ct = default) =>
        EnviarSinRespuestaAsync(HttpMethod.Post, ruta, new { @ref = animeRef, value = valor }, ct);

    public Task MarcarFavoritoAsync(ProviderRef animeRef, bool valor, CancellationToken ct = default) =>
        MarcarAsync("/api/favorites", animeRef, valor, ct);

    public Task MarcarQuieroVerAsync(ProviderRef animeRef, bool valor, CancellationToken ct = default) =>
        MarcarAsync("/api/plan-to-watch", animeRef, valor, ct);

    public Task MarcarVistoAsync(ProviderRef animeRef, bool valor, CancellationToken ct = default) =>
        MarcarAsync("/api/watched-titles", animeRef, valor, ct);

    // --- Reproductor ---

    public async Task<List<StreamSource>> ResolveStreamAsync(string proveedor, string referencia, string modo,
        string? calidadPreferida = null, bool refrescar = false, CancellationToken ct = default)
    {
        var cuerpo = new Dictionary<string, object?>
        {
            ["episodeRef"] = new ProviderRef { ProviderId = proveedor, Value = referencia },
            ["mode"] = modo,
        };
        if (!string.IsNullOrWhiteSpace(calidadPreferida)) cuerpo["preferredQuality"] = calidadPreferida;
        if (refrescar) cuerpo["refresh"] = true;

        using var req = Crear(HttpMethod.Post, "/api/stream/resolve", muta: true, cuerpo: Json(cuerpo));
        using var response = await _http.SendAsync(req, ct).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException(await LeerErrorAsync(response, ct).ConfigureAwait(false));
        var json = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        var resuelto = JsonSerializer.Deserialize<StreamResolveResponse>(json, JsonOptions) ?? new StreamResolveResponse();

        var salida = new List<StreamSource>();
        foreach (var fuente in resuelto.Sources)
        {
            if (string.IsNullOrWhiteSpace(fuente.Url)) continue;
            if (fuente.Url.StartsWith('/')) fuente.Url = _baseUrl + fuente.Url;
            if (!fuente.Url.StartsWith(_baseUrl + "/stream/", StringComparison.Ordinal)) continue;

            // `mf=1`: modo para Media Foundation (WinUI). La playlist trae
            // extensiones que corresponden al contenedor real (.mp4/.ts), los
            // inicializadores fMP4 con su Content-Type y los segmentos TS sin
            // basura delante. `nativo=1` (FFmpeg/Qt) reempaqueta los fMP4 y
            // Media Foundation lo rechaza con SourceNotSupported.
            if (fuente.Kind == "hls" && !fuente.Url.Contains("mf=1", StringComparison.Ordinal))
            {
                fuente.Url += (fuente.Url.Contains('?') ? "&" : "?") + "mf=1";
            }
            fuente.Subtitles = (fuente.Subtitles ?? [])
                .Where(s => s.Url.StartsWith("/api/subtitles/", StringComparison.Ordinal) &&
                            (s.Format is "vtt" or "srt"))
                .Select(s => { s.Url = _baseUrl + s.Url; return s; })
                .ToList();
            salida.Add(fuente);
        }
        return salida;
    }

    public async Task<long?> IniciarWatchAsync(ProviderRef animeRef, ProviderRef episodeRef, string modo,
        double startAtS = 0, CancellationToken ct = default)
    {
        var cuerpo = new Dictionary<string, object?>
        {
            ["animeRef"] = animeRef,
            ["episodeRef"] = episodeRef,
            ["mode"] = modo,
        };
        if (startAtS > 0) cuerpo["startAtS"] = startAtS;

        try
        {
            using var req = Crear(HttpMethod.Post, "/api/watch", muta: true, cuerpo: Json(cuerpo));
            using var response = await _http.SendAsync(req, ct).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode) return null;
            var json = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            var r = JsonSerializer.Deserialize<WatchStartResponse>(json, JsonOptions);
            return r?.Id;
        }
        catch
        {
            // Si no se pudo abrir la sesión de visionado, el vídeo se reproduce
            // igual; sólo no se guardará el progreso de esta sesión.
            return null;
        }
    }

    public async Task ActualizarWatchAsync(long id, double posicionS, double duracionS, CancellationToken ct = default)
    {
        if (id <= 0) return;
        try
        {
            using var req = Crear(HttpMethod.Patch, $"/api/watch/{id}", muta: true,
                cuerpo: Json(new { positionS = posicionS, durationS = duracionS }));
            using var _ = await _http.SendAsync(req, ct).ConfigureAwait(false);
        }
        catch { /* la posición se reintenta en el siguiente latido */ }
    }

    // --- Ajustes ---

    public Task<SettingsDto> GetSettingsAsync(CancellationToken ct = default) =>
        ObtenerAsync<SettingsDto>("/api/settings", ct);

    public Task PatchSettingsAsync(Dictionary<string, object?> cambios, CancellationToken ct = default) =>
        EnviarSinRespuestaAsync(HttpMethod.Patch, "/api/settings", cambios, ct);

    // --- Portadas (proxy local con sesión) ---

    public async Task<byte[]?> GetCoverAsync(string proveedor, string referencia, CancellationToken ct = default)
    {
        var clave = proveedor + "\u001f" + referencia;
        if (_portadas.TryGetValue(clave, out var cacheada)) return cacheada;

        try
        {
            var ruta = $"/api/cover/{Uri.EscapeDataString(proveedor)}/{Uri.EscapeDataString(referencia)}";
            using var req = new HttpRequestMessage(HttpMethod.Get, _baseUrl + ruta);
            req.Headers.TryAddWithoutValidation("Cookie", _cookie);
            req.Headers.TryAddWithoutValidation("Accept", "image/*");
            using var response = await _http.SendAsync(req, ct).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
            {
                _portadas[clave] = null;
                return null;
            }
            var bytes = await response.Content.ReadAsByteArrayAsync(ct).ConfigureAwait(false);
            _portadas[clave] = bytes;
            return bytes;
        }
        catch
        {
            return null;
        }
    }
}

using System.Net;
using System.Net.Sockets;
using System.Text;

namespace RonaWin.Services;

/// <summary>
/// Puente local para que el reproductor nativo pueda abrir una descarga.
/// MediaPlayerElement no manda la cookie de sesión, así que el cliente levanta
/// un servidor mínimo en 127.0.0.1 que reenvía cada petición al servidor de RoNa
/// con la cookie puesta. Sirve igual para el MP4 (con rangos, para poder buscar
/// dentro del vídeo) que para la playlist HLS de una descarga en segmentos.
/// </summary>
public sealed class PuenteDescargas : IDisposable
{
    private readonly string _baseUrl;
    private readonly HttpClient _http;
    private readonly TcpListener _escucha;
    private readonly CancellationTokenSource _cts = new();
    private readonly string _prefijo;
    private bool _dispuesto;

    public PuenteDescargas(string baseUrl, string cookie)
    {
        _baseUrl = baseUrl.TrimEnd('/');
        _http = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        _http.DefaultRequestHeaders.TryAddWithoutValidation("Cookie", cookie);
        _escucha = new TcpListener(IPAddress.Loopback, 0);
        _escucha.Start();
        var puerto = ((IPEndPoint)_escucha.LocalEndpoint).Port;
        _prefijo = $"http://127.0.0.1:{puerto}";
        _ = AceptarAsync();
    }

    /// <summary>URL local que el reproductor puede abrir sin credenciales.</summary>
    public string UrlDescarga(long id) => $"{_prefijo}/api/downloads/{id}/file";

    private async Task AceptarAsync()
    {
        while (!_cts.IsCancellationRequested)
        {
            TcpClient cliente;
            try
            {
                cliente = await _escucha.AcceptTcpClientAsync(_cts.Token).ConfigureAwait(false);
            }
            catch (OperationCanceledException) { break; }
            catch (ObjectDisposedException) { break; }
            catch (SocketException) { break; }
            _ = AtenderAsync(cliente);
        }
    }

    private async Task AtenderAsync(TcpClient cliente)
    {
        using (cliente)
        {
            try
            {
                cliente.NoDelay = true;
                var flujo = cliente.GetStream();
                var cabecera = await LeerCabeceraAsync(flujo).ConfigureAwait(false);
                if (cabecera is null) return;

                var lineas = cabecera.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
                if (lineas.Length == 0) return;
                var partes = lineas[0].Split(' ');
                if (partes.Length < 2) return;
                var metodo = partes[0].ToUpperInvariant();
                var destino = partes[1];
                if (!destino.StartsWith('/')) destino = "/" + destino;

                using var req = new HttpRequestMessage(new HttpMethod(metodo), _baseUrl + destino);
                foreach (var linea in lineas.Skip(1))
                {
                    var dos = linea.IndexOf(':');
                    if (dos <= 0) continue;
                    var nombre = linea[..dos].Trim();
                    var valor = linea[(dos + 1)..].Trim();
                    if (nombre.Equals("Range", StringComparison.OrdinalIgnoreCase))
                        req.Headers.TryAddWithoutValidation("Range", valor);
                }

                using var respuesta = await _http
                    .SendAsync(req, HttpCompletionOption.ResponseHeadersRead, _cts.Token)
                    .ConfigureAwait(false);

                var codigo = (int)respuesta.StatusCode;
                var largo = respuesta.Content.Headers.ContentLength;
                var texto = new StringBuilder();
                texto.Append($"HTTP/1.1 {codigo} {respuesta.ReasonPhrase ?? "OK"}\r\n");
                Agregar(texto, "Content-Type", respuesta.Content.Headers.ContentType?.ToString());
                Agregar(texto, "Content-Range", respuesta.Content.Headers.ContentRange?.ToString());
                Agregar(texto, "Accept-Ranges", "bytes");
                Agregar(texto, "Cache-Control", "no-store");
                Agregar(texto, "Connection", "close");

                if (metodo == "HEAD" || codigo is 204 or 304)
                {
                    if (largo is not null) Agregar(texto, "Content-Length", largo.Value.ToString(System.Globalization.CultureInfo.InvariantCulture));
                    texto.Append("\r\n");
                    await flujo.WriteAsync(Encoding.ASCII.GetBytes(texto.ToString()), _cts.Token).ConfigureAwait(false);
                    return;
                }

                if (largo is null)
                {
                    // Respuestas sin longitud (una playlist pequeña): se leen enteras.
                    var bytes = await respuesta.Content.ReadAsByteArrayAsync(_cts.Token).ConfigureAwait(false);
                    Agregar(texto, "Content-Length", bytes.Length.ToString(System.Globalization.CultureInfo.InvariantCulture));
                    texto.Append("\r\n");
                    await flujo.WriteAsync(Encoding.ASCII.GetBytes(texto.ToString()), _cts.Token).ConfigureAwait(false);
                    await flujo.WriteAsync(bytes, _cts.Token).ConfigureAwait(false);
                }
                else
                {
                    // Archivo grande: se reenvía a trozos, sin cargarlo en memoria.
                    Agregar(texto, "Content-Length", largo.Value.ToString(System.Globalization.CultureInfo.InvariantCulture));
                    texto.Append("\r\n");
                    await flujo.WriteAsync(Encoding.ASCII.GetBytes(texto.ToString()), _cts.Token).ConfigureAwait(false);
                    await using var origen = await respuesta.Content.ReadAsStreamAsync(_cts.Token).ConfigureAwait(false);
                    var buffer = new byte[64 * 1024];
                    int leidos;
                    while ((leidos = await origen.ReadAsync(buffer, _cts.Token).ConfigureAwait(false)) > 0)
                        await flujo.WriteAsync(buffer.AsMemory(0, leidos), _cts.Token).ConfigureAwait(false);
                }
                await flujo.FlushAsync(_cts.Token).ConfigureAwait(false);
            }
            catch
            {
                // El reproductor cierra conexiones a mitad de una búsqueda o al salir:
                // no es un error que haya que contar.
            }
        }
    }

    private static void Agregar(StringBuilder texto, string nombre, string? valor)
    {
        if (!string.IsNullOrEmpty(valor)) texto.Append($"{nombre}: {valor}\r\n");
    }

    private static async Task<string?> LeerCabeceraAsync(NetworkStream flujo)
    {
        var buffer = new byte[4096];
        var texto = new StringBuilder();
        while (texto.Length < 32768)
        {
            var leidos = await flujo.ReadAsync(buffer).ConfigureAwait(false);
            if (leidos <= 0) break;
            texto.Append(Encoding.ASCII.GetString(buffer, 0, leidos));
            if (texto.ToString().Contains("\r\n\r\n", StringComparison.Ordinal)) break;
        }
        var todo = texto.ToString();
        var fin = todo.IndexOf("\r\n\r\n", StringComparison.Ordinal);
        if (fin >= 0) return todo[..fin];
        return todo.Length > 0 ? todo : null;
    }

    public void Dispose()
    {
        if (_dispuesto) return;
        _dispuesto = true;
        try { _cts.Cancel(); } catch { }
        try { _escucha.Stop(); } catch { }
        try { _http.Dispose(); } catch { }
        try { _cts.Dispose(); } catch { }
    }
}

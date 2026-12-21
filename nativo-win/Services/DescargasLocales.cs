using RonaWin.Models;

namespace RonaWin.Services;

/// <summary>
/// Empareja un episodio del historial con una descarga completa del equipo.
/// «Continuar viendo» e Historial lo usan para abrir el archivo guardado en
/// lugar de volver a buscar fuentes en el proveedor.
/// </summary>
public static class DescargasLocales
{
    public static async Task<DownloadItem?> BuscarCompletaAsync(
        RonaApi api, ProviderRef episodio, string modo, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(episodio.ProviderId) || string.IsNullOrWhiteSpace(episodio.Value)) return null;
        try
        {
            var descargas = await api.GetDownloadsAsync(ct).ConfigureAwait(false);
            var delEpisodio = descargas
                .Where(d => d.Status == "complete"
                    && string.Equals(d.EpisodeRef.ProviderId, episodio.ProviderId, StringComparison.OrdinalIgnoreCase)
                    && string.Equals(d.EpisodeRef.Value, episodio.Value, StringComparison.Ordinal))
                .OrderByDescending(d => d.UpdatedAt, StringComparer.Ordinal)
                .ToList();
            // Primero la descarga en el mismo idioma en que se estaba viendo;
            // si no la hay, cualquier copia completa del episodio sirve.
            return delEpisodio.FirstOrDefault(d => string.Equals(d.Mode, modo, StringComparison.OrdinalIgnoreCase))
                ?? delEpisodio.FirstOrDefault();
        }
        catch (OperationCanceledException)
        {
            return null;
        }
        catch
        {
            // Sin la lista de descargas se sigue por el proveedor, como antes.
            return null;
        }
    }
}

namespace RonaWin.Services;

/// <summary>
/// Registro de diagnóstico opcional. Sólo escribe si RONA_WIN_LOG=1; en uso
/// normal no toca disco. Sirve para depurar el reproductor en equipos donde no
/// se puede mirar la ventana (por ejemplo, con Smart App Control bloqueando).
/// </summary>
public static class Registro
{
    private static readonly bool Activo = Environment.GetEnvironmentVariable("RONA_WIN_LOG") == "1";
    private static readonly object Candado = new();

    public static bool EstaActivo => Activo;

    public static void Escribe(string mensaje)
    {
        if (!Activo) return;
        try
        {
            lock (Candado)
            {
                File.AppendAllText(
                    Path.Combine(AppContext.BaseDirectory, "rona-win.log"),
                    $"{DateTime.Now:HH:mm:ss.fff} [{Environment.CurrentManagedThreadId}] {mensaje}{Environment.NewLine}");
            }
        }
        catch
        {
            // El diagnóstico nunca tumba la app.
        }
    }
}

using System.Threading;
using Microsoft.UI.Xaml;
using RonaWin.Services;

namespace RonaWin;

public partial class App : Application
{
    private Mutex? _instanciaUnica;
    private bool _esPrimeraInstancia;

    public static RonaApi? Api { get; set; }
    public static ServerHost Server { get; } = new();
    public static MainWindow? Shell { get; private set; }

    /// <summary>
    /// Sube cada vez que Ajustes guarda un cambio en los proveedores (cuáles se
    /// usan o su orden). Buscar e Inicio lo comparan para no seguir enseñando
    /// resultados de un proveedor que el usuario acaba de apagar.
    /// </summary>
    public static int VersionProveedores { get; private set; }

    public static void NotificarCambioProveedores() => VersionProveedores++;

    public App()
    {
        try
        {
            InitializeComponent();
        }
        catch (Exception ex)
        {
            AnotarFallo("InitializeComponent", ex);
            throw;
        }

        UnhandledException += (_, e) => AnotarFallo("UnhandledException", e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => AnotarFallo("AppDomain", e.ExceptionObject as Exception);
        _instanciaUnica = new Mutex(initiallyOwned: true, @"Local\RoNa.Native.WinUI", out _esPrimeraInstancia);
    }

    /// <summary>Deja rastro de un fallo de arranque en la carpeta del ejecutable.</summary>
    internal static void AnotarFallo(string origen, Exception? ex)
    {
        try
        {
            File.AppendAllText(
                Path.Combine(AppContext.BaseDirectory, "rona-startup-error.log"),
                $"{DateTime.Now:HH:mm:ss.fff} [{origen}] {ex}{Environment.NewLine}{Environment.NewLine}");
        }
        catch
        {
            // Sin log no hay más que hacer; no se enmascara el fallo original.
        }
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        if (!_esPrimeraInstancia)
        {
            Exit();
            return;
        }

        try
        {
            Shell = new MainWindow();
            Shell.Activate();
            // Si venimos de una versión nueva extraída por el autoextraible, liberar en
            // segundo plano las versiones anteriores sin retrasar la ventana.
            _ = Task.Run(() => Actualizaciones.LimpiarInstalacionesAnteriores());
        }
        catch (Exception ex)
        {
            AnotarFallo("OnLaunched", ex);
            throw;
        }
    }
}

using System.Runtime.InteropServices;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;
using RonaWin.Services;
using RonaWin.Views;
using Windows.Graphics;
using WinRT.Interop;

namespace RonaWin;

public sealed partial class MainWindow : Window
{
    private bool _iniciado;
    private bool _modoReproductor;

    public MainWindow()
    {
        InitializeComponent();

        ExtendsContentIntoTitleBar = true;
        SetTitleBar(BarraTitulo);
        try { AppWindow.Resize(new SizeInt32(1320, 860)); } catch { }
        AplicarIconoVentana();
        Closed += (_, _) =>
        {
            LiberarIconos();
            App.Server.Stop();
        };
    }

    private async void Raiz_Loaded(object sender, RoutedEventArgs e)
    {
        if (_iniciado) return;
        _iniciado = true;
        // La barra de tareas y Alt+Tab leen el icono cuando la ventana ya está
        // activa; se reafirma aquí además de en el constructor.
        AplicarIconoVentana();
        await IniciarServidorAsync();
    }

    // --- Icono de la ventana (barra de tareas, Alt+Tab y barra de título) ---
    //
    // `AppWindow.SetIcon` no basta en todos los arranques del cliente sin
    // empaquetar: según cómo se lance (dotnet run, consola, etc.) la ventana se
    // queda con el icono genérico. Se fija también por Win32, que es de donde lo
    // leen la barra de tareas y el selector de ventanas: WM_SETICON con los
    // tamaños grande y pequeño, y el icono de la clase de ventana.

    private const uint WM_SETICON = 0x0080;
    private const int ICON_SMALL = 0;
    private const int ICON_BIG = 1;
    private const uint IMAGE_ICON = 1;
    private const uint LR_LOADFROMFILE = 0x0010;
    private const int SM_CXICON = 11;
    private const int SM_CYICON = 12;
    private const int SM_CXSMICON = 49;
    private const int SM_CYSMICON = 50;
    private const int GCLP_HICON = -14;
    private const int GCLP_HICONSM = -34;

    private IntPtr _iconoGrande;
    private IntPtr _iconoPequeno;

    private void AplicarIconoVentana()
    {
        var ruta = Path.Combine(AppContext.BaseDirectory, "Assets", "AppIcon.ico");
        if (!File.Exists(ruta)) return;

        try { AppWindow.SetIcon(ruta); } catch { }

        try
        {
            var hwnd = WindowNative.GetWindowHandle(this);
            if (hwnd == IntPtr.Zero) return;

            if (_iconoGrande == IntPtr.Zero)
            {
                _iconoGrande = LoadImage(IntPtr.Zero, ruta, IMAGE_ICON,
                    GetSystemMetrics(SM_CXICON), GetSystemMetrics(SM_CYICON), LR_LOADFROMFILE);
            }
            if (_iconoPequeno == IntPtr.Zero)
            {
                _iconoPequeno = LoadImage(IntPtr.Zero, ruta, IMAGE_ICON,
                    GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), LR_LOADFROMFILE);
            }

            if (_iconoGrande != IntPtr.Zero)
            {
                SendMessage(hwnd, WM_SETICON, (IntPtr)ICON_BIG, _iconoGrande);
                SetClassLongPtr(hwnd, GCLP_HICON, _iconoGrande);
            }
            if (_iconoPequeno != IntPtr.Zero)
            {
                SendMessage(hwnd, WM_SETICON, (IntPtr)ICON_SMALL, _iconoPequeno);
                SetClassLongPtr(hwnd, GCLP_HICONSM, _iconoPequeno);
            }
        }
        catch
        {
            // Si Win32 falla queda el icono que puso AppWindow.SetIcon y el del .exe.
        }
    }

    private void LiberarIconos()
    {
        if (_iconoGrande != IntPtr.Zero)
        {
            DestroyIcon(_iconoGrande);
            _iconoGrande = IntPtr.Zero;
        }
        if (_iconoPequeno != IntPtr.Zero)
        {
            DestroyIcon(_iconoPequeno);
            _iconoPequeno = IntPtr.Zero;
        }
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr LoadImage(IntPtr hInst, string name, uint type, int cx, int cy, uint fuLoad);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", EntryPoint = "SetClassLongPtrW")]
    private static extern IntPtr SetClassLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int nIndex);

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr hIcon);

    private async void BotonReintentar_Click(object sender, RoutedEventArgs e)
    {
        await IniciarServidorAsync();
    }

    private async Task IniciarServidorAsync()
    {
        Cargando.Visibility = Visibility.Visible;
        Progreso.IsActive = true;
        Progreso.Visibility = Visibility.Visible;
        BotonReintentar.Visibility = Visibility.Collapsed;
        TextoEstado.Text = "Preparando tu rincón de anime…";
        TextoDetalle.Text = "Conectando con el servidor local de RoNa.";

        try
        {
            var listo = await Task.Run(() => App.Server.StartAsync());
            App.Api = new RonaApi(listo.BaseUrl, listo.Cookie);
            Cargando.Visibility = Visibility.Collapsed;
            IrInicio();
        }
        catch (Exception ex)
        {
            Progreso.IsActive = false;
            Progreso.Visibility = Visibility.Collapsed;
            TextoEstado.Text = "No se pudo iniciar RoNa";
            TextoDetalle.Text = ex.Message;
            BotonReintentar.Visibility = Visibility.Visible;
        }
    }

    // --- Navegación ---

    private void NavInicio_Click(object sender, RoutedEventArgs e) => IrInicio();
    private void NavBuscar_Click(object sender, RoutedEventArgs e) => IrBuscar();
    private void NavAjustes_Click(object sender, RoutedEventArgs e) => IrAjustes();

    public void IrInicio()
    {
        if (RootFrame.Content is HomePage)
        {
            MarcarNav("inicio");
            return;
        }
        RootFrame.Navigate(typeof(HomePage));
    }

    public void IrBuscar()
    {
        if (RootFrame.Content is SearchPage)
        {
            MarcarNav("buscar");
            return;
        }
        RootFrame.Navigate(typeof(SearchPage));
    }

    public void IrAjustes()
    {
        if (RootFrame.Content is SettingsPage)
        {
            MarcarNav("ajustes");
            return;
        }
        RootFrame.Navigate(typeof(SettingsPage));
    }

    public void IrDetalle(string proveedor, string referencia, IReadOnlyList<AnimeSummary>? variantes = null) =>
        RootFrame.Navigate(typeof(DetailPage), new DetailArgs(proveedor, referencia, variantes));

    public void IrReproductor(PlayerArgs args) =>
        RootFrame.Navigate(typeof(PlayerPage), args);

    /// <summary>Vuelve a la pantalla anterior; si no hay historial, a Inicio.</summary>
    public void Volver()
    {
        if (RootFrame.CanGoBack)
        {
            RootFrame.GoBack();
            return;
        }
        IrInicio();
    }

    private void RootFrame_Navigated(object sender, NavigationEventArgs e)
    {
        switch (e.SourcePageType.Name)
        {
            case nameof(HomePage): MarcarNav("inicio"); break;
            case nameof(SearchPage): MarcarNav("buscar"); break;
            case nameof(SettingsPage): MarcarNav("ajustes"); break;
        }
        AplicarModoReproductor(e.SourcePageType == typeof(PlayerPage));
    }

    private void MarcarNav(string seccion)
    {
        NavInicio.IsChecked = seccion == "inicio";
        NavBuscar.IsChecked = seccion == "buscar";
        NavAjustes.IsChecked = seccion == "ajustes";
    }

    /// <summary>En el reproductor la barra lateral desaparece y el vídeo usa todo el ancho.</summary>
    private void AplicarModoReproductor(bool activo)
    {
        if (_modoReproductor == activo) return;
        _modoReproductor = activo;

        if (activo)
        {
            ColumnaLateral.Width = new GridLength(0);
            BarraLateral.Visibility = Visibility.Collapsed;
            Grid.SetColumn(RootFrame, 0);
            Grid.SetColumnSpan(RootFrame, 2);
        }
        else
        {
            ColumnaLateral.Width = new GridLength(232);
            BarraLateral.Visibility = Visibility.Visible;
            Grid.SetColumn(RootFrame, 1);
            Grid.SetColumnSpan(RootFrame, 1);
        }
    }
}

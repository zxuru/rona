using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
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
    private bool _lateralColapsado;
    private bool _pantallaCompleta;
    private RectInt32 _rectPrevio;
    private bool _maximizadaPrevia;

    /// <summary>Si la ventana está en modo pantalla completa (solo el reproductor).</summary>
    public bool PantallaCompleta => _pantallaCompleta;

    public MainWindow()
    {
        InitializeComponent();

        ExtendsContentIntoTitleBar = true;
        SetTitleBar(BarraTitulo);
        try { AppWindow.Resize(new SizeInt32(1320, 860)); } catch { }
        AplicarIconoVentana();
        // La lupa vive dentro de la plantilla del cuadro de búsqueda y ahí no se
        // pueden declarar eventos: se engancha cuando la plantilla ya existe.
        CajaBusquedaSuperior.Loaded += (_, _) => EngancharLupaBusqueda();
        Actualizaciones.Cambio += Actualizaciones_Cambio;
        Closed += (_, _) =>
        {
            Actualizaciones.Cambio -= Actualizaciones_Cambio;
            LiberarIconos();
            App.Server.Stop();
        };
    }

    // --- Aviso de actualización en el menú lateral ---

    private void Actualizaciones_Cambio() => DispatcherQueue.TryEnqueue(ActualizarPuntoActualizacion);

    private void ActualizarPuntoActualizacion()
    {
        var hay = Actualizaciones.HayActualizacion;
        PuntoActualizacion.Visibility = hay ? Visibility.Visible : Visibility.Collapsed;
        ToolTipService.SetToolTip(NavAjustes, hay ? "Ajustes · hay una actualización disponible" : "Ajustes");
    }

    private async Task ComprobarActualizacionAlIniciarAsync()
    {
        try { await Actualizaciones.ComprobarAsync(); }
        catch { /* sin red o sin GitHub: se puede reintentar desde Ajustes */ }
        ActualizarPuntoActualizacion();
    }

    private async void Raiz_Loaded(object sender, RoutedEventArgs e)
    {
        if (_iniciado) return;
        _iniciado = true;
        // La barra de tareas y Alt+Tab leen el icono cuando la ventana ya está
        // activa; se reafirma aquí además de en el constructor.
        AplicarIconoVentana();
        await IniciarServidorAsync();
        _ = ComprobarActualizacionAlIniciarAsync();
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
    private void NavHistorial_Click(object sender, RoutedEventArgs e) => IrHistorial();
    private void NavDescargas_Click(object sender, RoutedEventArgs e) => IrDescargas();
    private void NavListas_Click(object sender, RoutedEventArgs e) => IrListas();
    private void NavPerfil_Click(object sender, RoutedEventArgs e) => IrPerfil();
    private void NavAjustes_Click(object sender, RoutedEventArgs e) => IrAjustes();

    private void BotonMenuLateral_Click(object sender, RoutedEventArgs e)
    {
        _lateralColapsado = !_lateralColapsado;
        AplicarEstadoLateral();
    }

    private void AplicarEstadoLateral()
    {
        var colapsado = _lateralColapsado;
        var visibilidad = colapsado ? Visibility.Collapsed : Visibility.Visible;
        ColumnaLateral.Width = new GridLength(colapsado ? 72 : 232);
        MarcaLateral.Visibility = visibilidad;
        EtiquetaExplorar.Visibility = visibilidad;
        EtiquetaBiblioteca.Visibility = visibilidad;
        EtiquetaSistema.Visibility = visibilidad;
        TarjetaLateral.Visibility = visibilidad;
        BotonMenuLateral.HorizontalAlignment = colapsado ? HorizontalAlignment.Center : HorizontalAlignment.Left;

        // Colapsado: cada botón conserva un área de 44x44 centrada para que el resalte
        // (fondo del botón activo) no quede como una tira fina alrededor del icono.
        AplicarBotonNav(NavInicio, NavInicioTexto, colapsado, primero: true);
        AplicarBotonNav(NavHistorial, NavHistorialTexto, colapsado, primero: false);
        AplicarBotonNav(NavDescargas, NavDescargasTexto, colapsado, primero: false);
        AplicarBotonNav(NavListas, NavListasTexto, colapsado, primero: false);
        AplicarBotonNav(NavPerfil, NavPerfilTexto, colapsado, primero: false);
        AplicarBotonNav(NavAjustes, NavAjustesTexto, colapsado, primero: false);
    }

    private static void AplicarBotonNav(ToggleButton boton, TextBlock texto, bool colapsado, bool primero)
    {
        texto.Visibility = colapsado ? Visibility.Collapsed : Visibility.Visible;
        boton.HorizontalAlignment = colapsado ? HorizontalAlignment.Center : HorizontalAlignment.Stretch;
        boton.HorizontalContentAlignment = colapsado ? HorizontalAlignment.Center : HorizontalAlignment.Left;
        boton.Width = colapsado ? 44 : double.NaN;
        boton.Padding = colapsado ? new Thickness(0) : new Thickness(12, 0, 12, 0);
        boton.Margin = colapsado && primero ? new Thickness(0, 8, 0, 0) : new Thickness(0);
    }

    private bool _lupaEnganchada;

    private void EngancharLupaBusqueda()
    {
        if (_lupaEnganchada) return;
        CajaBusquedaSuperior.ApplyTemplate();
        if (BuscarDescendiente<Button>(CajaBusquedaSuperior, "BotonLupa") is not { } lupa) return;
        _lupaEnganchada = true;
        lupa.Click += (_, _) => BuscarDesdeSuperior(TextoBusquedaSuperior);
    }

    private static T? BuscarDescendiente<T>(DependencyObject raiz, string nombre) where T : FrameworkElement
    {
        var total = Microsoft.UI.Xaml.Media.VisualTreeHelper.GetChildrenCount(raiz);
        for (var i = 0; i < total; i++)
        {
            var hijo = Microsoft.UI.Xaml.Media.VisualTreeHelper.GetChild(raiz, i);
            if (hijo is T elemento && elemento.Name == nombre) return elemento;
            if (BuscarDescendiente<T>(hijo, nombre) is { } encontrado) return encontrado;
        }
        return null;
    }

    private void CajaBusquedaSuperior_KeyDown(object sender, Microsoft.UI.Xaml.Input.KeyRoutedEventArgs e)
    {
        if (e.Key != Windows.System.VirtualKey.Enter) return;
        e.Handled = true;
        BuscarDesdeSuperior((CajaBusquedaSuperior.Text ?? "").Trim());
    }

    /// <summary>Lo que hay escrito ahora mismo en la barra de búsqueda de la barra de título.</summary>
    public string TextoBusquedaSuperior => CajaBusquedaSuperior.Text ?? "";

    /// <summary>Enfoca la barra de búsqueda de la barra de título y selecciona lo que tenga.</summary>
    public void EnfocarBusquedaSuperior()
    {
        CajaBusquedaSuperior.Focus(FocusState.Programmatic);
        CajaBusquedaSuperior.SelectAll();
    }

    /// <summary>
    /// Busca desde la barra de la barra de título: refleja el texto, abre Buscar y
    /// lanza la búsqueda. Es el único punto de entrada de búsqueda de la ventana
    /// (Enter en la barra superior o los botones de sugerencia de la página Buscar).
    /// </summary>
    public async void BuscarDesdeSuperior(string consulta)
    {
        var texto = (consulta ?? "").Trim();
        if (texto.Length == 0)
        {
            EnfocarBusquedaSuperior();
            return;
        }
        SincronizarBusquedaSuperior(texto);
        IrBuscar();
        await Task.Yield();
        if (RootFrame.Content is SearchPage pagina)
            pagina.BuscarDesdeExterno(texto);
    }

    /// <summary>Refleja en el buscador de la barra superior lo que se busque desde la página de Buscar.</summary>
    public void SincronizarBusquedaSuperior(string consulta)
    {
        if (string.Equals(CajaBusquedaSuperior.Text, consulta, StringComparison.Ordinal)) return;
        CajaBusquedaSuperior.Text = consulta;
    }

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

    public void IrHistorial()
    {
        if (RootFrame.Content is HistoryPage)
        {
            MarcarNav("historial");
            return;
        }
        RootFrame.Navigate(typeof(HistoryPage));
    }

    public void IrDescargas()
    {
        if (RootFrame.Content is DownloadsPage)
        {
            MarcarNav("descargas");
            return;
        }
        RootFrame.Navigate(typeof(DownloadsPage));
    }

    public void IrListas()
    {
        if (RootFrame.Content is ListsPage)
        {
            MarcarNav("listas");
            return;
        }
        RootFrame.Navigate(typeof(ListsPage));
    }

    /// <summary>Abre una lista personalizada concreta.</summary>
    public void IrLista(long id, string nombre) =>
        RootFrame.Navigate(typeof(ListDetailPage), new ListaArgs(id, nombre));

    public void IrPerfil()
    {
        if (RootFrame.Content is ProfilePage)
        {
            MarcarNav("perfil");
            return;
        }
        RootFrame.Navigate(typeof(ProfilePage));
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
            case nameof(HistoryPage): MarcarNav("historial"); break;
            case nameof(DownloadsPage): MarcarNav("descargas"); break;
            case nameof(ListsPage): MarcarNav("listas"); break;
            case nameof(ListDetailPage): MarcarNav("listas"); break;
            case nameof(ProfilePage): MarcarNav("perfil"); break;
            case nameof(SearchPage): MarcarNav("buscar"); break;
            case nameof(SettingsPage): MarcarNav("ajustes"); break;
        }
        AplicarModoReproductor(e.SourcePageType == typeof(PlayerPage));
    }

    private void MarcarNav(string seccion)
    {
        NavInicio.IsChecked = seccion == "inicio";
        NavHistorial.IsChecked = seccion == "historial";
        NavDescargas.IsChecked = seccion == "descargas";
        NavListas.IsChecked = seccion == "listas";
        NavPerfil.IsChecked = seccion == "perfil";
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
            ContenedorBusquedaSuperior.Visibility = Visibility.Collapsed;
            Grid.SetColumn(RootFrame, 0);
            Grid.SetColumnSpan(RootFrame, 2);
        }
        else
        {
            BarraLateral.Visibility = Visibility.Visible;
            ContenedorBusquedaSuperior.Visibility = Visibility.Visible;
            Grid.SetColumn(RootFrame, 1);
            Grid.SetColumnSpan(RootFrame, 1);
            AplicarEstadoLateral();
        }
    }

    // --- Pantalla completa del reproductor ---

    public void AlternarPantallaCompleta() => ModoPantallaCompleta(!_pantallaCompleta);

    public void ModoPantallaCompleta(bool activo)
    {
        if (_pantallaCompleta == activo) return;

        try
        {
            if (activo)
            {
                var pos = AppWindow.Position;
                var tam = AppWindow.Size;
                _rectPrevio = new RectInt32(pos.X, pos.Y, tam.Width, tam.Height);
                _maximizadaPrevia = (AppWindow.Presenter as OverlappedPresenter)?.State
                    == OverlappedPresenterState.Maximized;

                AppWindow.SetPresenter(AppWindowPresenterKind.FullScreen);
                BarraTitulo.Visibility = Visibility.Collapsed;
                _pantallaCompleta = true;
                Registro.Escribe("Pantalla completa: activada");
            }
            else
            {
                AppWindow.SetPresenter(OverlappedPresenter.Create());
                AppWindow.MoveAndResize(_rectPrevio);
                if (_maximizadaPrevia)
                    (AppWindow.Presenter as OverlappedPresenter)?.Maximize();
                BarraTitulo.Visibility = Visibility.Visible;
                _pantallaCompleta = false;
                Registro.Escribe("Pantalla completa: desactivada");
            }
        }
        catch (Exception ex)
        {
            Registro.Escribe("Pantalla completa EX " + ex.Message);
        }
    }
}

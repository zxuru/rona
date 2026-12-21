using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;
using RonaWin.Services;
using Windows.Storage.Streams;

namespace RonaWin.Views;

public sealed partial class HomePage : Page
{
    private CancellationTokenSource? _cts;
    private readonly SemaphoreSlim _limitePortadas = new(6);
    private int _seccionesFallidas;
    private int _versionCarga;
    private bool _abriendoContinuar;
    private readonly List<string> _erroresDescubrir = [];

    public HomePage()
    {
        InitializeComponent();
        NavigationCacheMode = NavigationCacheMode.Required;
    }

    protected override async void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        await CargarAsync();
    }

    protected override void OnNavigatedFrom(NavigationEventArgs e)
    {
        base.OnNavigatedFrom(e);
        _cts?.Cancel();
    }

    private async Task CargarAsync()
    {
        var api = App.Api;
        if (api is null) return;

        _cts?.Cancel();
        _cts?.Dispose();
        _cts = new CancellationTokenSource();
        var ct = _cts.Token;
        var version = ++_versionCarga;

        _seccionesFallidas = 0;
        _erroresDescubrir.Clear();
        Aviso.IsOpen = false;
        CargandoPanel.Visibility = Visibility.Visible;

        // Cada sección se pide y se pinta por su cuenta: si AniList o un proveedor
        // tardan o fallan, el resto de Inicio sigue apareciendo.
        await Task.WhenAll(
            CargarContinuarAsync(api, ct),
            CargarQuieroVerAsync(api, ct),
            CargarNovedadesAsync(api, ct),
            CargarListasAsync(api, ct),
            CargarTopAsync(api, ct),
            CargarPopularAsync(api, ct),
            CargarPeliculasAsync(api, ct));
        if (ct.IsCancellationRequested || version != _versionCarga) return;

        CargandoPanel.Visibility = Visibility.Collapsed;

        if (_erroresDescubrir.Count > 0)
        {
            Aviso.Title = "No pudimos cargar alguna lista de AniList";
            Aviso.Message = string.Join("  ·  ", _erroresDescubrir.Distinct().Take(2));
            Aviso.Severity = InfoBarSeverity.Warning;
            Aviso.IsOpen = true;
        }
        else if (_seccionesFallidas >= 7)
        {
            Aviso.Title = "No pudimos cargar tu inicio";
            Aviso.Message = "Revisa que el servidor siga funcionando.";
            Aviso.Severity = InfoBarSeverity.Error;
            Aviso.IsOpen = true;
        }
    }

    // --- Continuar viendo ---

    private async Task CargarContinuarAsync(RonaApi api, CancellationToken ct)
    {
        try
        {
            var continuar = await api.GetContinueAsync(ct);
            if (ct.IsCancellationRequested) return;

            // La misma obra puede estar en curso en dos proveedores; «Continuar
            // viendo» enseña una sola tarjeta por título (la más reciente primero).
            var items = (continuar ?? [])
                .GroupBy(item => Proveedores.ClaveTitulo(item.Title))
                .Select(grupo => grupo.First())
                .ToList();

            ContinuarGrid.ItemsSource = items;
            SeccionContinuar.Visibility = items.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            ContinuarCuenta.Text = items.Count > 0 ? $"{items.Count} en curso" : "";
        }
        catch (OperationCanceledException) { }
        catch { _seccionesFallidas++; }
    }

    // --- Quiero ver: siempre visible, con una pista si todavía está vacía ---

    private async Task CargarQuieroVerAsync(RonaApi api, CancellationToken ct)
    {
        try
        {
            var items = await api.GetPlanToWatchAsync(ct);
            if (ct.IsCancellationRequested) return;

            var hay = items.Count > 0;
            QuieroVerGrid.ItemsSource = items;
            QuieroVerGrid.Visibility = hay ? Visibility.Visible : Visibility.Collapsed;
            QuieroVerVacio.Visibility = hay ? Visibility.Collapsed : Visibility.Visible;
            QuieroVerCuenta.Text = items.Count switch { 0 => "", 1 => "1 título", _ => $"{items.Count} títulos" };
            QuieroVerVacioTitulo.Text = "Todavía no has guardado nada en Quiero ver";
            QuieroVerVacioTexto.Text = "Abre la ficha de cualquier anime y pulsa «Quiero ver»; lo tendrás a mano aquí y en tu perfil.";
            SeccionQuieroVer.Visibility = Visibility.Visible;
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            QuieroVerGrid.Visibility = Visibility.Collapsed;
            QuieroVerVacio.Visibility = Visibility.Visible;
            QuieroVerCuenta.Text = "";
            QuieroVerVacioTitulo.Text = "No pudimos cargar Quiero ver";
            QuieroVerVacioTexto.Text = ex.Message;
            SeccionQuieroVer.Visibility = Visibility.Visible;
            _seccionesFallidas++;
        }
    }

    // --- Novedades de los proveedores ---

    private async Task CargarNovedadesAsync(RonaApi api, CancellationToken ct)
    {
        try
        {
            var items = await api.GetFeedAsync(ct);
            if (ct.IsCancellationRequested) return;
            NovedadesGrid.ItemsSource = items;
            SeccionNovedades.Visibility = items.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        }
        catch (OperationCanceledException) { }
        catch { _seccionesFallidas++; }
    }

    // --- Mis listas personalizadas ---

    private async Task CargarListasAsync(RonaApi api, CancellationToken ct)
    {
        try
        {
            var listas = await api.GetListsAsync(ct);
            if (ct.IsCancellationRequested) return;

            // Las listas se enseñan como filas con sus primeros títulos. Si una
            // lista falla al leerse, se queda como fila vacía sin tumbar el resto.
            var detalles = await Task.WhenAll(listas.Take(8).Select(async lista =>
            {
                try
                {
                    var detalle = await api.GetListAsync(lista.Id, ct);
                    var items = detalle.Items ?? [];
                    return new ListaEnInicio
                    {
                        Id = lista.Id,
                        Nombre = string.IsNullOrWhiteSpace(detalle.Name) ? lista.Name : detalle.Name,
                        Items = items,
                        CuentaTexto = items.Count == 1 ? "1 título" : $"{items.Count} títulos",
                    };
                }
                catch (OperationCanceledException) { throw; }
                catch
                {
                    return new ListaEnInicio
                    {
                        Id = lista.Id,
                        Nombre = lista.Name,
                        Items = [],
                        CuentaTexto = lista.ItemCount == 1 ? "1 título" : $"{lista.ItemCount} títulos",
                    };
                }
            }));
            if (ct.IsCancellationRequested) return;

            ListasControl.ItemsSource = detalles;
            var hay = detalles.Length > 0;
            ListasControl.Visibility = hay ? Visibility.Visible : Visibility.Collapsed;
            ListasVacio.Visibility = hay ? Visibility.Collapsed : Visibility.Visible;
            ListasCuenta.Text = listas.Count switch { 0 => "", 1 => "1 lista", _ => $"{listas.Count} listas" };
            SeccionMisListas.Visibility = Visibility.Visible;
        }
        catch (OperationCanceledException) { }
        catch
        {
            if (ct.IsCancellationRequested) return;
            ListasControl.Visibility = Visibility.Collapsed;
            ListasVacio.Visibility = Visibility.Collapsed;
            SeccionMisListas.Visibility = Visibility.Collapsed;
            _seccionesFallidas++;
        }
    }

    // --- Filas de AniList ---

    private Task CargarTopAsync(RonaApi api, CancellationToken ct) => CargarDescubrirAsync(
        ct,
        () => api.GetDiscoverTop100Async(ct),
        conRango: true,
        (vistas, lista) =>
        {
            TopGrid.ItemsSource = lista;
            TopCuenta.Text = vistas == 1 ? "1 título" : $"{vistas} títulos";
            SeccionTop.Visibility = vistas > 0 ? Visibility.Visible : Visibility.Collapsed;
        },
        () => SeccionTop.Visibility = Visibility.Collapsed,
        api);

    private Task CargarPopularAsync(RonaApi api, CancellationToken ct) => CargarDescubrirAsync(
        ct,
        () => api.GetDiscoverTrendingAsync(ct),
        conRango: false,
        (vistas, lista) =>
        {
            PopularGrid.ItemsSource = lista;
            PopularCuenta.Text = vistas == 1 ? "1 título" : $"{vistas} títulos";
            SeccionPopular.Visibility = vistas > 0 ? Visibility.Visible : Visibility.Collapsed;
        },
        () => SeccionPopular.Visibility = Visibility.Collapsed,
        api);

    private Task CargarPeliculasAsync(RonaApi api, CancellationToken ct) => CargarDescubrirAsync(
        ct,
        () => api.GetDiscoverMoviesAsync(30, ct),
        conRango: false,
        (vistas, lista) =>
        {
            PeliculasGrid.ItemsSource = lista;
            PeliculasCuenta.Text = vistas == 1 ? "1 película" : $"{vistas} películas";
            SeccionPeliculas.Visibility = vistas > 0 ? Visibility.Visible : Visibility.Collapsed;
        },
        () => SeccionPeliculas.Visibility = Visibility.Collapsed,
        api);

    private async Task CargarDescubrirAsync(
        CancellationToken ct,
        Func<Task<List<DiscoverItem>>> pedir,
        bool conRango,
        Action<int, List<DiscoverVista>> aplicar,
        Action ocultar,
        RonaApi api)
    {
        try
        {
            var items = await pedir();
            if (ct.IsCancellationRequested) return;
            var vistas = items.Select((item, i) => new DiscoverVista(item, conRango ? i + 1 : 0)).ToList();
            aplicar(vistas.Count, vistas);
            // Las portadas se descargan aparte, con tope de descargas a la vez.
            _ = CargarPortadasAsync(api, vistas, ct);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            ocultar();
            _erroresDescubrir.Add(ex.Message);
            _seccionesFallidas++;
        }
    }

    private async Task CargarPortadasAsync(RonaApi api, IReadOnlyList<DiscoverVista> vistas, CancellationToken ct)
    {
        var tareas = new List<Task>(vistas.Count);
        foreach (var vista in vistas)
        {
            if (vista.Portada is not null || string.IsNullOrWhiteSpace(vista.RutaPortada)) continue;
            tareas.Add(CargarUnaPortadaAsync(api, vista, ct));
        }
        await Task.WhenAll(tareas);
    }

    private async Task CargarUnaPortadaAsync(RonaApi api, DiscoverVista vista, CancellationToken ct)
    {
        try
        {
            await _limitePortadas.WaitAsync(ct);
            try
            {
                var bytes = await api.GetAnilistImageAsync(vista.RutaPortada, ct);
                if (bytes is null || bytes.Length == 0 || ct.IsCancellationRequested) return;

                using var stream = new InMemoryRandomAccessStream();
                using (var writer = new DataWriter(stream.GetOutputStreamAt(0)))
                {
                    writer.WriteBytes(bytes);
                    await writer.StoreAsync();
                    writer.DetachStream();
                }
                stream.Seek(0);
                var bitmap = new BitmapImage();
                await bitmap.SetSourceAsync(stream);
                if (ct.IsCancellationRequested) return;
                vista.Portada = bitmap;
            }
            finally
            {
                _limitePortadas.Release();
            }
        }
        catch
        {
            // Sin portada quedan las iniciales sobre el fondo del tema.
        }
    }

    // --- Clics ---

    private void IrBuscar_Click(object sender, RoutedEventArgs e) => App.Shell?.IrBuscar();

    private void IrAjustes_Click(object sender, RoutedEventArgs e) => App.Shell?.IrAjustes();

    private void IrListas_Click(object sender, RoutedEventArgs e) => App.Shell?.IrListas();

    private void AbrirLista_Click(object sender, RoutedEventArgs e)
    {
        if (sender is FrameworkElement { DataContext: ListaEnInicio lista })
            App.Shell?.IrLista(lista.Id, lista.Nombre);
    }

    private async void Continuar_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not ContinueItem item || _abriendoContinuar) return;
        _abriendoContinuar = true;
        try
        {
            // Si el episodio está descargado en el equipo, se abre el archivo
            // guardado; solo se pregunta al proveedor cuando no hay copia local.
            long descargaId = 0;
            string? descargaKind = null;
            string? etiqueta = null;
            if (App.Api is { } api && await DescargasLocales.BuscarCompletaAsync(api, item.EpisodeRef, item.Mode) is { } descarga)
            {
                descargaId = descarga.Id;
                descargaKind = descarga.Kind;
                etiqueta = descarga.EpisodeLabel;
            }
            App.Shell?.IrReproductor(new PlayerArgs(
                item.AnimeRef,
                item.EpisodeRef,
                item.Mode,
                item.Title,
                item.EpisodeNumber,
                item.PositionS,
                item.Season,
                descargaId,
                descargaKind,
                etiqueta));
        }
        catch
        {
            // Ningún fallo al abrir la tarjeta debe tumbar Inicio.
        }
        finally
        {
            _abriendoContinuar = false;
        }
    }

    private void Anime_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not AnimeSummary item) return;
        if (string.IsNullOrWhiteSpace(item.Ref.ProviderId) || string.IsNullOrWhiteSpace(item.Ref.Value)) return;
        App.Shell?.IrDetalle(item.Ref.ProviderId, item.Ref.Value);
    }

    /// <summary>
    /// Una obra de AniList: si ya tiene ficha en un proveedor local se abre; si no,
    /// se busca por su título para que el usuario elija entre sus proveedores.
    /// </summary>
    private void Descubrir_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not DiscoverVista vista) return;
        var r = vista.Item.Ref;
        if (r is not null && !string.IsNullOrWhiteSpace(r.ProviderId) && !string.IsNullOrWhiteSpace(r.Value))
            App.Shell?.IrDetalle(r.ProviderId, r.Value);
        else
            App.Shell?.BuscarDesdeSuperior(vista.Titulo);
    }
}

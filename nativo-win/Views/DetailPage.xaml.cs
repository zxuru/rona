using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;
using Windows.Storage.Streams;

namespace RonaWin.Views;

public sealed partial class DetailPage : Page
{
    private AnimeDetail? _detalle;
    private List<Episode> _episodios = [];
    private List<EpisodeVista> _episodiosVista = [];
    private readonly Dictionary<int, ImageSource> _miniaturasPorNumero = [];
    private readonly List<ImageSource> _miniaturasEnOrden = [];
    private int _versionMiniaturas;
    private List<AnimeSummary> _variantes = [];
    private string _proveedor = "";
    private string _referencia = "";
    private CancellationTokenSource? _cts;
    private bool _suprimiendoFuente;
    private bool _suprimiendoMarcas;
    private bool _sinopsisExpandida;
    private int _versionFondo;
    /// <summary>Episodios ya descargados («completa») o en cola/bajando («activa»), por proveedor+ref.</summary>
    private readonly Dictionary<string, string> _estadoDescargas = [];
    private bool _descargandoSerie;

    public DetailPage()
    {
        InitializeComponent();
    }

    protected override void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        if (e.Parameter is not DetailArgs args) return;
        _proveedor = args.ProviderId;
        _referencia = args.Referencia;
        _variantes = args.Variantes?.ToList() ?? [];
        ConfigurarFuentes();
        _ = CargarAsync();
    }

    protected override void OnNavigatedFrom(NavigationEventArgs e)
    {
        base.OnNavigatedFrom(e);
        _cts?.Cancel();
    }

    private void ConfigurarFuentes()
    {
        _suprimiendoFuente = true;
        if (_variantes.Count > 1)
        {
            FuentesCombo.ItemsSource = _variantes.Select(v => Proveedores.Nombre(v.Ref.ProviderId)).ToList();
            var actual = _variantes.FindIndex(v => v.Ref.ProviderId == _proveedor && v.Ref.Value == _referencia);
            FuentesCombo.SelectedIndex = actual >= 0 ? actual : 0;
            FuentesPanel.Visibility = Visibility.Visible;
        }
        else
        {
            FuentesPanel.Visibility = Visibility.Collapsed;
        }
        _suprimiendoFuente = false;
    }

    private async void FuentesCombo_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_suprimiendoFuente) return;
        var indice = FuentesCombo.SelectedIndex;
        if (indice < 0 || indice >= _variantes.Count) return;
        var elegida = _variantes[indice];
        if (elegida.Ref.ProviderId == _proveedor && elegida.Ref.Value == _referencia) return;
        _proveedor = elegida.Ref.ProviderId;
        _referencia = elegida.Ref.Value;
        await CargarAsync();
    }

    // --- Carga ---

    private async Task CargarAsync()
    {
        var api = App.Api;
        if (api is null) return;

        _cts?.Cancel();
        _cts?.Dispose();
        var cts = new CancellationTokenSource();
        _cts = cts;
        var ct = cts.Token;

        _detalle = null;
        _episodios = [];
        _estadoDescargas.Clear();
        Aviso.IsOpen = false;
        AvisoEpisodios.IsOpen = false;
        AvisoDescargas.IsOpen = false;
        BotonDescargarSerie.IsEnabled = false;
        ErrorPanel.Visibility = Visibility.Collapsed;
        EpisodiosVacio.Visibility = Visibility.Collapsed;
        EpisodiosGrid.ItemsSource = null;
        EpisodiosCuenta.Text = "";
        ContenidoPanel.Visibility = Visibility.Collapsed;
        CargandoPanel.Visibility = Visibility.Visible;
        EpisodiosCargando.Visibility = Visibility.Visible;
        BannerAnilist.Source = null;
        BannerAnilist.Opacity = 0;
        BannerAnilist.Visibility = Visibility.Collapsed;
        BannerPortada.Opacity = 0.16;
        _miniaturasPorNumero.Clear();
        _miniaturasEnOrden.Clear();
        _versionMiniaturas++;
        _versionFondo++;
        BotonVerPrimero.IsEnabled = false;
        BotonVerTexto.Text = "Cargando episodios…";

        // Se lanzan las dos a la vez: la ficha se pinta en cuanto llega, sin
        // esperar a que terminen de llegar todas las páginas de episodios.
        var tareaEpisodios = api.GetEpisodesAsync(_proveedor, _referencia, ct);

        try
        {
            var detalle = await api.GetAnimeAsync(_proveedor, _referencia, ct);
            if (ct.IsCancellationRequested) return;
            _detalle = detalle;
            PintarDetalle(detalle);
            ContenidoPanel.Visibility = Visibility.Visible;
            // El servidor sólo puede resolver las miniaturas cuando la ficha ya está
            // guardada; por eso esta carga arranca después de leer el detalle.
            _ = CargarFondoAnilistAsync(_proveedor, _referencia, ct);
            _ = CargarMiniaturasEpisodiosAsync(_proveedor, _referencia, ct);
            _ = CargarMarcasAsync(_proveedor, _referencia, ct);
            _ = CargarEstadoDescargasAsync(ct);
        }
        catch (OperationCanceledException)
        {
            return;
        }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            ErrorTexto.Text = ex.Message;
            ErrorPanel.Visibility = Visibility.Visible;
        }
        finally
        {
            if (!ct.IsCancellationRequested) CargandoPanel.Visibility = Visibility.Collapsed;
        }

        await AplicarEpisodiosAsync(tareaEpisodios, ct);
    }

    private async Task CargarEpisodiosAsync()
    {
        var api = App.Api;
        var ct = _cts?.Token ?? CancellationToken.None;
        if (api is null) return;
        AvisoEpisodios.IsOpen = false;
        EpisodiosVacio.Visibility = Visibility.Collapsed;
        EpisodiosCargando.Visibility = Visibility.Visible;
        BotonVerPrimero.IsEnabled = false;
        BotonVerTexto.Text = "Cargando episodios…";
        await AplicarEpisodiosAsync(api.GetEpisodesAsync(_proveedor, _referencia, ct), ct);
    }

    private async Task AplicarEpisodiosAsync(Task<List<Episode>> tarea, CancellationToken ct)
    {
        try
        {
            var episodios = await tarea;
            if (ct.IsCancellationRequested) return;
            _episodios = episodios;
            _episodiosVista = episodios.Select(e => new EpisodeVista(e)).ToList();
            AplicarEstadoDescargasVista();
            AplicarMiniaturasEpisodios();
            PintarEpisodios();
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            _episodios = [];
            _episodiosVista = [];
            EpisodiosCuenta.Text = "";
            AvisoEpisodios.Title = "No se pudieron cargar los episodios";
            AvisoEpisodios.Message = ex.Message;
            AvisoEpisodios.IsOpen = true;
            EpisodiosVacioTexto.Text = "No pudimos leer la lista de episodios de este proveedor.";
            EpisodiosVacio.Visibility = Visibility.Visible;
            BotonVerTexto.Text = "Sin episodios por ahora";
            BotonDescargarSerie.IsEnabled = false;
        }
        finally
        {
            if (!ct.IsCancellationRequested) EpisodiosCargando.Visibility = Visibility.Collapsed;
        }
    }

    private void PintarDetalle(AnimeDetail detalle)
    {
        ProveedorTexto.Text = Proveedores.Nombre(detalle.Ref.ProviderId).ToUpperInvariant();
        TituloTexto.Text = detalle.Title;
        TituloAltTexto.Text = detalle.TitleAlt ?? "";
        TituloAltTexto.Visibility = string.IsNullOrWhiteSpace(detalle.TitleAlt) ? Visibility.Collapsed : Visibility.Visible;

        MetaTexto.Text = detalle.MetaTexto;
        MetaChip.Visibility = string.IsNullOrWhiteSpace(detalle.MetaTexto) ? Visibility.Collapsed : Visibility.Visible;

        var sinopsis = string.IsNullOrWhiteSpace(detalle.Synopsis) ? "Todavía no hay sinopsis para este título." : detalle.Synopsis!;
        SinopsisTexto.Text = sinopsis;
        _sinopsisExpandida = false;
        BotonSinopsis.Visibility = sinopsis.Length > 260 ? Visibility.Visible : Visibility.Collapsed;
        AplicarSinopsis();

        GenerosTexto.Text = detalle.GenerosTexto;
        GenerosChip.Visibility = string.IsNullOrWhiteSpace(detalle.GenerosTexto) ? Visibility.Collapsed : Visibility.Visible;
        EstudiosTexto.Text = detalle.EstudiosTexto;
        EstudiosChip.Visibility = string.IsNullOrWhiteSpace(detalle.EstudiosTexto) ? Visibility.Collapsed : Visibility.Visible;

        Portada.ProviderId = detalle.Ref.ProviderId;
        Portada.Referencia = detalle.Ref.Value;
        Portada.Titulo = detalle.Title;
        BannerPortada.ProviderId = detalle.Ref.ProviderId;
        BannerPortada.Referencia = detalle.Ref.Value;
        BannerPortada.Titulo = detalle.Title;
    }

    /// <summary>
    /// Fondo del header de la ficha con el banner apaisado de AniList, centrado.
    /// Si la obra no tiene banner, AniList no responde o la descarga falla, se queda
    /// la portada como fondo (BannerPortada), que ya pinta su propio control.
    /// </summary>
    private async Task CargarFondoAnilistAsync(string proveedor, string referencia, CancellationToken ct)
    {
        var api = App.Api;
        if (api is null) return;
        var version = ++_versionFondo;
        try
        {
            var enriquecimiento = await api.GetEnrichmentAsync(proveedor, referencia, ct);
            var ruta = enriquecimiento?.Banner;
            if (string.IsNullOrWhiteSpace(ruta) || ct.IsCancellationRequested || version != _versionFondo) return;

            var bytes = await api.GetAnilistImageAsync(ruta!, ct);
            if (bytes is null || bytes.Length == 0 || ct.IsCancellationRequested || version != _versionFondo) return;

            var bitmap = await CrearBitmapAsync(bytes);
            if (bitmap is null || ct.IsCancellationRequested || version != _versionFondo) return;

            BannerAnilist.Source = bitmap;
            BannerAnilist.Opacity = 0.45;
            BannerAnilist.Visibility = Visibility.Visible;
            // El banner apaisado sustituye a la portada como fondo; la portada sigue en su tarjeta.
            BannerPortada.Opacity = 0;
        }
        catch (OperationCanceledException) { }
        catch
        {
            // Sin banner de AniList se queda la portada de fondo.
        }
    }

    private static async Task<BitmapImage?> CrearBitmapAsync(byte[] bytes)
    {
        try
        {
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
            return bitmap;
        }
        catch
        {
            return null;
        }
    }

    /// <summary>
    /// Miniaturas reales de los episodios: AniList publica una por capítulo en
    /// `streamingEpisodes` (los que alguna plataforma legal tiene en catálogo).
    /// Se piden al servidor por número de episodio y se descargan de su ruta
    /// local, con un tope de descargas a la vez. Si la obra no tiene miniaturas,
    /// la tarjeta se queda con su número y nunca repite el arte de la serie.
    /// </summary>
    private async Task CargarMiniaturasEpisodiosAsync(string proveedor, string referencia, CancellationToken ct)
    {
        var api = App.Api;
        if (api is null) return;
        var version = ++_versionMiniaturas;
        try
        {
            var items = await api.GetEpisodeImagesAsync(proveedor, referencia, ct);
            var rutas = items
                .Where(i => i.Number > 0 && !string.IsNullOrWhiteSpace(i.Image))
                .GroupBy(i => i.Number)
                .Select(g => g.First())
                .OrderBy(i => i.Number)
                .ToList();
            if (rutas.Count == 0 || ct.IsCancellationRequested || version != _versionMiniaturas) return;

            using var tope = new SemaphoreSlim(4);
            var descargas = rutas.Select(async item =>
            {
                await tope.WaitAsync(ct);
                try
                {
                    if (ct.IsCancellationRequested || version != _versionMiniaturas) return;
                    var bytes = await api.GetAnilistImageAsync(item.Image, ct);
                    if (bytes is null || bytes.Length == 0) return;
                    var bitmap = await CrearBitmapAsync(bytes);
                    if (bitmap is null || ct.IsCancellationRequested || version != _versionMiniaturas) return;

                    // Se pinta en el hilo de interfaz, venga de donde venga la descarga.
                    if (DispatcherQueue.HasThreadAccess) RegistrarMiniatura(item.Number, bitmap, version);
                    else DispatcherQueue.TryEnqueue(() => RegistrarMiniatura(item.Number, bitmap, version));
                }
                finally
                {
                    tope.Release();
                }
            }).ToList();
            await Task.WhenAll(descargas);
        }
        catch (OperationCanceledException) { }
        catch
        {
            // Sin miniaturas la tarjeta se queda con su número.
        }
    }

    private void RegistrarMiniatura(int numero, ImageSource imagen, int version)
    {
        if (version != _versionMiniaturas) return;
        _miniaturasPorNumero[numero] = imagen;
        _miniaturasEnOrden.Clear();
        foreach (var par in _miniaturasPorNumero.OrderBy(p => p.Key)) _miniaturasEnOrden.Add(par.Value);
        AplicarMiniaturasEpisodios();
    }

    /// <summary>
    /// Reparte las miniaturas descargadas entre las tarjetas de episodio.
    /// Primero por número, que es el caso normal (Frieren 1..28 en AniList y en el
    /// proveedor). Si ningún número coincide —el proveedor numera la temporada
    /// desde 1 y AniList desde el capítulo absoluto— se emparejan en orden: las
    /// miniaturas ordenadas por número con los episodios ordenados por temporada y
    /// número. Sólo se hace ese emparejamiento cuando no hubo ninguna coincidencia.
    /// </summary>
    private void AplicarMiniaturasEpisodios()
    {
        if (_episodiosVista.Count == 0 || _miniaturasEnOrden.Count == 0) return;

        var porNumero = 0;
        foreach (var vista in _episodiosVista)
        {
            var numero = (int)Math.Round(vista.Episodio.Number);
            if (Math.Abs(vista.Episodio.Number - numero) > 0.001) continue;
            if (_miniaturasPorNumero.TryGetValue(numero, out var imagen))
            {
                vista.Miniatura = imagen;
                porNumero++;
            }
        }
        if (porNumero > 0) return;

        var ordenados = _episodiosVista
            .OrderBy(v => v.Episodio.Season ?? 1)
            .ThenBy(v => v.Episodio.Number)
            .ToList();
        for (var i = 0; i < ordenados.Count && i < _miniaturasEnOrden.Count; i++)
            ordenados[i].Miniatura = _miniaturasEnOrden[i];
    }

    private void AplicarSinopsis()
    {
        SinopsisTexto.MaxLines = _sinopsisExpandida ? 0 : 4;
        SinopsisTexto.TextTrimming = _sinopsisExpandida ? TextTrimming.None : TextTrimming.CharacterEllipsis;
        BotonSinopsis.Content = _sinopsisExpandida ? "Leer menos" : "Leer más";
    }

    private void BotonSinopsis_Click(object sender, RoutedEventArgs e)
    {
        _sinopsisExpandida = !_sinopsisExpandida;
        AplicarSinopsis();
    }

    private void PintarEpisodios()
    {
        EpisodiosGrid.ItemsSource = _episodiosVista;
        EpisodiosCuenta.Text = _episodios.Count switch
        {
            0 => "Sin episodios",
            1 => "1 disponible",
            _ => $"{_episodios.Count} disponibles",
        };

        if (_episodios.Count == 0)
        {
            EpisodiosVacioTexto.Text = "Este título todavía no tiene episodios disponibles.";
            EpisodiosVacio.Visibility = Visibility.Visible;
            BotonVerPrimero.IsEnabled = false;
            BotonVerTexto.Text = "Sin episodios";
            BotonDescargarSerie.IsEnabled = false;
            return;
        }

        EpisodiosVacio.Visibility = Visibility.Collapsed;
        BotonVerPrimero.IsEnabled = true;
        BotonVerTexto.Text = $"Ver {_episodios[0].NumeroTexto.ToLowerInvariant()}";
        BotonDescargarSerie.IsEnabled = true;
    }

    // --- Descargas ---

    private static string ClaveDescarga(string proveedor, string valor) => proveedor + "\u001f" + valor;

    /// <summary>Mira qué episodios de esta ficha ya están descargados o en la cola.</summary>
    private async Task CargarEstadoDescargasAsync(CancellationToken ct)
    {
        var api = App.Api;
        if (api is null) return;
        try
        {
            var descargas = await api.GetDownloadsAsync(ct);
            if (ct.IsCancellationRequested) return;
            _estadoDescargas.Clear();
            foreach (var d in descargas)
            {
                if (d.Status == "complete") _estadoDescargas[ClaveDescarga(d.EpisodeRef.ProviderId, d.EpisodeRef.Value)] = "completa";
                else if (d.EsActiva) _estadoDescargas[ClaveDescarga(d.EpisodeRef.ProviderId, d.EpisodeRef.Value)] = "activa";
            }
            AplicarEstadoDescargasVista();
        }
        catch (OperationCanceledException) { }
        catch
        {
            // Sin el estado de descargas la ficha funciona igual: el botón de descargar sigue ahí.
        }
    }

    private void AplicarEstadoDescargasVista()
    {
        foreach (var vista in _episodiosVista)
        {
            var clave = ClaveDescarga(vista.Episodio.Ref.ProviderId, vista.Episodio.Ref.Value);
            var conocida = _estadoDescargas.TryGetValue(clave, out var estado);
            vista.Descargada = conocida && estado == "completa";
            vista.Descargando = conocida && estado == "activa";
        }
    }

    private void AvisarDescarga(string titulo, string mensaje, InfoBarSeverity severidad)
    {
        AvisoDescargas.Title = titulo;
        AvisoDescargas.Message = mensaje;
        AvisoDescargas.Severity = severidad;
        AvisoDescargas.IsOpen = true;
    }

    private void VerDescargas_Click(object sender, RoutedEventArgs e) => App.Shell?.IrDescargas();

    private async void DescargarEpisodio_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not FrameworkElement { DataContext: EpisodeVista vista }) return;
        var api = App.Api;
        if (api is null || vista.Descargando || vista.Descargada) return;

        var episodio = vista.Episodio;
        vista.Descargando = true;
        AvisoDescargas.IsOpen = false;
        try
        {
            await api.CrearDescargaAsync(episodio.Ref.ProviderId, RefActual(), episodio.Ref, episodio.Mode);
            _estadoDescargas[ClaveDescarga(episodio.Ref.ProviderId, episodio.Ref.Value)] = "activa";
            AvisarDescarga(
                "Descarga añadida a la cola",
                $"{_detalle?.Title ?? "Episodio"} · {episodio.NumeroTexto} se descarga en segundo plano. Puedes seguir viendo lo que quieras.",
                InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            vista.Descargando = false;
            AvisarDescarga("No se pudo añadir la descarga", ex.Message, InfoBarSeverity.Error);
        }
    }

    private async void BotonDescargarSerie_Click(object sender, RoutedEventArgs e)
    {
        if (_detalle is null || _descargandoSerie) return;
        var api = App.Api;
        if (api is null) return;

        _descargandoSerie = true;
        BotonDescargarSerie.IsEnabled = false;
        AvisoDescargas.IsOpen = false;
        try
        {
            var r = await api.CrearDescargaSerieAsync(_detalle.Ref.ProviderId, _detalle.Ref, "sub");
            var partes = new List<string>(2);
            if (r.Pending > 0) partes.Add($"{r.Pending} en cola");
            if (r.Complete > 0) partes.Add($"{r.Complete} ya {(r.Complete == 1 ? "estaba" : "estaban")} completos");
            var resumen = partes.Count > 0 ? string.Join("  ·  ", partes) : "No había episodios nuevos que añadir";
            AvisarDescarga(
                "Serie añadida a descargas",
                $"{r.Episodes} {(r.Episodes == 1 ? "episodio" : "episodios")}: {resumen}.",
                InfoBarSeverity.Success);
            _ = CargarEstadoDescargasAsync(_cts?.Token ?? CancellationToken.None);
        }
        catch (Exception ex)
        {
            AvisarDescarga("No se pudo descargar la serie", ex.Message, InfoBarSeverity.Error);
        }
        finally
        {
            _descargandoSerie = false;
            BotonDescargarSerie.IsEnabled = _episodios.Count > 0;
        }
    }

    // --- Marcas de biblioteca ---

    private async Task CargarMarcasAsync(string proveedor, string referencia, CancellationToken ct)
    {
        var api = App.Api;
        if (api is null) return;
        try
        {
            var favoritosTask = api.GetFavoritesAsync(ct);
            var quieroTask = api.GetPlanToWatchAsync(ct);
            var vistosTask = api.GetWatchedTitlesAsync(ct);
            await Task.WhenAll(favoritosTask, quieroTask, vistosTask);
            if (ct.IsCancellationRequested) return;

            _suprimiendoMarcas = true;
            BotonFavorito.IsChecked = Contiene(favoritosTask.Result, proveedor, referencia);
            BotonQuieroVer.IsChecked = Contiene(quieroTask.Result, proveedor, referencia);
            BotonVisto.IsChecked = Contiene(vistosTask.Result, proveedor, referencia);
            _suprimiendoMarcas = false;
        }
        catch
        {
            _suprimiendoMarcas = false;
        }
    }

    private static bool Contiene(List<AnimeSummary> lista, string proveedor, string referencia) =>
        lista.Any(x => x.Ref.ProviderId == proveedor && x.Ref.Value == referencia);

    private ProviderRef RefActual() => new() { ProviderId = _proveedor, Value = _referencia };

    private async void BotonFavorito_Click(object sender, RoutedEventArgs e) =>
        await AplicarMarcaAsync(BotonFavorito, valor => App.Api!.MarcarFavoritoAsync(RefActual(), valor));

    private async void BotonQuieroVer_Click(object sender, RoutedEventArgs e) =>
        await AplicarMarcaAsync(BotonQuieroVer, valor => App.Api!.MarcarQuieroVerAsync(RefActual(), valor));

    private async void BotonVisto_Click(object sender, RoutedEventArgs e) =>
        await AplicarMarcaAsync(BotonVisto, valor => App.Api!.MarcarVistoAsync(RefActual(), valor));

    // --- Listas personalizadas ---

    /// <summary>
    /// «Añadir a lista»: marca o desmarca este título en cualquiera de las listas
    /// del usuario y permite crear una lista nueva con su nombre en el momento.
    /// </summary>
    private async void BotonListas_Click(object sender, RoutedEventArgs e)
    {
        var api = App.Api;
        if (api is null || XamlRoot is null) return;
        Aviso.IsOpen = false;

        List<AnimeListSummary> listas;
        try
        {
            listas = await api.GetListsConPertenenciaAsync(_proveedor, _referencia);
        }
        catch (Exception ex)
        {
            Aviso.Title = "No se pudieron cargar tus listas";
            Aviso.Message = ex.Message;
            Aviso.Severity = InfoBarSeverity.Warning;
            Aviso.IsOpen = true;
            return;
        }

        var tenue = (Brush)Application.Current.Resources["RonaTextoDimBrush"];
        var errorBrush = (Brush)Application.Current.Resources["RonaErrorBrush"];
        var bordeBrush = (Brush)Application.Current.Resources["RonaBordeBrush"];

        var panel = new StackPanel { Spacing = 8, MinWidth = 360 };
        panel.Children.Add(new TextBlock
        {
            Text = "Marca las listas donde quieras guardar este título. Se guarda al momento.",
            FontSize = 13,
            Foreground = tenue,
            TextWrapping = TextWrapping.Wrap,
        });

        var cheques = new StackPanel { Spacing = 2 };
        panel.Children.Add(cheques);

        var vacio = new TextBlock
        {
            Text = "Todavía no tienes listas. Escribe un nombre abajo y crea la primera.",
            FontSize = 12,
            Foreground = tenue,
            TextWrapping = TextWrapping.Wrap,
            Visibility = listas.Count == 0 ? Visibility.Visible : Visibility.Collapsed,
        };
        panel.Children.Add(vacio);

        var error = new TextBlock
        {
            Text = "",
            FontSize = 12,
            Foreground = errorBrush,
            TextWrapping = TextWrapping.Wrap,
            Visibility = Visibility.Collapsed,
        };
        panel.Children.Add(error);

        void MostrarError(string mensaje)
        {
            error.Text = mensaje;
            error.Visibility = Visibility.Visible;
        }

        void LimpiarError() => error.Visibility = Visibility.Collapsed;

        CheckBox CrearCheque(AnimeListSummary lista)
        {
            var cheque = new CheckBox
            {
                Content = lista.Name,
                IsChecked = lista.Contains == true,
                FontSize = 14,
                MinHeight = 34,
            };
            cheque.Click += async (_, _) =>
            {
                var marcar = cheque.IsChecked == true;
                LimpiarError();
                cheque.IsEnabled = false;
                try
                {
                    if (marcar) await api.AgregarAListaAsync(lista.Id, RefActual());
                    else await api.QuitarDeListaAsync(lista.Id, _proveedor, _referencia);
                }
                catch (Exception ex)
                {
                    // Si el servidor no lo guardó, la casilla vuelve a como estaba.
                    cheque.IsChecked = !marcar;
                    MostrarError(ex.Message);
                }
                finally
                {
                    cheque.IsEnabled = true;
                }
            };
            return cheque;
        }

        foreach (var lista in listas) cheques.Children.Add(CrearCheque(lista));

        panel.Children.Add(new Border { Height = 1, Background = bordeBrush, Margin = new Thickness(0, 4, 0, 4) });
        panel.Children.Add(new TextBlock { Text = "¿No está en ninguna? Crea una lista nueva:", FontSize = 12, Foreground = tenue });

        var fila = new Grid { ColumnSpacing = 8 };
        fila.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        fila.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var nuevaCaja = new TextBox { PlaceholderText = "Nombre de la nueva lista", MaxLength = 60 };
        var botonCrear = new Button
        {
            Content = "Crear y añadir",
            Style = (Style)Application.Current.Resources["RonaBotonSecundario"],
            Padding = new Thickness(11, 7, 11, 7),
            FontSize = 12,
        };
        Grid.SetColumn(botonCrear, 1);
        fila.Children.Add(nuevaCaja);
        fila.Children.Add(botonCrear);
        panel.Children.Add(fila);

        botonCrear.Click += async (_, _) =>
        {
            var nombre = (nuevaCaja.Text ?? "").Trim();
            if (nombre.Length == 0)
            {
                MostrarError("Escribe un nombre para la lista.");
                return;
            }
            LimpiarError();
            botonCrear.IsEnabled = false;
            try
            {
                var creada = await api.CrearListaAsync(nombre);
                await api.AgregarAListaAsync(creada.Id, RefActual());
                creada.Contains = true;
                cheques.Children.Add(CrearCheque(creada));
                vacio.Visibility = Visibility.Collapsed;
                nuevaCaja.Text = "";
            }
            catch (Exception ex)
            {
                MostrarError(ex.Message);
            }
            finally
            {
                botonCrear.IsEnabled = true;
            }
        };

        var dialogo = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = "Añadir a lista",
            Content = new ScrollViewer
            {
                Content = panel,
                MaxHeight = 420,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
            },
            CloseButtonText = "Listo",
            DefaultButton = ContentDialogButton.Close,
        };
        await dialogo.ShowAsync();
    }

    private async Task AplicarMarcaAsync(ToggleButton boton, Func<bool, Task> accion)
    {
        if (_suprimiendoMarcas) return;
        var deseado = boton.IsChecked == true;
        try
        {
            await accion(deseado);
        }
        catch (Exception ex)
        {
            boton.IsChecked = !deseado;
            Aviso.Title = "No se pudo guardar la marca";
            Aviso.Message = ex.Message;
            Aviso.Severity = InfoBarSeverity.Error;
            Aviso.IsOpen = true;
        }
    }

    // --- Acciones ---

    private void BotonAtras_Click(object sender, RoutedEventArgs e) => App.Shell?.Volver();

    private void BotonReintentarFicha_Click(object sender, RoutedEventArgs e) => _ = CargarAsync();

    private void BotonReintentarEpisodios_Click(object sender, RoutedEventArgs e) => _ = CargarEpisodiosAsync();

    private void BotonVerPrimero_Click(object sender, RoutedEventArgs e)
    {
        if (_episodios.Count > 0) AbrirEpisodio(_episodios[0]);
    }

    private void Episodios_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is EpisodeVista vista) AbrirEpisodio(vista.Episodio);
    }

    private void AbrirEpisodio(Episode episodio)
    {
        if (_detalle is null) return;
        App.Shell?.IrReproductor(new PlayerArgs(
            _detalle.Ref,
            episodio.Ref,
            episodio.Mode,
            _detalle.Title,
            episodio.Number,
            0,
            episodio.Season));
    }
}

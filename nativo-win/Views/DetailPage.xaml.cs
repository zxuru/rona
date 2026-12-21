using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;

namespace RonaWin.Views;

public sealed partial class DetailPage : Page
{
    private AnimeDetail? _detalle;
    private List<Episode> _episodios = [];
    private List<AnimeSummary> _variantes = [];
    private string _proveedor = "";
    private string _referencia = "";
    private CancellationTokenSource? _cts;
    private bool _suprimiendoFuente;
    private bool _suprimiendoMarcas;
    private bool _sinopsisExpandida;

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
        Aviso.IsOpen = false;
        AvisoEpisodios.IsOpen = false;
        ErrorPanel.Visibility = Visibility.Collapsed;
        EpisodiosVacio.Visibility = Visibility.Collapsed;
        EpisodiosGrid.ItemsSource = null;
        EpisodiosCuenta.Text = "";
        ContenidoPanel.Visibility = Visibility.Collapsed;
        CargandoPanel.Visibility = Visibility.Visible;
        EpisodiosCargando.Visibility = Visibility.Visible;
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
            _ = CargarMarcasAsync(_proveedor, _referencia, ct);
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
            PintarEpisodios();
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            _episodios = [];
            EpisodiosCuenta.Text = "";
            AvisoEpisodios.Title = "No se pudieron cargar los episodios";
            AvisoEpisodios.Message = ex.Message;
            AvisoEpisodios.IsOpen = true;
            EpisodiosVacioTexto.Text = "No pudimos leer la lista de episodios de este proveedor.";
            EpisodiosVacio.Visibility = Visibility.Visible;
            BotonVerTexto.Text = "Sin episodios por ahora";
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
        EpisodiosGrid.ItemsSource = _episodios;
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
            return;
        }

        EpisodiosVacio.Visibility = Visibility.Collapsed;
        BotonVerPrimero.IsEnabled = true;
        BotonVerTexto.Text = $"Ver {_episodios[0].NumeroTexto.ToLowerInvariant()}";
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
        if (e.ClickedItem is Episode episodio) AbrirEpisodio(episodio);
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

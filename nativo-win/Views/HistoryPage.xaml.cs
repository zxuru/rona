using System.Collections.ObjectModel;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;
using RonaWin.Services;

namespace RonaWin.Views;

/// <summary>
/// Historial completo de reproducciones. Lee las páginas de GET /api/watch/history
/// (50 episodios por página) y permite retomar, quitar un episodio o cargar más.
/// </summary>
public sealed partial class HistoryPage : Page
{
    private readonly ObservableCollection<HistoryItem> _items = [];
    private CancellationTokenSource? _cts;
    private int _pagina;
    private bool _hayMas;
    private bool _cargando;
    private bool _abriendo;

    public HistoryPage()
    {
        InitializeComponent();
        HistorialGrid.ItemsSource = _items;
    }

    protected override async void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        await RecargarAsync();
    }

    protected override void OnNavigatedFrom(NavigationEventArgs e)
    {
        base.OnNavigatedFrom(e);
        _cts?.Cancel();
    }

    /// <summary>Pide la primera página y sustituye la lista.</summary>
    private async Task RecargarAsync()
    {
        var api = App.Api;
        if (api is null || _cargando) return;
        _cts?.Cancel();
        _cts = new CancellationTokenSource();
        var ct = _cts.Token;

        _cargando = true;
        Aviso.IsOpen = false;
        BotonActualizar.IsEnabled = false;
        CargandoPanel.Visibility = Visibility.Visible;
        if (_items.Count == 0) ResumenTexto.Text = "Cargando tu historial…";

        try
        {
            var respuesta = await api.GetHistoryAsync(1, ct);
            _items.Clear();
            foreach (var item in respuesta.Items) _items.Add(item);
            _pagina = respuesta.Page > 0 ? respuesta.Page : 1;
            _hayMas = respuesta.HasMore;
            MostrarEstado();
        }
        catch (OperationCanceledException)
        {
            // Se cambió de página o se relanzó la carga: manda la petición nueva.
        }
        catch (Exception ex)
        {
            ResumenTexto.Text = "No se pudo cargar el historial";
            Aviso.Title = "No pudimos cargar tu historial";
            Aviso.Message = ex.Message;
            Aviso.Severity = InfoBarSeverity.Error;
            Aviso.IsOpen = true;
            MostrarEstado();
        }
        finally
        {
            _cargando = false;
            CargandoPanel.Visibility = Visibility.Collapsed;
            BotonActualizar.IsEnabled = true;
        }
    }

    /// <summary>Añade la siguiente página al final de la lista.</summary>
    private async Task CargarMasAsync()
    {
        var api = App.Api;
        if (api is null || _cargando || !_hayMas) return;
        _cts?.Cancel();
        _cts = new CancellationTokenSource();
        var ct = _cts.Token;

        _cargando = true;
        Aviso.IsOpen = false;
        BotonMas.IsEnabled = false;
        BotonMas.Content = "Cargando…";
        try
        {
            var respuesta = await api.GetHistoryAsync(_pagina + 1, ct);
            var conocidos = _items.Select(i => (i.Ref.ProviderId, i.EpisodeRef.Value)).ToHashSet();
            foreach (var item in respuesta.Items)
            {
                if (conocidos.Add((item.Ref.ProviderId, item.EpisodeRef.Value))) _items.Add(item);
            }
            _pagina = respuesta.Page > 0 ? respuesta.Page : _pagina + 1;
            _hayMas = respuesta.HasMore;
            MostrarEstado();
        }
        catch (OperationCanceledException)
        {
        }
        catch (Exception ex)
        {
            Aviso.Title = "No pudimos cargar más del historial";
            Aviso.Message = ex.Message;
            Aviso.Severity = InfoBarSeverity.Warning;
            Aviso.IsOpen = true;
        }
        finally
        {
            _cargando = false;
            BotonMas.IsEnabled = true;
            BotonMas.Content = "Cargar más";
        }
    }

    private void MostrarEstado()
    {
        var vacio = _items.Count == 0;
        VacioPanel.Visibility = vacio ? Visibility.Visible : Visibility.Collapsed;
        HistorialGrid.Visibility = vacio ? Visibility.Collapsed : Visibility.Visible;
        BotonMas.Visibility = _hayMas ? Visibility.Visible : Visibility.Collapsed;
        ResumenTexto.Text = _items.Count switch
        {
            0 => "Sin reproducciones todavía",
            1 => _hayMas ? "1 episodio (y más atrás)" : "1 episodio en tu historial",
            _ => $"{_items.Count}{(_hayMas ? "+" : "")} episodios en tu historial",
        };
    }

    private async void Actualizar_Click(object sender, RoutedEventArgs e) => await RecargarAsync();

    private async void CargarMas_Click(object sender, RoutedEventArgs e) => await CargarMasAsync();

    private async void Historial_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not HistoryItem item || _abriendo) return;
        _abriendo = true;
        try
        {
            // Mismo criterio que «Continuar viendo»: si hay descarga completa,
            // se abre el archivo local en vez de resolver fuentes del proveedor.
            long descargaId = 0;
            string? descargaKind = null;
            string? etiqueta = null;
            if (App.Api is { } api && await DescargasLocales.BuscarCompletaAsync(api, item.EpisodeRef, item.Mode) is { } descarga)
            {
                descargaId = descarga.Id;
                descargaKind = descarga.Kind;
                etiqueta = descarga.EpisodeLabel;
            }
            // Un episodio terminado se vuelve a ver desde el principio.
            App.Shell?.IrReproductor(new PlayerArgs(
                item.AnimeRef,
                item.EpisodeRef,
                item.Mode,
                item.Title,
                item.EpisodeNumber,
                item.Finished ? 0 : item.PositionS,
                item.Season,
                descargaId,
                descargaKind,
                etiqueta));
        }
        catch
        {
            // Un fallo al abrir el historial no debe tumbar la página.
        }
        finally
        {
            _abriendo = false;
        }
    }

    private async void QuitarHistorial_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not FrameworkElement { DataContext: HistoryItem item }) return;
        var api = App.Api;
        if (api is null) return;

        Aviso.IsOpen = false;
        try
        {
            await api.QuitarDelHistorialAsync(item.Ref.ProviderId, item.EpisodeRef.Value);
            _items.Remove(item);
            MostrarEstado();
        }
        catch (Exception ex)
        {
            Aviso.Title = "No se pudo quitar del historial";
            Aviso.Message = ex.Message;
            Aviso.Severity = InfoBarSeverity.Warning;
            Aviso.IsOpen = true;
        }
    }

    private void IrInicio_Click(object sender, RoutedEventArgs e) => App.Shell?.IrInicio();
}

using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;

namespace RonaWin.Views;

/// <summary>
/// Perfil del servidor (GET /api/profile): favoritos, «quiero ver», vistos y las
/// últimas reproducciones. Las marcas se ponen y se quitan desde la ficha.
/// </summary>
public sealed partial class ProfilePage : Page
{
    private CancellationTokenSource? _cts;
    private bool _cargando;

    public ProfilePage()
    {
        InitializeComponent();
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
        if (api is null || _cargando) return;
        _cts?.Cancel();
        _cts = new CancellationTokenSource();
        var ct = _cts.Token;

        _cargando = true;
        Aviso.IsOpen = false;
        BotonActualizar.IsEnabled = false;
        CargandoPanel.Visibility = Visibility.Visible;
        if (ContenidoScroll.Visibility != Visibility.Visible) ResumenTexto.Text = "Cargando tu perfil…";

        try
        {
            var perfil = await api.GetProfileAsync(ct);
            Aplicar(perfil);
        }
        catch (OperationCanceledException)
        {
            // Se salió de la página o se lanzó otra carga.
        }
        catch (Exception ex)
        {
            ResumenTexto.Text = "No se pudo cargar el perfil";
            Aviso.Title = "No pudimos cargar tu perfil";
            Aviso.Message = ex.Message;
            Aviso.Severity = InfoBarSeverity.Error;
            Aviso.IsOpen = true;
            if (ContenidoScroll.Visibility != Visibility.Visible)
            {
                VacioPanel.Visibility = Visibility.Collapsed;
                ContenidoScroll.Visibility = Visibility.Collapsed;
            }
        }
        finally
        {
            _cargando = false;
            CargandoPanel.Visibility = Visibility.Collapsed;
            BotonActualizar.IsEnabled = true;
        }
    }

    private void Aplicar(ProfileDto perfil)
    {
        var favoritos = perfil.Favorites ?? [];
        var quiero = perfil.PlanToWatch ?? [];
        var vistos = perfil.Watched ?? [];
        var historial = perfil.History ?? new WatchHistoryResponse();
        var reproducciones = historial.Items ?? [];

        // Cifras del resumen
        CuentaFavoritos.Text = favoritos.Count.ToString();
        CuentaQuiero.Text = quiero.Count.ToString();
        CuentaVistos.Text = vistos.Count.ToString();
        CuentaHistorial.Text = $"{reproducciones.Count}{(historial.HasMore ? "+" : "")}";

        // Secciones: solo se enseñan las que tienen algo.
        FavoritosGrid.ItemsSource = favoritos;
        SeccionFavoritos.Visibility = favoritos.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        ChipFavoritos.Text = favoritos.Count.ToString();

        QuieroGrid.ItemsSource = quiero;
        SeccionQuiero.Visibility = quiero.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        ChipQuiero.Text = quiero.Count.ToString();

        VistosGrid.ItemsSource = vistos;
        SeccionVistos.Visibility = vistos.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        ChipVistos.Text = vistos.Count.ToString();

        HistorialGrid.ItemsSource = reproducciones;
        SeccionHistorial.Visibility = reproducciones.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        ChipHistorial.Text = $"{reproducciones.Count}{(historial.HasMore ? "+" : "")}";

        var vacio = favoritos.Count == 0 && quiero.Count == 0 && vistos.Count == 0 && reproducciones.Count == 0;
        VacioPanel.Visibility = vacio ? Visibility.Visible : Visibility.Collapsed;
        ContenidoScroll.Visibility = vacio ? Visibility.Collapsed : Visibility.Visible;

        ResumenTexto.Text = vacio
            ? "Aún no has marcado nada"
            : $"{favoritos.Count} favoritos  ·  {quiero.Count} quiero ver  ·  {vistos.Count} vistos";
    }

    private async void Actualizar_Click(object sender, RoutedEventArgs e) => await CargarAsync();

    private void Anime_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not AnimeSummary item) return;
        if (string.IsNullOrWhiteSpace(item.Ref.ProviderId) || string.IsNullOrWhiteSpace(item.Ref.Value)) return;
        App.Shell?.IrDetalle(item.Ref.ProviderId, item.Ref.Value);
    }

    private void Historial_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not HistoryItem item) return;
        App.Shell?.IrReproductor(new PlayerArgs(
            item.AnimeRef,
            item.EpisodeRef,
            item.Mode,
            item.Title,
            item.EpisodeNumber,
            item.Finished ? 0 : item.PositionS,
            item.Season));
    }

    private void VerHistorial_Click(object sender, RoutedEventArgs e) => App.Shell?.IrHistorial();

    private void IrInicio_Click(object sender, RoutedEventArgs e) => App.Shell?.IrInicio();
}

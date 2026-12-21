using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;

namespace RonaWin.Views;

public sealed partial class HomePage : Page
{
    private bool _cargando;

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

    private async Task CargarAsync()
    {
        var api = App.Api;
        if (api is null || _cargando) return;
        _cargando = true;

        Aviso.IsOpen = false;
        // En la primera carga se enseña el indicador; al volver de una ficha o
        // del reproductor se refresca en silencio para no hacer parpadear la pantalla.
        CargandoPanel.Visibility = Visibility.Visible;

        var continuarTask = SeguroAsync(() => api.GetContinueAsync());
        var novedadesTask = SeguroAsync(() => api.GetFeedAsync());
        var tendenciasTask = SeguroAsync(() => api.GetTrendingAsync());
        var continuar = await continuarTask;
        var novedades = await novedadesTask;
        var tendencias = await tendenciasTask;

        CargandoPanel.Visibility = Visibility.Collapsed;

        // La misma obra puede estar en curso en dos proveedores; «Continuar
        // viendo» enseña una sola tarjeta por título (la más reciente primero).
        var continuarItems = (continuar.items ?? [])
            .GroupBy(item => Proveedores.ClaveTitulo(item.Title))
            .Select(grupo => grupo.First())
            .ToList();

        if (continuar.items is not null || novedades.items is not null || tendencias.items is not null)
        {
            ContinuarGrid.ItemsSource = continuarItems;
            SeccionContinuar.Visibility = continuarItems.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            ContinuarCuenta.Text = continuarItems.Count > 0 ? $"{continuarItems.Count} en curso" : "";

            NovedadesGrid.ItemsSource = novedades.items ?? [];
            SeccionNovedades.Visibility = novedades.items is { Count: > 0 } ? Visibility.Visible : Visibility.Collapsed;

            TendenciasGrid.ItemsSource = tendencias.items ?? [];
            SeccionTendencias.Visibility = tendencias.items is { Count: > 0 } ? Visibility.Visible : Visibility.Collapsed;
        }

        var total = continuarItems.Count + (novedades.items?.Count ?? 0) + (tendencias.items?.Count ?? 0);
        VacioPanel.Visibility = total == 0 && continuar.items is not null && novedades.items is not null && tendencias.items is not null
            ? Visibility.Visible
            : Visibility.Collapsed;

        if (continuar.error is not null && novedades.error is not null && tendencias.error is not null)
        {
            VacioPanel.Visibility = Visibility.Collapsed;
            Aviso.Title = "No pudimos cargar tu inicio";
            Aviso.Message = continuar.error ?? novedades.error ?? "Revisa que el servidor siga funcionando.";
            Aviso.Severity = InfoBarSeverity.Error;
            Aviso.IsOpen = true;
        }

        _cargando = false;
    }

    private static async Task<(List<T>? items, string? error)> SeguroAsync<T>(Func<Task<List<T>>> pedir)
    {
        try { return (await pedir(), null); }
        catch (Exception ex) { return (null, ex.Message); }
    }

    private void IrBuscar_Click(object sender, RoutedEventArgs e) => App.Shell?.IrBuscar();

    private void IrAjustes_Click(object sender, RoutedEventArgs e) => App.Shell?.IrAjustes();

    private void Continuar_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not ContinueItem item) return;
        App.Shell?.IrReproductor(new PlayerArgs(
            item.AnimeRef,
            item.EpisodeRef,
            item.Mode,
            item.Title,
            item.EpisodeNumber,
            item.PositionS,
            item.Season));
    }

    private void Anime_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not AnimeSummary item) return;
        if (string.IsNullOrWhiteSpace(item.Ref.ProviderId) || string.IsNullOrWhiteSpace(item.Ref.Value)) return;
        App.Shell?.IrDetalle(item.Ref.ProviderId, item.Ref.Value);
    }
}

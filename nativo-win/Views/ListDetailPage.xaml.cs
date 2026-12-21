using System.Collections.ObjectModel;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;

namespace RonaWin.Views;

/// <summary>
/// Una lista personalizada abierta: sus títulos (GET /api/lists/:id), con opción
/// de renombrarla, eliminarla y quitar títulos de ella.
/// </summary>
public sealed partial class ListDetailPage : Page
{
    private readonly ObservableCollection<AnimeSummary> _items = [];
    private long _id;
    private string _nombre = "Lista";
    private CancellationTokenSource? _cts;
    private bool _cargando;

    public ListDetailPage()
    {
        InitializeComponent();
        ItemsGrid.ItemsSource = _items;
    }

    protected override void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        if (e.Parameter is ListaArgs args)
        {
            _id = args.Id;
            _nombre = args.Nombre;
            TituloTexto.Text = args.Nombre;
        }
        _ = RecargarAsync(mostrarCargando: true);
    }

    protected override void OnNavigatedFrom(NavigationEventArgs e)
    {
        base.OnNavigatedFrom(e);
        _cts?.Cancel();
    }

    private async Task RecargarAsync(bool mostrarCargando)
    {
        var api = App.Api;
        if (api is null || _cargando || _id <= 0) return;

        _cts?.Cancel();
        _cts?.Dispose();
        _cts = new CancellationTokenSource();
        var ct = _cts.Token;

        _cargando = true;
        Aviso.IsOpen = false;
        BotonActualizar.IsEnabled = false;
        if (mostrarCargando)
        {
            CargandoPanel.Visibility = Visibility.Visible;
            if (_items.Count == 0) EstadoTexto.Text = "Cargando la lista…";
        }

        try
        {
            var detalle = await api.GetListAsync(_id, ct);
            if (ct.IsCancellationRequested) return;
            if (!string.IsNullOrWhiteSpace(detalle.Name))
            {
                _nombre = detalle.Name;
                TituloTexto.Text = detalle.Name;
            }
            _items.Clear();
            foreach (var item in detalle.Items ?? []) _items.Add(item);
            MostrarEstado();
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            EstadoTexto.Text = "No se pudo cargar la lista";
            MostrarAviso("No pudimos cargar la lista", ex.Message, InfoBarSeverity.Error);
            MostrarEstado();
        }
        finally
        {
            _cargando = false;
            CargandoPanel.Visibility = Visibility.Collapsed;
            BotonActualizar.IsEnabled = true;
        }
    }

    private void MostrarEstado()
    {
        var vacio = _items.Count == 0;
        VacioPanel.Visibility = vacio ? Visibility.Visible : Visibility.Collapsed;
        ItemsGrid.Visibility = vacio ? Visibility.Collapsed : Visibility.Visible;
        CuentaChip.Text = _items.Count == 1 ? "1 título" : $"{_items.Count} títulos";
        EstadoTexto.Text = _items.Count switch
        {
            0 => "Sin títulos en esta lista",
            1 => "1 título en la lista",
            _ => $"{_items.Count} títulos en la lista",
        };
    }

    private async void Actualizar_Click(object sender, RoutedEventArgs e) => await RecargarAsync(mostrarCargando: false);

    private async void Renombrar_Click(object sender, RoutedEventArgs e)
    {
        var api = App.Api;
        if (api is null || XamlRoot is null) return;
        Aviso.IsOpen = false;

        var caja = new TextBox
        {
            Text = _nombre,
            PlaceholderText = "Nombre de la lista",
            MaxLength = 60,
        };
        var error = new TextBlock
        {
            Text = "",
            FontSize = 12,
            Foreground = (Brush)Application.Current.Resources["RonaErrorBrush"],
            TextWrapping = TextWrapping.Wrap,
            Visibility = Visibility.Collapsed,
        };
        var pila = new StackPanel { Spacing = 10, MinWidth = 340 };
        pila.Children.Add(caja);
        pila.Children.Add(error);

        var dialogo = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = "Renombrar lista",
            Content = pila,
            PrimaryButtonText = "Guardar nombre",
            CloseButtonText = "Cancelar",
            DefaultButton = ContentDialogButton.Primary,
        };

        string? guardado = null;
        dialogo.PrimaryButtonClick += async (_, args) =>
        {
            var texto = (caja.Text ?? "").Trim();
            if (texto.Length == 0)
            {
                args.Cancel = true;
                error.Text = "Escribe un nombre para la lista.";
                error.Visibility = Visibility.Visible;
                return;
            }
            var diferido = args.GetDeferral();
            try
            {
                // La respuesta trae la lista con su nombre nuevo; si el servidor
                // devolviera otro nombre normalizado, manda el suyo.
                var actualizada = await api.RenombrarListaAsync(_id, texto);
                guardado = string.IsNullOrWhiteSpace(actualizada.Name) ? texto : actualizada.Name;
            }
            catch (Exception ex)
            {
                args.Cancel = true;
                error.Text = ex.Message;
                error.Visibility = Visibility.Visible;
            }
            finally
            {
                diferido.Complete();
            }
        };

        await dialogo.ShowAsync();
        if (guardado is null) return;
        _nombre = guardado;
        TituloTexto.Text = guardado;
        MostrarAviso("Lista renombrada", $"Ahora se llama «{guardado}».", InfoBarSeverity.Success);
    }

    private async void Eliminar_Click(object sender, RoutedEventArgs e)
    {
        var api = App.Api;
        if (api is null || XamlRoot is null) return;

        var dialogo = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = $"¿Eliminar la lista «{_nombre}»?",
            Content = new TextBlock
            {
                Text = "Se eliminará la lista y su nombre. Los animes seguirán en tus proveedores y no se toca tu progreso ni tus otras listas.",
                TextWrapping = TextWrapping.Wrap,
            },
            PrimaryButtonText = "Eliminar",
            CloseButtonText = "Cancelar",
            DefaultButton = ContentDialogButton.Close,
        };
        if (await dialogo.ShowAsync() != ContentDialogResult.Primary) return;

        try
        {
            await api.EliminarListaAsync(_id);
            App.Shell?.Volver();
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudo eliminar la lista", ex.Message, InfoBarSeverity.Warning);
        }
    }

    private async void Quitar_Item_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not FrameworkElement { DataContext: AnimeSummary item }) return;
        var api = App.Api;
        if (api is null) return;

        Aviso.IsOpen = false;
        try
        {
            await api.QuitarDeListaAsync(_id, item.Ref.ProviderId, item.Ref.Value);
            _items.Remove(item);
            MostrarEstado();
            MostrarAviso("Título quitado", $"«{item.Title}» ya no está en «{_nombre}».", InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudo quitar de la lista", ex.Message, InfoBarSeverity.Warning);
        }
    }

    private void Items_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not AnimeSummary item) return;
        if (string.IsNullOrWhiteSpace(item.Ref.ProviderId) || string.IsNullOrWhiteSpace(item.Ref.Value)) return;
        App.Shell?.IrDetalle(item.Ref.ProviderId, item.Ref.Value);
    }

    private void Volver_Click(object sender, RoutedEventArgs e) => App.Shell?.Volver();

    private void IrInicio_Click(object sender, RoutedEventArgs e) => App.Shell?.IrInicio();

    private void MostrarAviso(string titulo, string mensaje, InfoBarSeverity severidad)
    {
        Aviso.Title = titulo;
        Aviso.Message = mensaje;
        Aviso.Severity = severidad;
        Aviso.IsOpen = true;
    }
}

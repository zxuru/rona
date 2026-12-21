using System.Collections.ObjectModel;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;

namespace RonaWin.Views;

/// <summary>
/// «Mis listas»: las listas personalizadas del usuario (GET /api/lists). Aquí se
/// crean con el nombre que quiera, se renombran, se eliminan y se abren.
/// </summary>
public sealed partial class ListsPage : Page
{
    private readonly ObservableCollection<AnimeListSummary> _listas = [];
    private CancellationTokenSource? _cts;
    private bool _cargando;

    public ListsPage()
    {
        InitializeComponent();
        ListasControl.ItemsSource = _listas;
    }

    protected override async void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        await RecargarAsync(mostrarCargando: true);
    }

    protected override void OnNavigatedFrom(NavigationEventArgs e)
    {
        base.OnNavigatedFrom(e);
        _cts?.Cancel();
    }

    private async Task RecargarAsync(bool mostrarCargando)
    {
        var api = App.Api;
        if (api is null || _cargando) return;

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
            if (_listas.Count == 0) ResumenTexto.Text = "Cargando tus listas…";
        }

        try
        {
            var listas = await api.GetListsAsync(ct);
            if (ct.IsCancellationRequested) return;
            _listas.Clear();
            foreach (var lista in listas) _listas.Add(lista);
            MostrarEstado();
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            ResumenTexto.Text = "No se pudieron cargar tus listas";
            MostrarAviso("No pudimos cargar tus listas", ex.Message, InfoBarSeverity.Error);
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
        var vacio = _listas.Count == 0;
        VacioPanel.Visibility = vacio ? Visibility.Visible : Visibility.Collapsed;
        ListaScroll.Visibility = vacio ? Visibility.Collapsed : Visibility.Visible;
        ResumenTexto.Text = _listas.Count switch
        {
            0 => "Sin listas todavía",
            1 => "1 lista",
            _ => $"{_listas.Count} listas",
        };
    }

    private async void Actualizar_Click(object sender, RoutedEventArgs e) => await RecargarAsync(mostrarCargando: false);

    private async void NuevaLista_Click(object sender, RoutedEventArgs e)
    {
        var api = App.Api;
        if (api is null) return;
        Aviso.IsOpen = false;
        var nombre = await PedirNombreYAplicarAsync(
            "Nueva lista",
            "Crear lista",
            "",
            async texto => await api.CrearListaAsync(texto));
        if (nombre is null) return;
        MostrarAviso("Lista creada", $"«{nombre}» ya está lista. Abre la ficha de cualquier anime y pulsa «Añadir a lista» para llenarla.", InfoBarSeverity.Success);
        await RecargarAsync(mostrarCargando: false);
    }

    private async void Renombrar_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not FrameworkElement { DataContext: AnimeListSummary lista }) return;
        var api = App.Api;
        if (api is null) return;
        Aviso.IsOpen = false;
        var nombre = await PedirNombreYAplicarAsync(
            "Renombrar lista",
            "Guardar nombre",
            lista.Name,
            async texto => await api.RenombrarListaAsync(lista.Id, texto));
        if (nombre is null) return;
        MostrarAviso("Lista renombrada", $"Ahora se llama «{nombre}».", InfoBarSeverity.Success);
        await RecargarAsync(mostrarCargando: false);
    }

    private async void Eliminar_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not FrameworkElement { DataContext: AnimeListSummary lista }) return;
        var api = App.Api;
        if (api is null || XamlRoot is null) return;

        var dialogo = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = $"¿Eliminar la lista «{lista.Name}»?",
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

        Aviso.IsOpen = false;
        try
        {
            await api.EliminarListaAsync(lista.Id);
            _listas.Remove(lista);
            MostrarEstado();
            MostrarAviso("Lista eliminada", $"«{lista.Name}» ya no está.", InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudo eliminar la lista", ex.Message, InfoBarSeverity.Warning);
        }
    }

    private void AbrirLista_Click(object sender, RoutedEventArgs e)
    {
        if (sender is FrameworkElement { DataContext: AnimeListSummary lista })
            App.Shell?.IrLista(lista.Id, lista.Name);
    }

    // --- Ayudas ---

    /// <summary>
    /// Pide un nombre y lo aplica con la acción dada. Si el servidor lo rechaza
    /// (vacío, repetido…), el diálogo sigue abierto con el motivo a la vista.
    /// Devuelve el nombre guardado o null si se canceló.
    /// </summary>
    private async Task<string?> PedirNombreYAplicarAsync(string titulo, string textoSi, string nombreInicial,
        Func<string, Task> aplicar)
    {
        if (XamlRoot is null) return null;

        var caja = new TextBox
        {
            Text = nombreInicial,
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
        var ayuda = new TextBlock
        {
            Text = "Ponle el nombre que quieras. Puedes cambiarlo cuando quieras.",
            FontSize = 13,
            Foreground = (Brush)Application.Current.Resources["RonaTextoDimBrush"],
            TextWrapping = TextWrapping.Wrap,
        };
        var pila = new StackPanel { Spacing = 10, MinWidth = 340 };
        pila.Children.Add(ayuda);
        pila.Children.Add(caja);
        pila.Children.Add(error);

        var dialogo = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = titulo,
            Content = pila,
            PrimaryButtonText = textoSi,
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
                await aplicar(texto);
                guardado = texto;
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
        return guardado;
    }

    private void MostrarAviso(string titulo, string mensaje, InfoBarSeverity severidad)
    {
        Aviso.Title = titulo;
        Aviso.Message = mensaje;
        Aviso.Severity = severidad;
        Aviso.IsOpen = true;
    }
}

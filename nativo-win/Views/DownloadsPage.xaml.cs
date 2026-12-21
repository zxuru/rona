using System.Collections.ObjectModel;
using System.Diagnostics;
using System.Text.RegularExpressions;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;
using RonaWin.Services;

namespace RonaWin.Views;

/// <summary>
/// Descargas: la cola del servidor (GET /api/downloads) con su progreso, las
/// acciones de pausar, reanudar, quitar, reproducir y convertir a MP4, y el
/// espacio libre de la carpeta de destino (que también se puede cambiar).
/// </summary>
public sealed partial class DownloadsPage : Page
{
    private readonly ObservableCollection<DownloadItem> _items = [];
    private readonly Dictionary<long, DownloadItem> _porId = [];
    private readonly DispatcherTimer _sondeo = new() { Interval = TimeSpan.FromSeconds(1) };
    private CancellationTokenSource? _cts;
    private bool _cargando;
    private bool _sondeando;
    private string _carpetaActual = "";

    public DownloadsPage()
    {
        InitializeComponent();
        DescargasLista.ItemsSource = _items;
        _sondeo.Tick += async (_, _) => await SondeoAsync();
    }

    protected override async void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        await RecargarAsync(mostrarCargando: true);
    }

    protected override void OnNavigatedFrom(NavigationEventArgs e)
    {
        base.OnNavigatedFrom(e);
        _sondeo.Stop();
        _cts?.Cancel();
    }

    // --- Carga ---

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
            if (_items.Count == 0) ResumenTexto.Text = "Cargando tus descargas…";
        }

        try
        {
            var descargasTask = api.GetDownloadsAsync(ct);
            var espacioTask = api.GetDownloadsSpaceAsync(ct);
            await Task.WhenAll(descargasTask, espacioTask);
            if (ct.IsCancellationRequested) return;

            AplicarEspacio(espacioTask.Result);
            AplicarDescargas(descargasTask.Result);
        }
        catch (OperationCanceledException)
        {
            // Se cambió de página o se lanzó otra carga.
        }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            ResumenTexto.Text = "No se pudieron cargar las descargas";
            MostrarAviso("No pudimos cargar tus descargas", ex.Message, InfoBarSeverity.Error);
            MostrarEstado();
        }
        finally
        {
            _cargando = false;
            CargandoPanel.Visibility = Visibility.Collapsed;
            BotonActualizar.IsEnabled = true;
        }
    }

    /// <summary>Un tic del sondeo: solo corre mientras hay algo en cola o bajando.</summary>
    private async Task SondeoAsync()
    {
        var api = App.Api;
        if (api is null || _cargando || _sondeando) return;
        _sondeando = true;
        try
        {
            var descargasTask = api.GetDownloadsAsync();
            var espacioTask = api.GetDownloadsSpaceAsync();
            await Task.WhenAll(descargasTask, espacioTask);
            AplicarEspacio(espacioTask.Result);
            AplicarDescargas(descargasTask.Result);
        }
        catch
        {
            // Un tic fallido no molesta en pantalla: el siguiente lo reintenta.
        }
        finally
        {
            _sondeando = false;
        }
    }

    private void AplicarEspacio(DownloadsSpace espacio)
    {
        _carpetaActual = espacio.Path ?? "";
        CarpetaTexto.Text = _carpetaActual;
        ToolTipService.SetToolTip(CarpetaTexto, _carpetaActual);
        EspacioTexto.Text =
            $"{DownloadItem.FormatoBytes(espacio.FreeBytes)} libres de {DownloadItem.FormatoBytes(espacio.TotalBytes)}  ·  " +
            $"Tus descargas ocupan {DownloadItem.FormatoBytes(espacio.DownloadsBytes)}";
        var referencia = (double)espacio.DownloadsBytes + espacio.FreeBytes;
        EspacioBarra.Value = referencia > 0 ? Math.Clamp(espacio.DownloadsBytes / referencia, 0, 1) : 0;
    }

    /// <summary>Fusiona la lista nueva con la que se ve, actualizando en su sitio.</summary>
    private void AplicarDescargas(List<DownloadItem> nuevos)
    {
        var vistos = nuevos.Select(n => n.Id).ToHashSet();
        for (var i = _items.Count - 1; i >= 0; i--)
        {
            if (vistos.Contains(_items[i].Id)) continue;
            _porId.Remove(_items[i].Id);
            _items.RemoveAt(i);
        }

        for (var i = 0; i < nuevos.Count; i++)
        {
            var nuevo = nuevos[i];
            if (_porId.TryGetValue(nuevo.Id, out var existente))
            {
                existente.CopiarDesde(nuevo);
                var actual = _items.IndexOf(existente);
                if (actual >= 0 && actual != i && i < _items.Count) _items.Move(actual, i);
            }
            else
            {
                _porId[nuevo.Id] = nuevo;
                _items.Insert(Math.Min(i, _items.Count), nuevo);
            }
        }

        MostrarEstado();
    }

    private void MostrarEstado()
    {
        var vacio = _items.Count == 0;
        VacioPanel.Visibility = vacio ? Visibility.Visible : Visibility.Collapsed;
        ListaScroll.Visibility = vacio ? Visibility.Collapsed : Visibility.Visible;
        BotonLimpiar.IsEnabled = _items.Any(i => i.EstaCompleta);

        var activas = _items.Count(i => i.EsActiva);
        ResumenTexto.Text = _items.Count switch
        {
            0 => "Sin descargas todavía",
            1 => activas > 0 ? "1 descarga  ·  1 en curso" : "1 descarga",
            _ => activas > 0 ? $"{_items.Count} descargas  ·  {activas} en curso" : $"{_items.Count} descargas",
        };

        // La cola solo avanza mientras hay algo en marcha; cuando todo está
        // quieto el sondeo se para y las acciones refrescan en el acto.
        if (activas > 0)
        {
            if (!_sondeo.IsEnabled) _sondeo.Start();
        }
        else
        {
            _sondeo.Stop();
        }
    }

    // --- Acciones ---

    private async void Actualizar_Click(object sender, RoutedEventArgs e) => await RecargarAsync(mostrarCargando: false);

    private static DownloadItem? ObtenerItem(object sender) =>
        (sender as FrameworkElement)?.DataContext as DownloadItem;

    private void Reproducir_Click(object sender, RoutedEventArgs e)
    {
        if (ObtenerItem(sender) is not { } item) return;
        App.Shell?.IrReproductor(new PlayerArgs(
            item.AnimeRef,
            item.EpisodeRef,
            item.Mode,
            item.Title,
            NumeroDeEtiqueta(item.EpisodeLabel),
            0,
            null,
            item.Id,
            item.Kind,
            item.EpisodeLabel));
    }

    /// <summary>Saca el número de episodio de la etiqueta («Episodio 3», «T2·E5»…).</summary>
    private static double NumeroDeEtiqueta(string etiqueta)
    {
        var m = Regex.Match(etiqueta ?? "", @"\d+(?:[.,]\d+)?");
        return m.Success && double.TryParse(m.Value.Replace(',', '.'), System.Globalization.NumberStyles.Float,
            System.Globalization.CultureInfo.InvariantCulture, out var numero) ? numero : 0;
    }

    private async void Pausar_Click(object sender, RoutedEventArgs e)
    {
        if (ObtenerItem(sender) is not { } item) return;
        await AccionAsync(api => api.PausarDescargaAsync(item.Id), "No se pudo pausar la descarga");
    }

    private async void Reanudar_Click(object sender, RoutedEventArgs e)
    {
        if (ObtenerItem(sender) is not { } item) return;
        await AccionAsync(api => api.ReanudarDescargaAsync(item.Id), "No se pudo reanudar la descarga");
    }

    private async Task AccionAsync(Func<RonaApi, Task> accion, string tituloError)
    {
        var api = App.Api;
        if (api is null) return;
        Aviso.IsOpen = false;
        try
        {
            await accion(api);
        }
        catch (Exception ex)
        {
            MostrarAviso(tituloError, ex.Message, InfoBarSeverity.Warning);
        }
        await RecargarAsync(mostrarCargando: false);
    }

    private async void Convertir_Click(object sender, RoutedEventArgs e)
    {
        if (ObtenerItem(sender) is not { } item) return;
        var api = App.Api;
        if (api is null) return;
        Aviso.IsOpen = false;
        MostrarAviso("Convirtiendo a MP4…", $"Pasando «{item.Title} · {item.EpisodeLabel}» a un único archivo. No vuelve a descargarse nada.", InfoBarSeverity.Informational);
        try
        {
            var actualizada = await api.ConvertirDescargaAsync(item.Id);
            item.CopiarDesde(actualizada);
            MostrarAviso("Conversión terminada", $"«{item.Title} · {item.EpisodeLabel}» ya es un MP4.", InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudo convertir a MP4", ex.Message, InfoBarSeverity.Warning);
        }
        await RecargarAsync(mostrarCargando: false);
    }

    private async void Quitar_Click(object sender, RoutedEventArgs e)
    {
        if (ObtenerItem(sender) is not { } item) return;
        var api = App.Api;
        if (api is null) return;

        var confirmado = await ConfirmarAsync(
            "¿Quitar la descarga?",
            $"Se quitará «{item.Title} · {item.EpisodeLabel}» de la lista y se borrará su archivo del disco. No se puede deshacer.",
            "Quitar");
        if (!confirmado) return;

        Aviso.IsOpen = false;
        try
        {
            await api.EliminarDescargaAsync(item.Id);
            _porId.Remove(item.Id);
            _items.Remove(item);
            MostrarEstado();
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudo quitar la descarga", ex.Message, InfoBarSeverity.Warning);
        }
        await RecargarAsync(mostrarCargando: false);
    }

    private async void LimpiarCompletadas_Click(object sender, RoutedEventArgs e)
    {
        var api = App.Api;
        if (api is null) return;
        var completas = _items.Count(i => i.EstaCompleta);
        if (completas == 0)
        {
            MostrarAviso("No hay descargas completadas", "Cuando termine alguna, «Limpiar completadas» la quitará del disco.", InfoBarSeverity.Informational);
            return;
        }

        var confirmado = await ConfirmarAsync(
            "¿Quitar las descargas completadas?",
            $"Se borrarán del disco los archivos de {completas} {(completas == 1 ? "descarga terminada" : "descargas terminadas")}. No se puede deshacer.",
            "Quitar todas");
        if (!confirmado) return;

        Aviso.IsOpen = false;
        try
        {
            var quitadas = await api.LimpiarDescargasCompletadasAsync();
            MostrarAviso(
                quitadas > 0 ? "Descargas completadas quitadas" : "No había descargas completadas",
                quitadas > 0 ? $"Se quitaron {quitadas} {(quitadas == 1 ? "descarga" : "descargas")} del disco." : "No quedaba nada que limpiar.",
                InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudieron limpiar las descargas", ex.Message, InfoBarSeverity.Warning);
        }
        await RecargarAsync(mostrarCargando: false);
    }

    private void AbrirCarpeta_Click(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(_carpetaActual)) return;
        try
        {
            if (!Directory.Exists(_carpetaActual))
            {
                MostrarAviso("La carpeta de descargas no existe", _carpetaActual, InfoBarSeverity.Warning);
                return;
            }
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{_carpetaActual}\"") { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudo abrir la carpeta", ex.Message, InfoBarSeverity.Warning);
        }
    }

    private async void CambiarCarpeta_Click(object sender, RoutedEventArgs e)
    {
        var api = App.Api;
        if (api is null || XamlRoot is null) return;
        Aviso.IsOpen = false;

        DownloadsDirs primera;
        try
        {
            primera = await api.GetDownloadDirsAsync(null);
        }
        catch (Exception ex)
        {
            MostrarAviso("No se pudo abrir el selector de carpetas", ex.Message, InfoBarSeverity.Warning);
            return;
        }

        var acento = (Brush)Application.Current.Resources["RonaTextoBrush"];
        var tenue = (Brush)Application.Current.Resources["RonaTextoMutedBrush"];
        var errorBrush = (Brush)Application.Current.Resources["RonaErrorBrush"];

        var rutaTexto = new TextBlock
        {
            Text = primera.Path,
            FontSize = 12,
            Foreground = tenue,
            TextWrapping = TextWrapping.Wrap,
        };
        var ayuda = new TextBlock
        {
            Text = "Entra en una carpeta o elige una unidad. La carpeta nueva se usa para las próximas descargas.",
            FontSize = 13,
            Foreground = acento,
            TextWrapping = TextWrapping.Wrap,
        };
        var lista = new ListView
        {
            SelectionMode = ListViewSelectionMode.None,
            IsItemClickEnabled = true,
            MaxHeight = 300,
            MinWidth = 420,
            BorderBrush = (Brush)Application.Current.Resources["RonaBordeBrush"],
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(8),
        };
        var errorTexto = new TextBlock
        {
            Text = "",
            FontSize = 12,
            Foreground = errorBrush,
            TextWrapping = TextWrapping.Wrap,
            Visibility = Visibility.Collapsed,
        };
        var pila = new StackPanel { Spacing = 10 };
        pila.Children.Add(ayuda);
        pila.Children.Add(rutaTexto);
        pila.Children.Add(lista);
        pila.Children.Add(errorTexto);

        var dialogo = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = "Carpeta de descargas",
            Content = pila,
            PrimaryButtonText = "Usar esta carpeta",
            CloseButtonText = "Cancelar",
            DefaultButton = ContentDialogButton.Primary,
        };

        List<DownloadDirEntry> entradas = [];
        void Pintar(DownloadsDirs datos)
        {
            rutaTexto.Text = datos.Path;
            entradas = [];
            if (!string.IsNullOrWhiteSpace(datos.Parent))
                entradas.Add(new DownloadDirEntry { Name = "..  (subir a la carpeta anterior)", Path = datos.Parent! });
            foreach (var volumen in datos.Volumes ?? [])
                entradas.Add(new DownloadDirEntry { Name = $"Unidad {volumen}", Path = volumen });
            foreach (var dir in datos.Dirs ?? [])
                entradas.Add(new DownloadDirEntry { Name = dir.Name, Path = dir.Path });
            lista.ItemsSource = null;
            lista.ItemsSource = entradas.Count > 0
                ? entradas.Select(e => e.Name).ToList()
                : new List<string> { "No hay subcarpetas aquí" };
            errorTexto.Visibility = Visibility.Collapsed;
        }
        Pintar(primera);

        lista.ItemClick += async (_, args) =>
        {
            var indice = lista.Items.IndexOf(args.ClickedItem);
            if (indice < 0 || indice >= entradas.Count || entradas[indice].Path.Length == 0) return;
            try
            {
                var datos = await api.GetDownloadDirsAsync(entradas[indice].Path);
                Pintar(datos);
            }
            catch (Exception ex)
            {
                errorTexto.Text = ex.Message;
                errorTexto.Visibility = Visibility.Visible;
            }
        };

        dialogo.PrimaryButtonClick += async (_, args) =>
        {
            var diferido = args.GetDeferral();
            try
            {
                await api.CambiarCarpetaDescargasAsync(rutaTexto.Text);
                dialogo.Hide();
            }
            catch (Exception ex)
            {
                args.Cancel = true;
                errorTexto.Text = ex.Message;
                errorTexto.Visibility = Visibility.Visible;
            }
            finally
            {
                diferido.Complete();
            }
        };

        await dialogo.ShowAsync();
        await RecargarAsync(mostrarCargando: false);
    }

    private void IrInicio_Click(object sender, RoutedEventArgs e) => App.Shell?.IrInicio();

    // --- Ayudas de interfaz ---

    private void MostrarAviso(string titulo, string mensaje, InfoBarSeverity severidad)
    {
        Aviso.Title = titulo;
        Aviso.Message = mensaje;
        Aviso.Severity = severidad;
        Aviso.IsOpen = true;
    }

    private async Task<bool> ConfirmarAsync(string titulo, string mensaje, string textoSi)
    {
        if (XamlRoot is null) return false;
        var dialogo = new ContentDialog
        {
            XamlRoot = XamlRoot,
            Title = titulo,
            Content = new TextBlock { Text = mensaje, TextWrapping = TextWrapping.Wrap },
            PrimaryButtonText = textoSi,
            CloseButtonText = "Cancelar",
            DefaultButton = ContentDialogButton.Close,
        };
        return await dialogo.ShowAsync() == ContentDialogResult.Primary;
    }
}

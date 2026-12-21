using System.Collections.ObjectModel;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;

namespace RonaWin.Views;

public sealed partial class SearchPage : Page
{
    private readonly ObservableCollection<SearchGroup> _resultados = [];
    private readonly Dictionary<string, SearchGroup> _grupos = new(StringComparer.Ordinal);
    private readonly HashSet<string> _vistos = [];
    private CancellationTokenSource? _cts;
    // La versión se toma al crear la página: la primera entrada a Buscar no es un
    // cambio de proveedores y no debe reiniciar nada (ni borrar el texto de la barra).
    private int _versionProveedores = App.VersionProveedores;

    public SearchPage()
    {
        InitializeComponent();
        NavigationCacheMode = NavigationCacheMode.Required;
        ResultadosGrid.ItemsSource = _resultados;
    }

    protected override void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        // Si en Ajustes se apagó o reordenó algún proveedor, los resultados
        // guardados ya no valen: se limpian para no seguir enseñando fuentes
        // que el usuario acaba de quitar.
        if (_versionProveedores != App.VersionProveedores) ReiniciarPorProveedores();

        // Al volver de una ficha se conserva la búsqueda tal cual estaba (incluso
        // si seguía llegando algún proveedor lento).
        if (e.NavigationMode == NavigationMode.Back) return;
        // La única caja de búsqueda vive en la barra de título: al entrar aquí sin
        // resultados ni texto, el cursor va allí para poder escribir directamente.
        // Si ya viene una búsqueda escrita desde la barra (Enter), no se toca: el
        // texto se queda tal cual, sin quedar seleccionado.
        if (_resultados.Count == 0 && string.IsNullOrEmpty(App.Shell?.TextoBusquedaSuperior))
            DispatcherQueue.TryEnqueue(() => App.Shell?.EnfocarBusquedaSuperior());
    }

    /// <summary>Llega desde la barra de búsqueda de la barra de título con el texto ya escrito.</summary>
    public async void BuscarDesdeExterno(string consulta)
    {
        consulta = (consulta ?? "").Trim();
        if (consulta.Length == 0)
        {
            App.Shell?.EnfocarBusquedaSuperior();
            return;
        }
        await BuscarAsync(consulta);
    }

    private void ReiniciarPorProveedores()
    {
        _cts?.Cancel();
        _resultados.Clear();
        _grupos.Clear();
        _vistos.Clear();
        _versionProveedores = App.VersionProveedores;
        App.Shell?.SincronizarBusquedaSuperior("");
        ResumenTexto.Text = "Empieza escribiendo un título";
        CuentaTexto.Text = "";
        Aviso.IsOpen = false;
        CargandoPanel.Visibility = Visibility.Collapsed;
        SinResultadosPanel.Visibility = Visibility.Collapsed;
        VacioPanel.Visibility = Visibility.Visible;
    }

    private void Sugerencia_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not Button { Content: string texto }) return;
        App.Shell?.BuscarDesdeSuperior(texto);
    }

    private async Task BuscarAsync(string consulta)
    {
        if (consulta.Length == 0)
        {
            App.Shell?.EnfocarBusquedaSuperior();
            return;
        }

        _versionProveedores = App.VersionProveedores;
        _cts?.Cancel();
        _cts?.Dispose();
        _cts = new CancellationTokenSource();
        var ct = _cts.Token;

        _resultados.Clear();
        _grupos.Clear();
        _vistos.Clear();
        VacioPanel.Visibility = Visibility.Collapsed;
        SinResultadosPanel.Visibility = Visibility.Collapsed;
        Aviso.IsOpen = false;
        CargandoPanel.Visibility = Visibility.Visible;
        ResumenTexto.Text = $"Resultados para «{consulta}»";
        CuentaTexto.Text = "Buscando…";

        try
        {
            await App.Api!.BuscarAsync(consulta, lote =>
            {
                DispatcherQueue.TryEnqueue(() =>
                {
                    if (ct.IsCancellationRequested) return;
                    foreach (var item in lote)
                    {
                        var claveRef = item.Ref.ProviderId + "\u001f" + item.Ref.Value;
                        if (!_vistos.Add(claveRef)) continue;

                        var clave = Proveedores.ClaveTitulo(item.Title);
                        if (clave.Length == 0) clave = "ref:" + claveRef;

                        if (_grupos.TryGetValue(clave, out var grupo))
                        {
                            grupo.Agregar(item);
                        }
                        else
                        {
                            grupo = new SearchGroup(item);
                            _grupos[clave] = grupo;
                            _resultados.Add(grupo);
                        }
                    }
                    ActualizarCuenta();
                });
            }, ct);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (!ct.IsCancellationRequested)
            {
                Aviso.Title = "No se pudo completar la búsqueda";
                Aviso.Message = ex.Message;
                Aviso.Severity = InfoBarSeverity.Error;
                Aviso.IsOpen = true;
            }
        }
        finally
        {
            if (!ct.IsCancellationRequested)
            {
                CargandoPanel.Visibility = Visibility.Collapsed;
                ActualizarCuenta();
                if (_resultados.Count == 0)
                {
                    SinResultadosTitulo.Text = $"Sin resultados para «{consulta}»";
                    SinResultadosPanel.Visibility = Visibility.Visible;
                }
            }
        }
    }

    private void ActualizarCuenta()
    {
        var fuentes = _resultados.Sum(g => g.Variantes.Count);
        CuentaTexto.Text = _resultados.Count == 0
            ? (_cts is { IsCancellationRequested: false } && CargandoPanel.Visibility == Visibility.Visible ? "Buscando…" : "0 obras")
            : $"{_resultados.Count} {(_resultados.Count == 1 ? "obra" : "obras")}  ·  {fuentes} {((fuentes == 1) ? "fuente" : "fuentes")}";
    }

    private void Resultados_ItemClick(object sender, ItemClickEventArgs e)
    {
        if (e.ClickedItem is not SearchGroup grupo) return;
        var principal = grupo.Principal;
        if (string.IsNullOrWhiteSpace(principal.Ref.ProviderId) || string.IsNullOrWhiteSpace(principal.Ref.Value)) return;
        App.Shell?.IrDetalle(principal.Ref.ProviderId, principal.Ref.Value, grupo.Variantes.ToList());
    }
}

using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;
using RonaWin.Models;
using Windows.Storage.Streams;

namespace RonaWin.Controls;

/// <summary>
/// Portada cargada a través de /api/cover/{proveedor}/{ref}, que ya resuelve las
/// cabeceras de la fuente y la caché local. Si no hay imagen quedan las iniciales.
/// Tolera que el GridView recicle la tarjeta: cada carga tiene su versión y su
/// cancelación, así una portada vieja no pisa a la nueva.
/// </summary>
public sealed partial class CoverImage : UserControl
{
    public static readonly DependencyProperty ProviderIdProperty =
        DependencyProperty.Register(nameof(ProviderId), typeof(string), typeof(CoverImage),
            new PropertyMetadata("", OnDatosChanged));

    public static readonly DependencyProperty ReferenciaProperty =
        DependencyProperty.Register(nameof(Referencia), typeof(string), typeof(CoverImage),
            new PropertyMetadata("", OnDatosChanged));

    public static readonly DependencyProperty TituloProperty =
        DependencyProperty.Register(nameof(Titulo), typeof(string), typeof(CoverImage),
            new PropertyMetadata("", OnTituloChanged));

    private CancellationTokenSource? _cts;
    private int _version;

    public CoverImage()
    {
        InitializeComponent();
        Loaded += (_, _) => IniciarCarga();
        Unloaded += (_, _) => Cancelar();
    }

    public string ProviderId
    {
        get => (string)GetValue(ProviderIdProperty);
        set => SetValue(ProviderIdProperty, value);
    }

    public string Referencia
    {
        get => (string)GetValue(ReferenciaProperty);
        set => SetValue(ReferenciaProperty, value);
    }

    public string Titulo
    {
        get => (string)GetValue(TituloProperty);
        set => SetValue(TituloProperty, value);
    }

    private static void OnDatosChanged(DependencyObject d, DependencyPropertyChangedEventArgs e) =>
        ((CoverImage)d).IniciarCarga();

    private static void OnTituloChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        var control = (CoverImage)d;
        control.Iniciales.Text = Proveedores.Iniciales(e.NewValue as string);
    }

    private void Cancelar()
    {
        _cts?.Cancel();
        _cts?.Dispose();
        _cts = null;
    }

    private void IniciarCarga()
    {
        if (!IsLoaded) return;

        var api = App.Api;
        var proveedor = ProviderId;
        var referencia = Referencia;
        if (api is null || string.IsNullOrWhiteSpace(proveedor) || string.IsNullOrWhiteSpace(referencia))
        {
            Imagen.Source = null;
            Imagen.Opacity = 0;
            return;
        }

        Cancelar();
        var version = ++_version;
        var cts = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        _cts = cts;
        _ = CargarAsync(api, proveedor, referencia, version, cts.Token);
    }

    private async Task CargarAsync(Services.RonaApi api, string proveedor, string referencia, int version, CancellationToken ct)
    {
        try
        {
            var bytes = await api.GetCoverAsync(proveedor, referencia, ct);
            if (ct.IsCancellationRequested || version != _version || bytes is null || bytes.Length == 0) return;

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
            if (ct.IsCancellationRequested || version != _version) return;
            Imagen.Source = bitmap;
            Imagen.Opacity = 1;
        }
        catch
        {
            // Sin portada quedan las iniciales sobre el fondo del tema.
        }
    }
}

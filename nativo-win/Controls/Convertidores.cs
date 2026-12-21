using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Data;
using Microsoft.UI.Xaml.Media;

namespace RonaWin.Controls;

/// <summary>Convierte un bool en Visibility para las plantillas XAML clásicas.</summary>
public sealed class BoolAVisibilidad : IValueConverter
{
    public object Convert(object value, Type targetType, object parameter, string language) =>
        value is true ? Visibility.Visible : Visibility.Collapsed;

    public object ConvertBack(object value, Type targetType, object parameter, string language) =>
        value is Visibility.Visible;
}

/// <summary>
/// Color del estado de una descarga: verde al terminar, rojo si falla, gris en
/// pausa o cancelada y naranja mientras está en cola o bajando.
/// </summary>
public sealed class EstadoDescargaABrush : IValueConverter
{
    private static readonly SolidColorBrush Acento = new(Windows.UI.Color.FromArgb(255, 0xFF, 0x8A, 0x4A));
    private static readonly SolidColorBrush Exito = new(Windows.UI.Color.FromArgb(255, 0x5E, 0xD3, 0x9B));
    private static readonly SolidColorBrush Error = new(Windows.UI.Color.FromArgb(255, 0xFF, 0x7A, 0x7A));
    private static readonly SolidColorBrush Gris = new(Windows.UI.Color.FromArgb(255, 0xB5, 0xA7, 0xBD));

    public object Convert(object value, Type targetType, object parameter, string language) => (value as string) switch
    {
        "complete" => Exito,
        "failed" => Error,
        "paused" or "cancelled" => Gris,
        _ => Acento,
    };

    public object ConvertBack(object value, Type targetType, object parameter, string language) =>
        throw new NotSupportedException();
}

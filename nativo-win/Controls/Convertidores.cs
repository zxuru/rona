using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Data;

namespace RonaWin.Controls;

/// <summary>Convierte un bool en Visibility para las plantillas XAML clásicas.</summary>
public sealed class BoolAVisibilidad : IValueConverter
{
    public object Convert(object value, Type targetType, object parameter, string language) =>
        value is true ? Visibility.Visible : Visibility.Collapsed;

    public object ConvertBack(object value, Type targetType, object parameter, string language) =>
        value is Visibility.Visible;
}

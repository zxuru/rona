using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace RonaWin.Controls;

/// <summary>
/// Controles de reproducción sin el botón «Transmitir en dispositivo» que
/// Windows añade siempre al reproductor. Ese botón inicia la transmisión
/// nativa (PlayTo); en Windows 11 la conexión o desconexión puede tumbar la
/// app dentro de MediaPlayer/PlayToManager. RoNa aún no ofrece transmisión a
/// la TV desde este cliente, así que se oculta el botón en vez de dejar una
/// acción que cierra la app.
/// </summary>
public sealed class ControlesReproductor : MediaTransportControls
{
    public ControlesReproductor()
    {
        Loaded += (_, _) => OcultarBotonTransmitir();
    }

    protected override void OnApplyTemplate()
    {
        base.OnApplyTemplate();
        OcultarBotonTransmitir();
    }

    private void OcultarBotonTransmitir()
    {
        var boton = GetTemplateChild("CastButton") as Control ?? BuscarPorNombre(this, "CastButton");
        if (boton is null) return;

        // No basta con ocultarlo: los controles de Windows lo vuelven a mostrar
        // al cargar la fuente. Se saca también de la barra de mandos.
        if (boton is ICommandBarElement elemento &&
            GetTemplateChild("MediaControlsCommandBar") is CommandBar barra)
        {
            if (barra.PrimaryCommands.Contains(elemento)) barra.PrimaryCommands.Remove(elemento);
            if (barra.SecondaryCommands.Contains(elemento)) barra.SecondaryCommands.Remove(elemento);
        }
        boton.Visibility = Visibility.Collapsed;
        boton.IsEnabled = false;
        boton.IsHitTestVisible = false;
    }

    private static Control? BuscarPorNombre(DependencyObject raiz, string nombre)
    {
        var total = VisualTreeHelper.GetChildrenCount(raiz);
        for (var i = 0; i < total; i++)
        {
            var hijo = VisualTreeHelper.GetChild(raiz, i);
            if (hijo is Control control && control.Name == nombre) return control;
            if (BuscarPorNombre(hijo, nombre) is { } encontrado) return encontrado;
        }
        return null;
    }
}

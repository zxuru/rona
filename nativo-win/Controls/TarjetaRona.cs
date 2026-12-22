using System.Runtime.CompilerServices;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;

namespace RonaWin.Controls;

/// <summary>
/// Tarjeta interactiva de RoNa: el aspecto vive en su plantilla (App.xaml) y aquÃ­
/// solo se decide el estado (normal, hover, pulsado) y se dibuja el botÃ³n de play
/// cuando la tarjeta lo pide. El clic lo sigue gestionando el GridViewItem de
/// siempre, asÃ­ que ItemClick y la navegaciÃ³n por teclado no cambian.
/// </summary>
public sealed class TarjetaRona : ContentControl
{
    public static readonly DependencyProperty MostrarPlayProperty = DependencyProperty.Register(
        nameof(MostrarPlay), typeof(bool), typeof(TarjetaRona), new PropertyMetadata(false, OnMostrarPlayChanged));

    public static readonly DependencyProperty MargenPlayProperty = DependencyProperty.Register(
        nameof(MargenPlay), typeof(Thickness), typeof(TarjetaRona), new PropertyMetadata(new Thickness(0, 0, 14, 0)));

    /// <summary>
    /// Se pone en un GridView (controls:TarjetaRona.Vigilar="True") para que las
    /// tarjetas reciban el estado pulsado y el de foco de teclado. El GridViewItem
    /// captura el puntero al pulsar, por eso estos dos estados se escuchan desde
    /// el propio GridView y no desde la tarjeta.
    /// </summary>
    public static readonly DependencyProperty VigilarProperty = DependencyProperty.RegisterAttached(
        "Vigilar", typeof(bool), typeof(TarjetaRona), new PropertyMetadata(false, OnVigilarChanged));

    private static readonly ConditionalWeakTable<GridView, TarjetaRona> Pulsadas = new();
    private static readonly ConditionalWeakTable<GridView, TarjetaRona> ConFoco = new();

    private FrameworkElement? _playHost;
    private bool _encima;
    private bool _pulsado;
    private bool _foco;
    private string _estado = "Normal";

    public TarjetaRona()
    {
        IsTabStop = false;
    }

    public bool MostrarPlay
    {
        get => (bool)GetValue(MostrarPlayProperty);
        set => SetValue(MostrarPlayProperty, value);
    }

    public Thickness MargenPlay
    {
        get => (Thickness)GetValue(MargenPlayProperty);
        set => SetValue(MargenPlayProperty, value);
    }

    public static bool GetVigilar(DependencyObject obj) => (bool)obj.GetValue(VigilarProperty);

    public static void SetVigilar(DependencyObject obj, bool value) => obj.SetValue(VigilarProperty, value);

    private bool Pulsada
    {
        set
        {
            if (_pulsado == value) return;
            _pulsado = value;
            AplicarEstado(true);
        }
    }

    private bool TieneFoco
    {
        set
        {
            if (_foco == value) return;
            _foco = value;
            AplicarEstado(true);
        }
    }

    protected override void OnApplyTemplate()
    {
        base.OnApplyTemplate();
        _playHost = GetTemplateChild("PlayHost") as FrameworkElement;
        ActualizarPlay();
        _estado = "";
        AplicarEstado(false);
    }

    protected override void OnPointerEntered(PointerRoutedEventArgs e)
    {
        base.OnPointerEntered(e);
        _encima = true;
        AplicarEstado(true);
    }

    protected override void OnPointerExited(PointerRoutedEventArgs e)
    {
        base.OnPointerExited(e);
        _encima = false;
        _pulsado = false;
        AplicarEstado(true);
    }

    private static void OnMostrarPlayChanged(DependencyObject d, DependencyPropertyChangedEventArgs e) =>
        ((TarjetaRona)d).ActualizarPlay();

    private void ActualizarPlay()
    {
        if (_playHost is not null) _playHost.Visibility = MostrarPlay ? Visibility.Visible : Visibility.Collapsed;
    }

    private void AplicarEstado(bool usarTransicion)
    {
        var estado = _pulsado ? "Pulsado" : (_encima || _foco ? "Hover" : "Normal");
        if (estado == _estado) return;
        _estado = estado;
        VisualStateManager.GoToState(this, estado, usarTransicion);
    }

    private void TerminarPulsacion(bool sigueDentro)
    {
        _pulsado = false;
        _encima = sigueDentro;
        AplicarEstado(true);
    }

    // --- Pulsado y foco, vigilados desde el GridView que contiene las tarjetas ---

    private static void OnVigilarChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not GridView grid || !(bool)e.NewValue) return;

        grid.AddHandler(UIElement.PointerPressedEvent, new PointerEventHandler(Grid_PointerPressed), true);
        grid.AddHandler(UIElement.PointerReleasedEvent, new PointerEventHandler(Grid_PointerReleased), true);
        grid.AddHandler(UIElement.PointerCanceledEvent, new PointerEventHandler(Grid_PointerCancelado), true);
        grid.AddHandler(UIElement.PointerCaptureLostEvent, new PointerEventHandler(Grid_PointerCancelado), true);
        grid.GotFocus += Grid_GotFocus;
        grid.LostFocus += Grid_LostFocus;
        grid.Unloaded += (_, _) =>
        {
            Pulsadas.Remove(grid);
            ConFoco.Remove(grid);
        };
    }

    private static void Grid_PointerPressed(object sender, PointerRoutedEventArgs e)
    {
        if (sender is not GridView grid) return;
        if (!e.GetCurrentPoint(null).Properties.IsLeftButtonPressed) return;

        var tarjeta = BuscarTarjeta(e.OriginalSource as DependencyObject, grid);
        if (tarjeta is null) return;

        // Los botones que viven dentro de una tarjeta (quitar de la lista, descargar,
        // etc.) tienen su propio estado; la tarjeta no debe quedarse pulsada.
        if (SobreUnBoton(e.OriginalSource as DependencyObject, tarjeta)) return;

        if (Pulsadas.TryGetValue(grid, out var anterior) && !ReferenceEquals(anterior, tarjeta))
            anterior.Pulsada = false;
        Pulsadas.AddOrUpdate(grid, tarjeta);
        tarjeta.Pulsada = true;
    }

    private static void Grid_PointerReleased(object sender, PointerRoutedEventArgs e) =>
        Soltar(sender, e, true);

    private static void Grid_PointerCancelado(object sender, PointerRoutedEventArgs e) =>
        Soltar(sender, e, false);

    private static void Soltar(object sender, PointerRoutedEventArgs e, bool esSuelte)
    {
        if (sender is not GridView grid || !Pulsadas.TryGetValue(grid, out var tarjeta)) return;
        Pulsadas.Remove(grid);

        var dentro = false;
        if (esSuelte)
        {
            var p = e.GetCurrentPoint(tarjeta).Position;
            dentro = p.X >= 0 && p.Y >= 0 && p.X <= tarjeta.ActualWidth && p.Y <= tarjeta.ActualHeight;
        }
        tarjeta.TerminarPulsacion(dentro);
    }

    private static void Grid_GotFocus(object sender, RoutedEventArgs e)
    {
        if (sender is not GridView grid) return;
        var tarjeta = BuscarTarjeta(e.OriginalSource as DependencyObject, grid);
        if (tarjeta is null) return;

        if (ConFoco.TryGetValue(grid, out var anterior) && !ReferenceEquals(anterior, tarjeta))
            anterior.TieneFoco = false;
        ConFoco.AddOrUpdate(grid, tarjeta);
        tarjeta.TieneFoco = true;
    }

    private static void Grid_LostFocus(object sender, RoutedEventArgs e)
    {
        if (sender is not GridView grid) return;
        if (!ConFoco.TryGetValue(grid, out var tarjeta)) return;
        tarjeta.TieneFoco = false;
        ConFoco.Remove(grid);
    }

    private static bool SobreUnBoton(DependencyObject? origen, DependencyObject limite)
    {
        var actual = origen;
        while (actual is not null && !ReferenceEquals(actual, limite))
        {
            if (actual is ButtonBase) return true;
            actual = VisualTreeHelper.GetParent(actual);
        }
        return false;
    }

    private static TarjetaRona? BuscarTarjeta(DependencyObject? origen, DependencyObject limite)
    {
        var actual = origen;
        while (actual is not null && !ReferenceEquals(actual, limite))
        {
            if (actual is TarjetaRona tarjeta) return tarjeta;
            if (actual is GridViewItem) return PrimeraTarjeta(actual);
            actual = VisualTreeHelper.GetParent(actual);
        }
        return null;
    }

    private static TarjetaRona? PrimeraTarjeta(DependencyObject raiz)
    {
        var total = VisualTreeHelper.GetChildrenCount(raiz);
        for (var i = 0; i < total; i++)
        {
            var hijo = VisualTreeHelper.GetChild(raiz, i);
            if (hijo is TarjetaRona tarjeta) return tarjeta;
            var encontrada = PrimeraTarjeta(hijo);
            if (encontrada is not null) return encontrada;
        }
        return null;
    }
}


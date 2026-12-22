using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Runtime.CompilerServices;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;
using RonaWin.Services;

namespace RonaWin.Views;

public sealed partial class SettingsPage : Page
{
    private bool _cargandoDatos;
    private bool _cargado;
    private bool _bloqueado;
    private bool _cargandoReproductor;
    private readonly ObservableCollection<ProveedorAjuste> _proveedores = [];
    private readonly List<ProveedorAjuste> _activos = [];
    private readonly List<ProveedorAjuste> _rechazados = [];

    // Orden manual con el que se trabaja: ids guardados + los activos que falten.
    private List<string> _prioridad = [];
    private List<string> _ultimaPrioridad = [];
    private HashSet<string> _ultimosDesactivados = new(StringComparer.OrdinalIgnoreCase);
    private bool _ultimoAutomatico = true;
    private bool _automaticoMostrado = true;

    private bool _comprobandoActualizacion;
    private bool _descargandoActualizacion;
    private ActualizacionDisponible? _actualizacion;

    public SettingsPage()
    {
        InitializeComponent();
        NavigationCacheMode = NavigationCacheMode.Required;
        ListaProveedores.ItemsSource = _proveedores;
        VersionActualTexto.Text = $"RoNa para Windows · versión {Actualizaciones.VersionActual}";
        AcercaDeTexto.Text = $"Cliente nativo WinUI 3 · versión {Actualizaciones.VersionActual} · mismo servidor y mismo progreso que el cliente de Linux.";
    }

    protected override async void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        Aviso.IsOpen = false;
        CargarPreferenciasReproductor();
        if (!_cargado)
        {
            CargandoPanel.Visibility = Visibility.Visible;
            Formulario.Visibility = Visibility.Collapsed;
        }
        await CargarAsync();
        if (!_descargandoActualizacion) _ = ComprobarActualizacionAsync(forzar: false);
    }

    private async Task CargarAsync()
    {
        var api = App.Api;
        if (api is null) return;
        _cargandoDatos = true;
        EstadoGuardado.Text = "";
        try
        {
            var ajustes = await api.GetSettingsAsync();
            IdiomaCombo.SelectedIndex = ajustes.Language == "en" ? 1 : 0;
            TemaCombo.SelectedIndex = ajustes.Theme switch { "light" => 1, "system" => 2, _ => 0 };
            VelocidadSwitch.IsOn = ajustes.AutoSpeedPriority;
            _bloqueado = ajustes.Locked;

            _ultimoAutomatico = ajustes.AutoSpeedPriority;
            _ultimosDesactivados = new HashSet<string>(ajustes.DisabledProviders ?? [], StringComparer.OrdinalIgnoreCase);
            _ultimaPrioridad = [.. (ajustes.ProviderPriority ?? [])];

            var todos = ajustes.Providers ?? [];
            var activosServidor = todos.Where(p => p.Status == "active").ToList();
            var prioridad = new List<string>(_ultimaPrioridad);
            foreach (var p in activosServidor)
            {
                if (!prioridad.Contains(p.Id, StringComparer.OrdinalIgnoreCase)) prioridad.Add(p.Id);
            }
            _prioridad = prioridad;

            var velocidades = (ajustes.ProviderSpeeds ?? [])
                .GroupBy(v => v.Id, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

            _activos.Clear();
            _rechazados.Clear();

            foreach (var p in activosServidor)
            {
                var apagado = _ultimosDesactivados.Contains(p.Id);
                velocidades.TryGetValue(p.Id, out var velocidad);
                _activos.Add(new ProveedorAjuste
                {
                    Id = p.Id,
                    Nombre = string.IsNullOrWhiteSpace(p.Name) ? Proveedores.Nombre(p.Id) : p.Name,
                    Detalle = DetalleDe(p, velocidad),
                    VelocidadMs = velocidad is null ? null : velocidad.MediaMs ?? velocidad.ApiMs,
                    Activo = !apagado,
                    Rechazado = false,
                });
            }

            foreach (var p in todos.Where(p => p.Status != "active"))
            {
                _rechazados.Add(new ProveedorAjuste
                {
                    Id = p.Id,
                    Nombre = string.IsNullOrWhiteSpace(p.Name) ? p.Id : p.Name,
                    Detalle = $"No cargó: {p.Reason ?? p.LastError ?? "motivo desconocido"}",
                    Activo = false,
                    Rechazado = true,
                    SePuedeCambiar = false,
                });
            }

            _cargado = true;
            RefrescarLista();
            Formulario.Visibility = Visibility.Visible;
            CargandoPanel.Visibility = Visibility.Collapsed;
            SinProveedoresTexto.Visibility = _proveedores.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            EstadoGuardado.Text = "Sin cambios pendientes";
        }
        catch (Exception ex)
        {
            if (!_cargado)
            {
                Aviso.Title = "No se pudieron leer los ajustes";
                Aviso.Message = ex.Message;
                Aviso.Severity = InfoBarSeverity.Error;
                Aviso.IsOpen = true;
            }
        }
        finally
        {
            _cargandoDatos = false;
            if (_cargado) CargandoPanel.Visibility = Visibility.Collapsed;
        }
    }

    private static string DetalleDe(ProviderSummaryDto p, ProviderSpeedDto? velocidad)
    {
        // Los avisos de compatibilidad del manifiesto («el manifiesto declara
        // `media`, un campo retirado») son para quien escribe plugins, no para
        // quien solo quiere ver anime: aquí solo se enseña si falló de verdad.
        var partes = new List<string>(2);
        if (!string.IsNullOrWhiteSpace(p.LastError)) partes.Add($"Último error: {p.LastError}");
        var ms = velocidad?.MediaMs ?? velocidad?.ApiMs;
        if (ms is > 0) partes.Add($"Responde en ~{ms.Value / 1000.0:0.0} s.");
        if (partes.Count == 0) partes.Add("Disponible para búsqueda y reproducción.");
        return string.Join("  ", partes);
    }

    private int IndicePrioridad(ProveedorAjuste p)
    {
        var i = _prioridad.FindIndex(id => string.Equals(id, p.Id, StringComparison.OrdinalIgnoreCase));
        return i >= 0 ? i : 1000 + _activos.IndexOf(p);
    }

    /// <summary>
    /// Pinta la lista en el orden efectivo: por velocidad medida si la prioridad
    /// es automática, o por el orden manual guardado. Los proveedores rechazados
    /// van al final, solo para explicar por qué no están disponibles.
    /// </summary>
    private void RefrescarLista()
    {
        var antes = _cargandoDatos;
        _cargandoDatos = true;
        try
        {
            var automatico = VelocidadSwitch.IsOn;
            var ordenados = automatico
                ? _activos.OrderBy(p => p.VelocidadMs ?? int.MaxValue).ThenBy(IndicePrioridad).ToList()
                : _activos.OrderBy(IndicePrioridad).ToList();

            for (var i = 0; i < ordenados.Count; i++)
            {
                var p = ordenados[i];
                p.MostrarOrden = !automatico && !_bloqueado;
                p.SePuedeCambiar = !_bloqueado;
                p.PuedeSubir = !automatico && !_bloqueado && i > 0;
                p.PuedeBajar = !automatico && !_bloqueado && i < ordenados.Count - 1;
            }
            foreach (var r in _rechazados)
            {
                r.MostrarOrden = false;
                r.PuedeSubir = false;
                r.PuedeBajar = false;
            }

            _proveedores.Clear();
            foreach (var p in ordenados) _proveedores.Add(p);
            foreach (var r in _rechazados) _proveedores.Add(r);
            _automaticoMostrado = automatico;
            SinProveedoresTexto.Visibility = _proveedores.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            ActualizarResumen();
        }
        finally
        {
            _cargandoDatos = antes;
        }
    }

    private void ActualizarResumen()
    {
        var total = _activos.Count;
        var encendidos = _activos.Count(p => p.Activo);
        ResumenProveedores.Text = total == 0
            ? ""
            : encendidos == 0
                ? "Ningún proveedor activo: no habrá resultados hasta que enciendas al menos uno."
                : $"Se usarán {encendidos} de {total} proveedores.";
    }

    private void Opcion_Changed(object sender, object e)
    {
        if (_cargandoDatos || !_cargado) return;
        EstadoGuardado.Text = "Cambios sin guardar";
    }

    private void Velocidad_Toggled(object sender, RoutedEventArgs e)
    {
        if (_cargandoDatos || !_cargado) return;
        // El evento también llega tarde al pintar la pantalla; solo cuenta si el
        // valor cambió de verdad respecto al que se está mostrando.
        if (VelocidadSwitch.IsOn == _automaticoMostrado) return;
        RefrescarLista();
        EstadoGuardado.Text = "Cambios sin guardar";
    }

    private void Proveedor_Toggled(object sender, RoutedEventArgs e)
    {
        if (_cargandoDatos || !_cargado) return;
        if (sender is not ToggleSwitch ts || ts.DataContext is not ProveedorAjuste p || p.Rechazado) return;
        if (p.Activo == ts.IsOn) return;
        p.Activo = ts.IsOn;
        ActualizarResumen();
        EstadoGuardado.Text = "Cambios sin guardar";
    }

    private void ProveedorSubir_Click(object sender, RoutedEventArgs e) => MoverProveedor(sender, -1);

    private void ProveedorBajar_Click(object sender, RoutedEventArgs e) => MoverProveedor(sender, 1);

    private void MoverProveedor(object sender, int direccion)
    {
        if (_cargandoDatos || !_cargado || _bloqueado) return;
        if (sender is not FrameworkElement { Tag: string id }) return;

        var orden = _activos.OrderBy(IndicePrioridad).ToList();
        var pos = orden.FindIndex(p => string.Equals(p.Id, id, StringComparison.OrdinalIgnoreCase));
        var destino = pos + direccion;
        if (pos < 0 || destino < 0 || destino >= orden.Count) return;

        (orden[pos], orden[destino]) = (orden[destino], orden[pos]);

        // Los ids guardados de proveedores que hoy no cargan no se pierden.
        var nueva = orden.Select(p => p.Id).ToList();
        foreach (var guardado in _prioridad)
        {
            if (!nueva.Contains(guardado, StringComparer.OrdinalIgnoreCase)) nueva.Add(guardado);
        }
        _prioridad = nueva;
        RefrescarLista();
        EstadoGuardado.Text = "Cambios sin guardar";
    }

    // --- Preferencias del reproductor (locales, se guardan al instante) ---

    private void CargarPreferenciasReproductor()
    {
        _cargandoReproductor = true;
        try
        {
            var prefs = PreferenciasReproductor.Leer();
            AutoReproductorSwitch.IsOn = prefs.AutoReproduccion;
            SaltarAutoSwitch.IsOn = prefs.SaltarAutomatico;
            ConsultarAniSkipSwitch.IsOn = prefs.ConsultarAniSkip;
            MargenSaltoCombo.SelectedIndex = SaltosReproductor.MargenValido(prefs.MargenSalto);
            EstadoReproductor.Text = "Estas preferencias se guardan al instante en este equipo.";
        }
        finally
        {
            _cargandoReproductor = false;
        }
    }

    private void AutoReproductor_Toggled(object sender, RoutedEventArgs e)
    {
        if (_cargandoReproductor) return;
        PreferenciasReproductor.Guardar(a => a.AutoReproduccion = AutoReproductorSwitch.IsOn);
        EstadoReproductor.Text = AutoReproductorSwitch.IsOn
            ? "Siguiente episodio automático activado."
            : "Siguiente episodio automático desactivado: al terminar se queda la tarjeta con «Reproducir ahora».";
    }

    private void SaltarAuto_Toggled(object sender, RoutedEventArgs e)
    {
        if (_cargandoReproductor) return;
        PreferenciasReproductor.Guardar(a => a.SaltarAutomatico = SaltarAutoSwitch.IsOn);
        EstadoReproductor.Text = SaltarAutoSwitch.IsOn
            ? "Los openings, endings y resúmenes se saltarán solos una vez por intervalo."
            : "El salto automático está apagado: el botón «Saltar opening» seguirá apareciendo cuando toque.";
    }

    private void ConsultarAniSkip_Toggled(object sender, RoutedEventArgs e)
    {
        if (_cargandoReproductor) return;
        PreferenciasReproductor.Guardar(a => a.ConsultarAniSkip = ConsultarAniSkipSwitch.IsOn);
        EstadoReproductor.Text = ConsultarAniSkipSwitch.IsOn
            ? "Se consultará AniSkip al reproducir episodios numerados."
            : "AniSkip desactivado: no se hará ninguna petición ni aparecerá el botón de saltar.";
    }

    private void MargenSalto_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_cargandoReproductor) return;
        var margen = Math.Clamp(MargenSaltoCombo.SelectedIndex, 0, SaltosReproductor.MargenMaximoS);
        PreferenciasReproductor.Guardar(a => a.MargenSalto = margen);
        EstadoReproductor.Text = margen == 0
            ? "El salto dejará la reproducción justo al terminar el intervalo."
            : $"El salto dejará la reproducción {margen} s antes del final del intervalo.";
    }

    private async void BotonGuardar_Click(object sender, RoutedEventArgs e)
    {
        var api = App.Api;
        if (api is null) return;
        BotonGuardar.IsEnabled = false;
        Aviso.IsOpen = false;
        try
        {
            var desactivados = _activos
                .Where(p => !p.Activo)
                .Select(p => p.Id)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            var prioridad = _prioridad.ToList();
            var automatico = VelocidadSwitch.IsOn;

            var cambios = new Dictionary<string, object?>
            {
                ["language"] = IdiomaCombo.SelectedIndex == 1 ? "en" : "es",
                ["theme"] = TemaCombo.SelectedIndex switch { 1 => "light", 2 => "system", _ => "dark" },
                ["autoSpeedPriority"] = automatico,
                ["disabledProviders"] = desactivados,
                ["providerPriority"] = prioridad,
            };

            var proveedoresCambiaron =
                !_ultimosDesactivados.SetEquals(desactivados) ||
                !prioridad.SequenceEqual(_ultimaPrioridad, StringComparer.OrdinalIgnoreCase) ||
                automatico != _ultimoAutomatico;

            await api.PatchSettingsAsync(cambios);

            // Si cambió qué proveedores se usan, Buscar e Inicio dejan de enseñar
            // los resultados viejos (por ejemplo, Cuevana3 recién apagado).
            if (proveedoresCambiaron) App.NotificarCambioProveedores();

            await CargarAsync();

            Aviso.Title = "Ajustes guardados";
            Aviso.Message = proveedoresCambiaron
                ? "El servidor confirmó los cambios. Los proveedores apagados ya no se usan al buscar ni en Inicio."
                : "El servidor confirmó los cambios y ya valen para todos tus clientes.";
            Aviso.Severity = InfoBarSeverity.Success;
            Aviso.IsOpen = true;
            EstadoGuardado.Text = "Todo guardado";
        }
        catch (Exception ex)
        {
            Aviso.Title = "No se pudieron guardar los ajustes";
            Aviso.Message = ex.Message;
            Aviso.Severity = InfoBarSeverity.Error;
            Aviso.IsOpen = true;
        }
        finally
        {
            BotonGuardar.IsEnabled = true;
        }
    }

    /// <summary>
    /// Mira la última release de GitHub y deja la tarjeta lista: si hay una versión
    /// nueva, el mismo botón pasa a "Actualizar a X". Un fallo de red no rompe nada;
    /// solo se explica y se ofrece Reintentar.
    /// </summary>
    private async Task ComprobarActualizacionAsync(bool forzar)
    {
        if (_comprobandoActualizacion || _descargandoActualizacion) return;
        _comprobandoActualizacion = true;
        _actualizacion = null;
        ProgresoActualizacion.Visibility = Visibility.Collapsed;
        DetalleActualizacion.Visibility = Visibility.Collapsed;
        EstadoActualizacion.Text = "Comprobando si hay actualizaciones…";
        BotonActualizar.Content = "Comprobando…";
        BotonActualizar.IsEnabled = false;
        try
        {
            var resultado = await Actualizaciones.ComprobarAsync(forzar);
            if (resultado.Descarga is { } nueva)
            {
                _actualizacion = nueva;
                EstadoActualizacion.Text = $"Hay una versión nueva: RoNa {nueva.Version}. Tienes instalada la {Actualizaciones.VersionActual}.";
                BotonActualizar.Content = $"Actualizar a {nueva.Version}";
                DetalleActualizacion.Text = "Al pulsar se descarga el autoextraible oficial desde GitHub, se comprueba su SHA-256 y RoNa se reinicia para instalar la versión nueva.";
                DetalleActualizacion.Visibility = Visibility.Visible;
                BotonActualizar.IsEnabled = true;
            }
            else if (resultado.Error is { } error)
            {
                EstadoActualizacion.Text = error;
                BotonActualizar.Content = "Reintentar";
                BotonActualizar.IsEnabled = true;
            }
            else
            {
                EstadoActualizacion.Text = $"Tienes la última versión ({Actualizaciones.VersionActual}).";
                BotonActualizar.Content = "Buscar de nuevo";
                BotonActualizar.IsEnabled = true;
            }
        }
        catch (Exception ex)
        {
            EstadoActualizacion.Text = "No se pudo comprobar si hay actualizaciones.";
            DetalleActualizacion.Text = ex.Message;
            DetalleActualizacion.Visibility = Visibility.Visible;
            BotonActualizar.Content = "Reintentar";
            BotonActualizar.IsEnabled = true;
        }
        finally
        {
            _comprobandoActualizacion = false;
        }
    }

    private async void BotonActualizar_Click(object sender, RoutedEventArgs e)
    {
        if (_descargandoActualizacion || _comprobandoActualizacion) return;
        if (_actualizacion is null)
        {
            await ComprobarActualizacionAsync(forzar: true);
            return;
        }
        if (EstadoGuardado.Text == "Cambios sin guardar")
        {
            EstadoActualizacion.Text = "Guarda primero los cambios de esta pantalla; después podrás actualizar sin perderlos.";
            return;
        }
        await DescargarEInstalarAsync(_actualizacion);
    }

    private async Task DescargarEInstalarAsync(ActualizacionDisponible actualizacion)
    {
        _descargandoActualizacion = true;
        BotonActualizar.IsEnabled = false;
        ProgresoActualizacion.Value = 0;
        ProgresoActualizacion.Visibility = Visibility.Visible;
        DetalleActualizacion.Visibility = Visibility.Collapsed;
        EstadoActualizacion.Text = "Conectando con GitHub…";
        BotonActualizar.Content = "Descargando… 0 %";

        void PintarProgreso(double fraccion)
        {
            ProgresoActualizacion.Value = fraccion;
            BotonActualizar.Content = fraccion >= 1 ? "Comprobando el archivo…" : $"Descargando… {fraccion * 100:0} %";
            EstadoActualizacion.Text = $"Descargando RoNa {actualizacion.Version} desde GitHub…";
        }

        var progreso = new Progress<double>(fraccion => DispatcherQueue.TryEnqueue(() => PintarProgreso(fraccion)));

        try
        {
            var ruta = await Actualizaciones.DescargarYVerificarAsync(actualizacion, progreso);
            ProgresoActualizacion.Value = 1;
            EstadoActualizacion.Text = $"Descarga verificada. Reiniciando RoNa para instalar la {actualizacion.Version}…";
            BotonActualizar.Content = "Reiniciando…";
            await Task.Delay(700);
            Actualizaciones.InstalarYReiniciar(ruta);
            App.Shell?.Close();
            Application.Current.Exit();
        }
        catch (Exception ex)
        {
            ProgresoActualizacion.Visibility = Visibility.Collapsed;
            EstadoActualizacion.Text = "No se pudo actualizar. No se instaló nada.";
            DetalleActualizacion.Text = ex.Message;
            DetalleActualizacion.Visibility = Visibility.Visible;
            BotonActualizar.Content = "Reintentar descarga";
            BotonActualizar.IsEnabled = true;
            _descargandoActualizacion = false;
        }
    }
}

public sealed class ProveedorAjuste : INotifyPropertyChanged
{
    private bool _activo;
    private bool _mostrarOrden;
    private bool _puedeSubir;
    private bool _puedeBajar;
    private bool _sePuedeCambiar = true;

    public string Id { get; set; } = "";
    public string Nombre { get; set; } = "";
    public string Detalle { get; set; } = "";
    public bool Rechazado { get; set; }
    public int? VelocidadMs { get; set; }

    public bool Activo
    {
        get => _activo;
        set { if (_activo == value) return; _activo = value; Raise(); }
    }

    public bool MostrarOrden
    {
        get => _mostrarOrden;
        set { if (_mostrarOrden == value) return; _mostrarOrden = value; Raise(); }
    }

    public bool PuedeSubir
    {
        get => _puedeSubir;
        set { if (_puedeSubir == value) return; _puedeSubir = value; Raise(); }
    }

    public bool PuedeBajar
    {
        get => _puedeBajar;
        set { if (_puedeBajar == value) return; _puedeBajar = value; Raise(); }
    }

    public bool SePuedeCambiar
    {
        get => _sePuedeCambiar;
        set { if (_sePuedeCambiar == value) return; _sePuedeCambiar = value; Raise(); }
    }

    public event PropertyChangedEventHandler? PropertyChanged;

    private void Raise([CallerMemberName] string? propiedad = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propiedad));
}

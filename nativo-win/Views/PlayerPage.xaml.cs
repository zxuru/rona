using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Navigation;
using RonaWin.Models;
using RonaWin.Services;
using Windows.Media.Core;
using Windows.Media.Playback;
using Windows.Media.Streaming.Adaptive;

namespace RonaWin.Views;

public sealed partial class PlayerPage : Page
{
    private readonly MediaPlayer _mp = new();
    private readonly DispatcherTimer _latido = new() { Interval = TimeSpan.FromSeconds(5) };
    private readonly DispatcherTimer _espera = new() { Interval = TimeSpan.FromSeconds(15) };
    private readonly DispatcherTimer _ocultarBarra = new() { Interval = TimeSpan.FromSeconds(2) };
    private readonly DispatcherTimer _vigilancia = new() { Interval = TimeSpan.FromSeconds(1) };
    private readonly DispatcherTimer _cuentaAtras = new() { Interval = TimeSpan.FromSeconds(1) };

    /// <summary>Segundos sin avanzar mientras el reproductor dice que reproduce.</summary>
    private const int SegundosParaSaltar = 7;
    /// <summary>Duración de un segmento HLS; se salta al siguiente tramo.</summary>
    private const double SaltoDeTramo = 10.5;
    /// <summary>Lo que se espera antes de pasar solo al episodio siguiente.</summary>
    private const int SegundosDelSiguiente = 8;

    private PlayerArgs? _args;
    private List<StreamSource> _fuentes = [];
    private readonly HashSet<int> _probadas = [];
    private CancellationTokenSource? _cts;
    private long _watchId;
    private double _inicioPendiente;
    private bool _inicioAplicado;
    private bool _abierto;
    private bool _saliendo;
    private bool _creandoFuentes;
    private bool _guardando;
    private int _indiceActual = -1;
    private int _generacion;
    private int _operacionesMedia;
    private bool _disponerDiferido;
    /// <summary>Puente local para reproducir una descarga (MediaPlayer no manda la cookie de sesión).</summary>
    private PuenteDescargas? _puente;

    private bool _cursorSobreBarra;
    private double _ultimaPosVigilada = -1;
    private int _ticksSinAvance;
    private int _segundosAvanzando;
    private int _saltosSeguidos;
    private bool _saltando;

    // --- Saltos de opening/ending/resumen ---
    private List<SkipInterval> _intervalos = [];
    private readonly HashSet<string> _saltados = new(StringComparer.Ordinal);
    private SkipInterval? _intervaloVisible;
    private string? _claveIntervaloVisible;
    private string? _saltadoClave;
    private bool _saltosPedidos;
    private int _generacionSaltos;
    private bool _saltarAuto;
    private int _margenSalto;
    private bool _consultarAniSkip = true;

    // --- Fin de episodio y paso al siguiente ---
    private bool _autoplay = true;
    private Episode? _siguienteEpisodio;
    private bool _siguienteListo;
    private bool _falloSiguiente;
    private int _generacionSiguiente;
    private bool _finDeEpisodio;
    private bool _avanzando;
    private bool _cuentaEnCurso;
    private bool _cuentaCancelada;
    private int _segundosCuentaAtras;

    public PlayerPage()
    {
        InitializeComponent();
        // Sin AutoPlay: al abrir una fuente hay que aplicar antes la posición
        // guardada. Si se reproducía mientras se saltaba, Media Foundation se
        // quedaba en ese fotograma con estado "reproduciendo" y la posición quieta.
        _mp.AutoPlay = false;
        _mp.MediaOpened += Mp_MediaOpened;
        _mp.MediaFailed += Mp_MediaFailed;
        _mp.MediaEnded += Mp_MediaEnded;
        _mp.PlaybackSession.PlaybackStateChanged += Sesion_PlaybackStateChanged;
        Reproductor.SetMediaPlayer(_mp);
        _latido.Tick += async (_, _) => await GuardarProgresoAsync();
        _espera.Tick += (_, _) =>
        {
            _espera.Stop();
            if (!_abierto && !_saliendo)
                _ = AlFallarAsync("La fuente tardó demasiado", "El servidor no empezó a enviar vídeo a tiempo.");
        };
        _ocultarBarra.Tick += (_, _) =>
        {
            _ocultarBarra.Stop();
            if (DebeOcultarBarra()) BarraSuperior.Visibility = Visibility.Collapsed;
        };
        Escena.PointerMoved += Escena_PointerMoved;
        _vigilancia.Tick += (_, _) => VigilarReproduccion();
        _cuentaAtras.Tick += (_, _) => CuentaAtras_Tick();

        // Atajo S: el mismo salto que el botón naranja de opening/ending/resumen.
        var atajoS = new KeyboardAccelerator { Key = Windows.System.VirtualKey.S };
        atajoS.Invoked += (_, e) =>
        {
            if (BotonSaltar.Visibility != Visibility.Visible) return;
            SaltarIntervaloVisible(automatico: false);
            e.Handled = true;
        };
        KeyboardAccelerators.Add(atajoS);

        // Atajos de teclado del reproductor: F11 alterna y Esc sale de pantalla completa.
        var atajoF11 = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = Windows.System.VirtualKey.F11 };
        atajoF11.Invoked += (_, e) =>
        {
            AlternarPantallaCompleta();
            e.Handled = true;
        };
        KeyboardAccelerators.Add(atajoF11);

        var atajoEsc = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = Windows.System.VirtualKey.Escape };
        atajoEsc.Invoked += (_, e) =>
        {
            if (App.Shell?.PantallaCompleta != true) return;
            App.Shell.ModoPantallaCompleta(false);
            ActualizarBotonPantallaCompleta();
            e.Handled = true;
        };
        KeyboardAccelerators.Add(atajoEsc);
    }

    // --- Pantalla completa ---

    private void AlternarPantallaCompleta()
    {
        App.Shell?.AlternarPantallaCompleta();
        ActualizarBotonPantallaCompleta();
    }

    private void BotonPantallaCompleta_Click(object sender, RoutedEventArgs e) => AlternarPantallaCompleta();

    private void ActualizarBotonPantallaCompleta()
    {
        var activa = App.Shell?.PantallaCompleta == true;
        IconoPantallaCompleta.Glyph = activa ? "\uE73F" : "\uE740";
        TextoPantallaCompleta.Text = activa ? "Salir de pantalla completa" : "Pantalla completa";
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(
            BotonPantallaCompleta,
            activa ? "Salir de pantalla completa" : "Pantalla completa");
        ToolTipService.SetToolTip(
            BotonPantallaCompleta,
            activa ? "Salir de pantalla completa (Esc o F11)" : "Pantalla completa (F11)");
    }

    private bool DebeOcultarBarra()
    {
        if (_saliendo || _cursorSobreBarra) return false;
        if (ErrorPanel.Visibility == Visibility.Visible) return false;
        if (CargandoPanel.Visibility == Visibility.Visible) return false;
        return _mp.PlaybackSession.PlaybackState == MediaPlaybackState.Playing;
    }

    private void MostrarBarra(bool autoOcultar = true)
    {
        BarraSuperior.Visibility = Visibility.Visible;
        _ocultarBarra.Stop();
        if (autoOcultar && DebeOcultarBarra()) _ocultarBarra.Start();
    }

    private void Escena_PointerMoved(object sender, Microsoft.UI.Xaml.Input.PointerRoutedEventArgs e)
    {
        MostrarBarra(autoOcultar: true);
    }

    private void BarraSuperior_PointerEntered(object sender, Microsoft.UI.Xaml.Input.PointerRoutedEventArgs e)
    {
        _cursorSobreBarra = true;
        MostrarBarra(autoOcultar: false);
    }

    private void BarraSuperior_PointerExited(object sender, Microsoft.UI.Xaml.Input.PointerRoutedEventArgs e)
    {
        _cursorSobreBarra = false;
        MostrarBarra(autoOcultar: true);
    }

    protected override void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        if (e.Parameter is not PlayerArgs args) return;
        _args = args;
        _inicioPendiente = args.StartAtS;

        var preferencias = PreferenciasReproductor.Leer();
        _autoplay = preferencias.AutoReproduccion;
        _saltarAuto = preferencias.SaltarAutomatico;
        _margenSalto = preferencias.MargenSalto;
        _consultarAniSkip = preferencias.ConsultarAniSkip;

        ActualizarCabecera(args);
        ActualizarBotonAuto();
        ActualizarBotonPantallaCompleta();
        _ = IniciarAsync();
    }

    private void ActualizarCabecera(PlayerArgs args)
    {
        TituloTexto.Text = args.Titulo;
        if (args.DescargaId > 0)
        {
            var etiqueta = string.IsNullOrWhiteSpace(args.EtiquetaEpisodio) ? "Episodio" : args.EtiquetaEpisodio!;
            SubtituloTexto.Text = $"{etiqueta}  ·  Descargado";
        }
        else
        {
            var numero = args.EpisodioNumero % 1 == 0 ? ((int)args.EpisodioNumero).ToString() : args.EpisodioNumero.ToString("0.##");
            var temporada = args.Temporada is > 0 ? $"T{args.Temporada} · " : "";
            SubtituloTexto.Text = $"{temporada}Episodio {numero}  ·  {Proveedores.Nombre(args.EpisodeRef.ProviderId)}";
        }
    }

    // --- Resolución de fuentes ---

    private void MostrarCargando(string titulo, string detalle)
    {
        ErrorPanel.Visibility = Visibility.Collapsed;
        EstadoCarga.Text = titulo;
        DetalleCarga.Text = detalle;
        CargandoPanel.Visibility = Visibility.Visible;
        _ocultarBarra.Stop();
        BarraSuperior.Visibility = Visibility.Visible;
    }

    private void OcultarCargando() => CargandoPanel.Visibility = Visibility.Collapsed;

    private async Task IniciarAsync(PlayerArgs? argsNuevo = null)
    {
        if (argsNuevo is not null)
        {
            _args = argsNuevo;
            _inicioPendiente = argsNuevo.StartAtS;
            ActualizarCabecera(argsNuevo);
        }
        var api = App.Api;
        var args = _args;
        if (api is null || args is null) return;

        _cts?.Cancel();
        _cts?.Dispose();
        var cts = new CancellationTokenSource();
        _cts = cts;
        var ct = cts.Token;

        // Cada episodio empieza de cero: sin tarjeta de fin, sin cuenta atrás,
        // sin intervalos del capítulo anterior y sin marcas de salto heredadas.
        _espera.Stop();
        _latido.Stop();
        _vigilancia.Stop();
        _cuentaAtras.Stop();
        _cuentaEnCurso = false;
        _cuentaCancelada = false;
        _segundosCuentaAtras = 0;
        _finDeEpisodio = false;
        _siguienteEpisodio = null;
        _siguienteListo = false;
        _falloSiguiente = false;
        _generacionSiguiente++;
        _intervalos = [];
        _saltados.Clear();
        _intervaloVisible = null;
        _claveIntervaloVisible = null;
        _saltadoClave = null;
        _saltosPedidos = false;
        _generacionSaltos++;
        TarjetaFin.Visibility = Visibility.Collapsed;
        BotonSaltar.Visibility = Visibility.Collapsed;

        // «Continuar viendo», el historial y la ficha no saben si el episodio
        // está descargado. Antes de pedir una fuente al proveedor se busca una
        // descarga completa de este mismo episodio y modo; si existe, se
        // reproduce el archivo local.
        var descargaId = args.DescargaId;
        var descargaKind = args.DescargaKind;
        var etiquetaDescarga = args.EtiquetaEpisodio;
        if (descargaId <= 0)
        {
            var local = await DescargasLocales.BuscarCompletaAsync(api, args.EpisodeRef, args.Modo, ct);
            if (ct.IsCancellationRequested) return;
            if (local is not null)
            {
                descargaId = local.Id;
                descargaKind = local.Kind;
                etiquetaDescarga = local.EpisodeLabel;
                if (!string.IsNullOrWhiteSpace(etiquetaDescarga))
                    SubtituloTexto.Text = $"{etiquetaDescarga}  ·  Descargado";
                Registro.Escribe($"Descarga local encontrada: id={descargaId} {local.Kind} {etiquetaDescarga}");
            }
        }

        _fuentes = [];
        _probadas.Clear();
        _indiceActual = -1;
        _saltosSeguidos = 0;
        _abierto = false;
        _inicioAplicado = false;
        _watchId = 0;
        ErrorPanel.Visibility = Visibility.Collapsed;
        if (descargaId > 0)
            MostrarCargando("Abriendo la descarga…", "Leyendo el archivo guardado en tu equipo.");
        else
            MostrarCargando("Buscando fuentes del episodio…", $"Preguntando a {Proveedores.Nombre(args.EpisodeRef.ProviderId)} y preparando el vídeo.");
        Registro.Escribe($"IniciarAsync {args.EpisodeRef.ProviderId}/{args.EpisodeRef.Value} modo={args.Modo} inicio={args.StartAtS} descarga={descargaId}");

        // El registro de visionado, la lista de episodios (para saber cuál sigue)
        // y la resolución van en paralelo. La lista es opcional: si falla, el
        // episodio se ve igual y la tarjeta de fin solo ofrece volver.
        var watchTask = api.IniciarWatchAsync(args.AnimeRef, args.EpisodeRef, args.Modo, args.StartAtS, ct);
        _ = CargarSiguienteAsync(args, ct);
        try
        {
            if (descargaId > 0)
            {
                // Descarga local: el archivo lo sirve el servidor con la cookie de
                // sesión; el puente en 127.0.0.1 la pone por nosotros.
                _puente?.Dispose();
                _puente = new PuenteDescargas(api.BaseUrl, api.Cookie);
                var esPlaylist = descargaKind is "segments" or "hls";
                _fuentes =
                [
                    new StreamSource
                    {
                        Url = _puente.UrlDescarga(descargaId),
                        Kind = esPlaylist ? "hls" : "file",
                        Quality = "Descargado",
                    },
                ];
            }
            else
            {
                _fuentes = await api.ResolveStreamAsync(args.EpisodeRef.ProviderId, args.EpisodeRef.Value, args.Modo, ct: ct);
            }
            if (ct.IsCancellationRequested) return;
            _watchId = await watchTask ?? 0;
            if (ct.IsCancellationRequested) return;

            Registro.Escribe($"Fuentes: {string.Join(" | ", _fuentes.Select(f => f.Etiqueta + " " + f.Url))} watchId={_watchId}");
            if (_fuentes.Count == 0)
                throw new InvalidOperationException("Tu proveedor no devolvió ninguna fuente reproducible para este episodio.");

            _creandoFuentes = true;
            FuentesCombo.ItemsSource = EtiquetasFuentes();
            FuentesCombo.SelectedIndex = -1;
            _creandoFuentes = false;

            await CargarFuenteAsync(0);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            if (ct.IsCancellationRequested) return;
            Registro.Escribe($"IniciarAsync EX {ex.GetType().Name}: {ex.Message}");
            MostrarError("No se pudo reproducir", ex.Message, hayOtra: false);
        }
    }

    /// <summary>Etiquetas para el selector; si hay dos «Archivo» se numeran.</summary>
    private List<string> EtiquetasFuentes()
    {
        var repetidas = _fuentes.GroupBy(f => f.Etiqueta).Where(g => g.Count() > 1).Select(g => g.Key).ToHashSet();
        var contador = new Dictionary<string, int>();
        var salida = new List<string>(_fuentes.Count);
        foreach (var fuente in _fuentes)
        {
            var etiqueta = fuente.Etiqueta;
            if (repetidas.Contains(etiqueta))
            {
                contador.TryGetValue(etiqueta, out var numero);
                numero++;
                contador[etiqueta] = numero;
                etiqueta = $"{etiqueta} {numero}";
            }
            salida.Add(etiqueta);
        }
        return salida;
    }

    private async Task CargarFuenteAsync(int indice, string? tituloCarga = null)
    {
        if (_saliendo || indice < 0 || indice >= _fuentes.Count) return;

        // Al cambiar de fuente a mitad de reproducción, se retoma desde donde iba.
        if (_abierto)
        {
            var (pos, _) = LeerPosicion();
            if (pos > 0.5)
            {
                _inicioPendiente = pos;
                _inicioAplicado = false;
            }
        }

        var generacion = ++_generacion;
        _indiceActual = indice;
        _probadas.Add(indice);
        _abierto = false;

        _creandoFuentes = true;
        FuentesCombo.SelectedIndex = indice;
        _creandoFuentes = false;

        var fuente = _fuentes[indice];
        _espera.Stop();
        _latido.Stop();
        _vigilancia.Stop();
        _ticksSinAvance = 0;
        _segundosAvanzando = 0;
        _ultimaPosVigilada = -1;
        // Se corta la fuente anterior antes de conectar la nueva: si no, el
        // audio del episodio sigue sonando detrás del cartel "Conectando…".
        try
        {
            _mp.Pause();
            _mp.Source = null;
        }
        catch { }
        MostrarCargando(tituloCarga ?? $"Conectando con el servidor {indice + 1} de {_fuentes.Count}…", $"{fuente.Etiqueta} · {Proveedores.Nombre(_args?.EpisodeRef.ProviderId)}");
        Registro.Escribe($"CargarFuente[{indice}] gen={generacion} {fuente.Etiqueta} {fuente.Url}");

        _operacionesMedia++;
        try
        {
            var uri = new Uri(fuente.Url);
            MediaSource? origen = null;

            if (fuente.Kind == "hls")
            {
                try
                {
                    // `mf=1` en la URL: el servidor sirve la playlist para Media Foundation
                    // (extensiones y Content-Type correctos, fMP4 sin reempaquetar).
                    // Se limita el tiempo: si el proveedor no responde, pasamos a otra fuente
                    // en lugar de dejar la pantalla pegada en "Conectando…".
                    var tarea = AdaptiveMediaSource.CreateFromUriAsync(uri).AsTask();
                    // 20 s y no 12: listas largas (películas de ~600 segmentos)
                    // pueden tardar varios segundos en prepararse; cortar antes
                    // dejaba al reproductor sin fuente aunque el servidor fuera
                    // a responder un instante después.
                    var completada = await Task.WhenAny(tarea, Task.Delay(TimeSpan.FromSeconds(20)));
                    if (_saliendo || generacion != _generacion) return;
                    if (completada != tarea)
                    {
                        Registro.Escribe($"AdaptiveMediaSource TIMEOUT {fuente.Url}");
                        throw new TimeoutException("El servidor tardó demasiado en responder.");
                    }

                    var resultado = await tarea;
                    Registro.Escribe($"AdaptiveMediaSource status={resultado.Status} err={resultado.ExtendedError?.Message}");
                    if (resultado.Status == AdaptiveMediaSourceCreationStatus.Success && resultado.MediaSource is not null)
                        origen = MediaSource.CreateFromAdaptiveMediaSource(resultado.MediaSource);
                    else
                        Registro.Escribe("AdaptiveMediaSource no usable, se intenta abrir como URI directa.");
                }
                catch (Exception ex)
                {
                    Registro.Escribe($"AdaptiveMediaSource EX {ex.GetType().Name}: {ex.Message}");
                    if (ex is TimeoutException || ex is InvalidOperationException) throw;
                }
            }

            if (_saliendo || generacion != _generacion) return;
            origen ??= MediaSource.CreateFromUri(uri);
            _mp.Source = origen;
            _latido.Start();
            _espera.Start();
            Registro.Escribe("Fuente asignada; esperando MediaOpened/MediaFailed");
        }
        catch (Exception ex)
        {
            Registro.Escribe($"CargarFuente EX {ex.GetType().Name}: {ex.Message}");
            if (!_saliendo && generacion == _generacion)
                _ = AlFallarAsync("No se pudo abrir la fuente", ex.Message);
        }
        finally
        {
            _operacionesMedia--;
        }
    }

    // --- Eventos del reproductor ---

    private void Mp_MediaOpened(MediaPlayer sender, object args)
    {
        if (_saliendo) return;
        _abierto = true;
        var duracion = 0.0;
        try
        {
            var sesion = sender.PlaybackSession;
            duracion = sesion.NaturalDuration.TotalSeconds;
            Registro.Escribe($"MediaOpened dur={duracion:0.0}s");
            if (!_inicioAplicado && _inicioPendiente > 0.5 && duracion > 0)
            {
                var destino = Math.Min(_inicioPendiente, Math.Max(0, duracion - 2));
                if (destino > 0.5)
                {
                    sesion.Position = TimeSpan.FromSeconds(destino);
                    Registro.Escribe($"MediaOpened: salto inicial a {destino:0.0}s");
                }
            }
            _inicioAplicado = true;
            sender.Play();
        }
        catch (Exception ex)
        {
            Registro.Escribe("MediaOpened EX " + ex.Message);
        }

        DispatcherQueue.TryEnqueue(() =>
        {
            if (_saliendo) return;
            _espera.Stop();
            ErrorPanel.Visibility = Visibility.Collapsed;
            OcultarCargando();
            MostrarBarra(autoOcultar: true);
            _ultimaPosVigilada = -1;
            _ticksSinAvance = 0;
            _segundosAvanzando = 0;
            _vigilancia.Start();
            _ = PedirSaltosAsync(duracion);
        });
    }

    private void Mp_MediaFailed(MediaPlayer sender, MediaPlayerFailedEventArgs args)
    {
        var mensaje = MensajeDeFallo(args);
        Registro.Escribe($"MediaFailed {args.Error} {args.ErrorMessage} {args.ExtendedErrorCode?.HResult:X8} → {mensaje}");
        DispatcherQueue.TryEnqueue(() =>
        {
            if (_saliendo) return;
            _espera.Stop();
            _ = AlFallarAsync("Esta fuente no se pudo reproducir", mensaje);
        });
    }

    private void Mp_MediaEnded(MediaPlayer sender, object args)
    {
        if (_saliendo) return;
        DispatcherQueue.TryEnqueue(AlTerminarEpisodio);
    }

    private void AlTerminarEpisodio()
    {
        if (_saliendo || _avanzando || !_abierto || _finDeEpisodio) return;

        var (_, duracion) = LeerPosicion();
        _abierto = false;
        _finDeEpisodio = true;
        _vigilancia.Stop();
        _latido.Stop();
        _espera.Stop();
        _ocultarBarra.Stop();
        BarraSuperior.Visibility = Visibility.Visible;
        OcultarBotonSalto();
        _ = GuardarProgresoFinalAsync(duracion);
        ConfigurarTarjetaFin();
    }

    private void Sesion_PlaybackStateChanged(MediaPlaybackSession sender, object args)
    {
        if (sender.PlaybackState == MediaPlaybackState.Playing && !_saliendo)
        {
            DispatcherQueue.TryEnqueue(() =>
            {
                if (_saliendo) return;
                if (_abierto) OcultarCargando();
                MostrarBarra(autoOcultar: true);
            });
        }
        else if (sender.PlaybackState != MediaPlaybackState.Playing && !_saliendo)
        {
            DispatcherQueue.TryEnqueue(() =>
            {
                if (_saliendo) return;
                _ocultarBarra.Stop();
                BarraSuperior.Visibility = Visibility.Visible;
            });
        }
    }

    private static string MensajeDeFallo(MediaPlayerFailedEventArgs args)
    {
        return args.Error switch
        {
            MediaPlayerError.SourceNotSupported => "El formato de esta fuente no es compatible con el reproductor de Windows.",
            MediaPlayerError.NetworkError => "No se pudo descargar el vídeo. Revisa la conexión o prueba con otra fuente.",
            MediaPlayerError.DecodingError => "El vídeo usa un códec que Windows no puede decodificar.",
            _ => "El reproductor no pudo leer el vídeo. Puede que los datos hayan llegado dañados o incompletos.",
        };
    }

    // --- Fallos, reintentos y cambio de fuente ---

    private bool HayFuenteSinProbar() => Enumerable.Range(0, _fuentes.Count).Any(i => !_probadas.Contains(i));

    private int SiguienteFuenteSinProbar()
    {
        for (var i = 0; i < _fuentes.Count; i++)
            if (!_probadas.Contains(i)) return i;
        return -1;
    }

    /// <summary>
    /// Tras un fallo: si queda otra fuente sin probar, se intenta sola; si no,
    /// se enseña el error con opciones para reintentar.
    /// </summary>
    private Task AlFallarAsync(string titulo, string mensaje)
    {
        if (_saliendo) return Task.CompletedTask;
        _abierto = false;
        _latido.Stop();
        _espera.Stop();
        _vigilancia.Stop();
        _ticksSinAvance = 0;
        _segundosAvanzando = 0;
        _generacion++;

        var siguiente = SiguienteFuenteSinProbar();
        if (siguiente >= 0)
        {
            Registro.Escribe($"Fallo «{titulo}»; probando fuente {siguiente}");
            MostrarCargando("Esa fuente no funcionó", $"{mensaje} Probando con {_fuentes[siguiente].Etiqueta}…");
            return CargarFuenteAsync(siguiente);
        }

        MostrarError(titulo, mensaje, hayOtra: false);
        return Task.CompletedTask;
    }

    private void MostrarError(string titulo, string mensaje, bool hayOtra)
    {
        _espera.Stop();
        _vigilancia.Stop();
        _ocultarBarra.Stop();
        BarraSuperior.Visibility = Visibility.Visible;
        CargandoPanel.Visibility = Visibility.Collapsed;
        ErrorTitulo.Text = titulo;
        ErrorTexto.Text = mensaje;
        BotonReintentar.Visibility = Visibility.Visible;
        BotonSiguienteFuente.Visibility = hayOtra && HayFuenteSinProbar() ? Visibility.Visible : Visibility.Collapsed;
        ErrorPanel.Visibility = Visibility.Visible;
    }

    private void BotonReintentar_Click(object sender, RoutedEventArgs e)
    {
        ErrorPanel.Visibility = Visibility.Collapsed;
        if (_fuentes.Count == 0)
        {
            _ = IniciarAsync();
            return;
        }
        _probadas.Clear();
        _saltosSeguidos = 0;
        var indice = _indiceActual >= 0 && _indiceActual < _fuentes.Count ? _indiceActual : 0;
        _ = CargarFuenteAsync(indice);
    }

    private void BotonSiguienteFuente_Click(object sender, RoutedEventArgs e)
    {
        _saltosSeguidos = 0;
        var siguiente = SiguienteFuenteSinProbar();
        if (siguiente >= 0)
        {
            ErrorPanel.Visibility = Visibility.Collapsed;
            _ = CargarFuenteAsync(siguiente);
        }
    }

    private void FuentesCombo_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_creandoFuentes || _saliendo) return;
        var indice = FuentesCombo.SelectedIndex;
        if (indice < 0 || indice >= _fuentes.Count) return;
        if (indice == _indiceActual && _abierto) return;
        ErrorPanel.Visibility = Visibility.Collapsed;
        _saltosSeguidos = 0;
        _ = CargarFuenteAsync(indice);
    }

    // --- Atascos del vídeo (segmentos vacíos del proveedor) ---

    /// <summary>
    /// Algunos proveedores intercalan segmentos HLS que solo son un PNG de
    /// relleno. Media Foundation se queda en el último fotograma con estado
    /// «reproduciendo» y la posición quieta. Si eso pasa, se recarga la fuente
    /// saltando al siguiente tramo en vez de dejar la pantalla bloqueada.
    /// </summary>
    private void VigilarReproduccion()
    {
        // El temporizador corre en el hilo de la interfaz y no debe tumbar la
        // app si la sesión nativa falla mientras se lee su estado.
        try { VigilarReproduccionAhora(); }
        catch (Exception ex) { Registro.Escribe("Vigilancia EX " + ex.Message); }
    }

    private void VigilarReproduccionAhora()
    {
        if (_saliendo || !_abierto || _saltando) return;

        var sesion = _mp.PlaybackSession;
        var pos = sesion.Position.TotalSeconds;
        var duracion = sesion.NaturalDuration.TotalSeconds;
        // El botón de saltar también se ofrece en pausa y tras mover la barra.
        RevisarSalto(pos, duracion);

        // «Pausado» es decisión del usuario y se respeta. Pero un atasco no
        // siempre deja el estado en «reproduciendo»: Media Foundation también
        // se queda en «cargando» (Buffering/Opening) sin avanzar cuando un
        // segmento no llega. Esos también cuentan como atasco.
        var estado = sesion.PlaybackState;
        var debeAvanzar =
            estado == MediaPlaybackState.Playing ||
            estado == MediaPlaybackState.Buffering ||
            estado == MediaPlaybackState.Opening;
        if (!debeAvanzar)
        {
            _ticksSinAvance = 0;
            _segundosAvanzando = 0;
            _ultimaPosVigilada = pos;
            return;
        }

        if (pos > _ultimaPosVigilada + 0.25 || pos < _ultimaPosVigilada - 0.5)
        {
            _ultimaPosVigilada = pos;
            _ticksSinAvance = 0;
            _segundosAvanzando++;
            // Los saltos sólo se dan por buenos tras un tramo estable: si no,
            // una cadena de segmentos vacíos reiniciaría el contador cada vez
            // que avanza unos décimos y el límite de intentos no serviría.
            if (_segundosAvanzando >= 15) _saltosSeguidos = 0;
            return;
        }

        _ultimaPosVigilada = pos;
        _segundosAvanzando = 0;
        _ticksSinAvance++;
        if (_ticksSinAvance < SegundosParaSaltar) return;
        _ticksSinAvance = 0;
        _ = SaltarTramoAtascadoAsync(pos, duracion);
    }

    private async Task SaltarTramoAtascadoAsync(double pos, double duracion)
    {
        if (_saliendo || _saltando || _indiceActual < 0 || _indiceActual >= _fuentes.Count) return;

        _saltosSeguidos++;
        var destino = pos + SaltoDeTramo;
        Registro.Escribe($"Atasco en {pos:0.0}s; salto a {destino:0.0}s (intento {_saltosSeguidos})");

        if (_saltosSeguidos > 5 || (duracion > 0 && destino >= duracion - 2))
        {
            MostrarError(
                "El vídeo se quedó atascado",
                "El servidor no envía imagen en este tramo. Prueba otro servidor o vuelve a intentarlo.",
                hayOtra: false);
            return;
        }

        _saltando = true;
        try
        {
            _abierto = false;
            _inicioPendiente = destino;
            _inicioAplicado = false;
            _segundosAvanzando = 0;
            await CargarFuenteAsync(_indiceActual, "Saltando un tramo que el servidor no envía…");
        }
        finally
        {
            _saltando = false;
        }
    }

    // --- Saltos de opening, ending y resumen ---

    private string ClaveEpisodioActual()
    {
        var r = _args?.EpisodeRef;
        return r is null ? "" : $"{r.ProviderId}:{r.Value}";
    }

    /// <summary>
    /// Pide los intervalos una sola vez por episodio, cuando ya se conoce la
    /// duración real. Primero el id de AniList (enriquecimiento de la obra) y
    /// después los saltos. Nunca bloquea la reproducción ni muestra errores: sin
    /// datos simplemente no hay botón.
    /// </summary>
    private async Task PedirSaltosAsync(double duracion)
    {
        if (_saliendo || _saltosPedidos) return;
        var args = _args;
        var api = App.Api;
        var ct = _cts?.Token ?? CancellationToken.None;
        if (args is null || api is null) return;

        if (!_consultarAniSkip || !SaltosReproductor.SePuedenPedir(args.EpisodioNumero, duracion))
        {
            _saltosPedidos = true;
            return;
        }

        _saltosPedidos = true;
        var generacion = _generacionSaltos;
        var numero = (int)Math.Round(args.EpisodioNumero);
        try
        {
            var enriquecimiento = await api.GetEnrichmentAsync(args.AnimeRef.ProviderId, args.AnimeRef.Value, ct);
            if (ct.IsCancellationRequested || generacion != _generacionSaltos || _saliendo) return;
            var anilistId = enriquecimiento?.AnilistId ?? 0;
            if (anilistId <= 0) return;

            var intervalos = await api.GetSkipTimesAsync(anilistId, numero, duracion, ct);
            if (ct.IsCancellationRequested || generacion != _generacionSaltos || _saliendo) return;
            DispatcherQueue.TryEnqueue(() =>
            {
                if (_saliendo || generacion != _generacionSaltos) return;
                _intervalos = intervalos ?? [];
                if (_intervalos.Count == 0) return;
                var (pos, dur) = LeerPosicion();
                RevisarSalto(pos, dur > 0 ? dur : duracion);
            });
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            Registro.Escribe("Saltos EX " + ex.GetType().Name + ": " + ex.Message);
        }
    }

    private void OcultarBotonSalto()
    {
        BotonSaltar.Visibility = Visibility.Collapsed;
        _intervaloVisible = null;
        _claveIntervaloVisible = null;
    }

    /// <summary>
    /// Decide si toca enseñar el botón de saltar (o saltar solo, si el ajuste
    /// está encendido) según la posición actual. Se llama cada segundo y al
    /// recibir los intervalos.
    /// </summary>
    private void RevisarSalto(double pos, double duracion)
    {
        if (_saliendo || _finDeEpisodio || _avanzando || _saltando)
        {
            BotonSaltar.Visibility = Visibility.Collapsed;
            return;
        }

        var activo = SaltosReproductor.IntervaloActivo(_intervalos, pos);
        if (activo is null)
        {
            // Fuera de todo intervalo: al volver a entrar se ofrece otra vez.
            _saltadoClave = null;
            _claveIntervaloVisible = null;
            _intervaloVisible = null;
            BotonSaltar.Visibility = Visibility.Collapsed;
            return;
        }

        var clave = SaltosReproductor.ClaveDeIntervalo(ClaveEpisodioActual(), activo);
        if (clave == _saltadoClave)
        {
            BotonSaltar.Visibility = Visibility.Collapsed;
            return;
        }

        if (_claveIntervaloVisible == clave) return;
        _claveIntervaloVisible = clave;
        _intervaloVisible = activo;
        var etiqueta = SaltosReproductor.EtiquetaDeSalto(activo.Type);
        TextoBotonSaltar.Text = etiqueta;
        AutomationProperties.SetName(BotonSaltar, etiqueta);
        BotonSaltar.Visibility = Visibility.Visible;

        // El salto automático ocurre una sola vez por intervalo y episodio; si
        // se vuelve a entrar, el botón se ofrece pero ya no se mueve solo.
        if (_saltarAuto && !_saltados.Contains(clave))
            AplicarSalto(activo, clave, duracion, automatico: true);
    }

    private void BotonSaltar_Click(object sender, RoutedEventArgs e) => SaltarIntervaloVisible(automatico: false);

    private void SaltarIntervaloVisible(bool automatico)
    {
        if (_intervaloVisible is null || _claveIntervaloVisible is null) return;
        var (_, duracion) = LeerPosicion();
        AplicarSalto(_intervaloVisible, _claveIntervaloVisible, duracion, automatico);
    }

    private void AplicarSalto(SkipInterval intervalo, string clave, double duracion, bool automatico)
    {
        if (_saliendo) return;
        _saltados.Add(clave);
        _saltadoClave = clave;
        var destino = SaltosReproductor.DestinoDeSalto(intervalo, _margenSalto, duracion);
        try
        {
            var sesion = _mp.PlaybackSession;
            sesion.Position = TimeSpan.FromSeconds(destino);
            Registro.Escribe($"Salto {(automatico ? "automático" : "manual")} {intervalo.Type}: {intervalo.Start:0.0}-{intervalo.End:0.0}s → {destino:0.0}s");
        }
        catch (Exception ex)
        {
            Registro.Escribe("Salto EX " + ex.Message);
        }
        BotonSaltar.Visibility = Visibility.Collapsed;
        _ = GuardarProgresoAsync();
    }

    // --- Fin de episodio y paso al siguiente ---

    private async Task CargarSiguienteAsync(PlayerArgs args, CancellationToken ct)
    {
        var api = App.Api;
        var generacion = _generacionSiguiente;
        if (api is null) return;
        try
        {
            var episodios = await api.GetEpisodesAsync(args.AnimeRef.ProviderId, args.AnimeRef.Value, ct);
            var siguiente = SiguienteEpisodio.DespuesDe(episodios, args.EpisodeRef.ProviderId, args.EpisodeRef.Value, args.Modo);
            DispatcherQueue.TryEnqueue(() => AplicarSiguiente(generacion, siguiente, fallo: false));
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            Registro.Escribe($"Siguiente episodio EX {ex.GetType().Name}: {ex.Message}");
            DispatcherQueue.TryEnqueue(() => AplicarSiguiente(generacion, null, fallo: true));
        }
    }

    private void AplicarSiguiente(int generacion, Episode? siguiente, bool fallo)
    {
        if (_saliendo || generacion != _generacionSiguiente) return;
        _siguienteEpisodio = siguiente;
        _falloSiguiente = fallo;
        _siguienteListo = true;
        if (_finDeEpisodio) ConfigurarTarjetaFin();
    }

    /// <summary>
    /// Pinta la tarjeta de fin según lo que se sepa: cargando la lista, sin
    /// siguiente, o con el siguiente episodio y su cuenta atrás de 8 segundos.
    /// Con la reproducción automática apagada (o tras «Cancelar») la tarjeta
    /// sigue ofreciendo «Reproducir ahora», pero no avanza sola.
    /// </summary>
    private void ConfigurarTarjetaFin()
    {
        if (!_finDeEpisodio || _saliendo) return;
        _cuentaAtras.Stop();

        if (!_siguienteListo)
        {
            _cuentaEnCurso = false;
            FinEtiqueta.Text = "Episodio terminado";
            FinNombre.Visibility = Visibility.Collapsed;
            FinDetalle.Text = "Buscando si hay un episodio siguiente…";
            FinDetalle.Visibility = Visibility.Visible;
            BotonReproducirAhora.Visibility = Visibility.Collapsed;
            BotonCancelarCuenta.Visibility = Visibility.Collapsed;
            BotonVolverFin.Visibility = Visibility.Visible;
            TarjetaFin.Visibility = Visibility.Visible;
            return;
        }

        if (_siguienteEpisodio is null)
        {
            _cuentaEnCurso = false;
            FinEtiqueta.Text = "Fin del episodio";
            FinNombre.Visibility = Visibility.Collapsed;
            FinDetalle.Text = _falloSiguiente
                ? "No se pudo consultar la lista de episodios para saber cuál sigue."
                : "No hay más episodios después de este.";
            FinDetalle.Visibility = Visibility.Visible;
            BotonReproducirAhora.Visibility = Visibility.Collapsed;
            BotonCancelarCuenta.Visibility = Visibility.Collapsed;
            BotonVolverFin.Visibility = Visibility.Visible;
            TarjetaFin.Visibility = Visibility.Visible;
            return;
        }

        FinNombre.Text = SiguienteEpisodio.NombreVisible(_siguienteEpisodio);
        FinNombre.Visibility = Visibility.Visible;
        FinDetalle.Visibility = Visibility.Collapsed;
        BotonReproducirAhora.Visibility = Visibility.Visible;
        BotonVolverFin.Visibility = Visibility.Collapsed;

        if (_autoplay && !_cuentaCancelada)
        {
            if (!_cuentaEnCurso)
            {
                _segundosCuentaAtras = SegundosDelSiguiente;
                _cuentaEnCurso = true;
                _cuentaAtras.Start();
            }
            FinEtiqueta.Text = $"Siguiente episodio en {Math.Max(0, _segundosCuentaAtras)} s";
            BotonCancelarCuenta.Visibility = Visibility.Visible;
        }
        else
        {
            _cuentaEnCurso = false;
            FinEtiqueta.Text = "Episodio terminado";
            BotonCancelarCuenta.Visibility = Visibility.Collapsed;
        }
        TarjetaFin.Visibility = Visibility.Visible;
    }

    private void CuentaAtras_Tick()
    {
        if (!_finDeEpisodio || _saliendo || _avanzando || !_cuentaEnCurso)
        {
            _cuentaAtras.Stop();
            return;
        }
        _segundosCuentaAtras--;
        if (_segundosCuentaAtras <= 0)
        {
            _cuentaAtras.Stop();
            _cuentaEnCurso = false;
            _ = AvanzarAlSiguienteAsync();
            return;
        }
        FinEtiqueta.Text = $"Siguiente episodio en {_segundosCuentaAtras} s";
    }

    private void BotonCancelarCuenta_Click(object sender, RoutedEventArgs e)
    {
        _cuentaCancelada = true;
        _cuentaEnCurso = false;
        _cuentaAtras.Stop();
        ConfigurarTarjetaFin();
    }

    private void BotonReproducirAhora_Click(object sender, RoutedEventArgs e) => _ = AvanzarAlSiguienteAsync();

    private void BotonVolverFin_Click(object sender, RoutedEventArgs e) => App.Shell?.Volver();

    private void BotonAuto_Click(object sender, RoutedEventArgs e)
    {
        _autoplay = !_autoplay;
        PreferenciasReproductor.Guardar(a => a.AutoReproduccion = _autoplay);
        if (_autoplay)
        {
            _cuentaCancelada = false;
            _cuentaEnCurso = false;
        }
        ActualizarBotonAuto();
        if (_finDeEpisodio) ConfigurarTarjetaFin();
    }

    private void ActualizarBotonAuto()
    {
        IconoAuto.Glyph = _autoplay ? "\uE73E" : "\uE711";
        TextoAuto.Text = _autoplay ? "Siguiente auto: sí" : "Siguiente auto: no";
        IconoAuto.Foreground = Application.Current.Resources[_autoplay ? "RonaAcentoClaroBrush" : "RonaTextoDimBrush"] as Brush;
        AutomationProperties.SetName(BotonAuto, _autoplay ? "Reproducción automática: activada" : "Reproducción automática: desactivada");
        ToolTipService.SetToolTip(BotonAuto, _autoplay
            ? "Al terminar un episodio pasa solo al siguiente. Pulsa para desactivarlo."
            : "Al terminar un episodio se queda en la tarjeta de fin. Pulsa para activar el paso automático.");
    }

    /// <summary>
    /// Pasa al episodio siguiente sin salir del reproductor: así se conserva la
    /// pantalla completa y «Volver» sigue llevando a la ficha, no al episodio
    /// anterior. El modo se mantiene y se usa la descarga local si existe.
    /// </summary>
    private async Task AvanzarAlSiguienteAsync()
    {
        if (_saliendo || _avanzando || _siguienteEpisodio is null || _args is null) return;
        var actual = _args;
        var siguiente = _siguienteEpisodio;
        _avanzando = true;
        _cuentaAtras.Stop();
        _cuentaEnCurso = false;
        try
        {
            _latido.Stop();
            _vigilancia.Stop();
            _espera.Stop();
            _abierto = false;
            _finDeEpisodio = false;
            TarjetaFin.Visibility = Visibility.Collapsed;
            BotonSaltar.Visibility = Visibility.Collapsed;
            try
            {
                _mp.Pause();
                _mp.Source = null;
            }
            catch { }

            var modo = string.IsNullOrWhiteSpace(siguiente.Mode) ? actual.Modo : siguiente.Mode;
            var nuevo = new PlayerArgs(
                actual.AnimeRef,
                siguiente.Ref,
                modo,
                actual.Titulo,
                siguiente.Number,
                0,
                siguiente.Season ?? actual.Temporada);
            Registro.Escribe($"Siguiente episodio: {siguiente.Ref.ProviderId}/{siguiente.Ref.Value} ({siguiente.NumeroTexto})");
            await IniciarAsync(nuevo);
        }
        finally
        {
            _avanzando = false;
        }
    }

    // --- Progreso compartido ---

    private (double pos, double dur) LeerPosicion()
    {
        try
        {
            var sesion = _mp.PlaybackSession;
            return (sesion.Position.TotalSeconds, sesion.NaturalDuration.TotalSeconds);
        }
        catch
        {
            return (0, 0);
        }
    }

    private async Task GuardarProgresoAsync()
    {
        if (_guardando || _saliendo || _finDeEpisodio || !_abierto || _watchId <= 0) return;
        var api = App.Api;
        if (api is null) return;
        var (pos, dur) = LeerPosicion();
        if (dur <= 0 || pos < 0) return;

        _guardando = true;
        try { await api.ActualizarWatchAsync(_watchId, pos, dur); }
        finally { _guardando = false; }
    }

    /// <summary>
    /// Al terminar de verdad el episodio se apunta como visto con la duración
    /// completa, aunque el último latido haya quedado unos segundos atrás.
    /// </summary>
    private async Task GuardarProgresoFinalAsync(double duracion)
    {
        var id = _watchId;
        var api = App.Api;
        if (id <= 0 || api is null || duracion <= 0) return;
        Registro.Escribe($"Episodio terminado: guardando fin pos={duracion:0.0} dur={duracion:0.0} id={id}");
        await api.ActualizarWatchAsync(id, duracion, duracion);
    }

    private void GuardarProgresoAlSalir()
    {
        if (_watchId <= 0) return;
        var api = App.Api;
        if (api is null) return;
        var (pos, dur) = LeerPosicion();
        if (dur <= 0 || pos <= 0) return;
        Registro.Escribe($"Guardando al salir pos={pos:0.0} dur={dur:0.0} id={_watchId}");
        _ = api.ActualizarWatchAsync(_watchId, pos, dur);
    }

    // --- Salida sin tumbar la app ---

    private void BotonAtras_Click(object sender, RoutedEventArgs e)
    {
        Registro.Escribe("BotonAtras_Click");
        App.Shell?.Volver();
    }

    protected override void OnNavigatedFrom(NavigationEventArgs e)
    {
        base.OnNavigatedFrom(e);
        // El Dispose de MediaPlayer dentro de OnNavigatedFrom (con el
        // MediaPlayerElement aún enganchado y una apertura asíncrona en curso)
        // tumbaba la app con 0xC000027B en CoreMessagingXP. Primero se suelta
        // todo con calma; el Dispose va después, ya fuera de la navegación.
        _saliendo = true;
        _generacion++;
        _generacionSiguiente++;
        _generacionSaltos++;
        _cts?.Cancel();
        _cuentaAtras.Stop();
        _latido.Stop();
        _espera.Stop();
        _vigilancia.Stop();
        _ocultarBarra.Stop();
        App.Shell?.ModoPantallaCompleta(false);
        GuardarProgresoAlSalir();

        try
        {
            _mp.MediaOpened -= Mp_MediaOpened;
            _mp.MediaFailed -= Mp_MediaFailed;
            _mp.MediaEnded -= Mp_MediaEnded;
            _mp.PlaybackSession.PlaybackStateChanged -= Sesion_PlaybackStateChanged;
            _mp.Pause();
        }
        catch (Exception ex) { Registro.Escribe("Salida: pausa " + ex.Message); }

        try
        {
            Reproductor.SetMediaPlayer(null);
            _mp.Source = null;
        }
        catch (Exception ex) { Registro.Escribe("Salida: soltar " + ex.Message); }

        var puente = _puente;
        _puente = null;
        if (puente is not null)
        {
            // Se cierra un poco después de soltar el vídeo para no cortar una
            // petición de rango que Media Foundation todavía esté terminando.
            DispatcherQueue.TryEnqueue(DispatcherQueuePriority.Low, () =>
            {
                try { puente.Dispose(); }
                catch (Exception ex) { Registro.Escribe("Salida: puente " + ex.Message); }
            });
        }

        if (_operacionesMedia > 0)
        {
            // Hay una llamada COM (AdaptiveMediaSource.CreateFromUriAsync) en
            // vuelo: no se destruye el objeto debajo de ella; se libera el GC.
            Registro.Escribe("Salida: Dispose diferido al GC (operación en curso)");
            return;
        }

        if (_disponerDiferido) return;
        _disponerDiferido = true;
        var reproductor = _mp;
        DispatcherQueue.TryEnqueue(DispatcherQueuePriority.Low, () =>
        {
            try
            {
                reproductor.Dispose();
                Registro.Escribe("Salida: Dispose hecho");
            }
            catch (Exception ex) { Registro.Escribe("Salida: Dispose " + ex.Message); }
        });
    }
}

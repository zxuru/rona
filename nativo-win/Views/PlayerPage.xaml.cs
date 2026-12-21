using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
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

    /// <summary>Segundos sin avanzar mientras el reproductor dice que reproduce.</summary>
    private const int SegundosParaSaltar = 7;
    /// <summary>Duración de un segmento HLS; se salta al siguiente tramo.</summary>
    private const double SaltoDeTramo = 10.5;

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
        ActualizarBotonPantallaCompleta();
        _ = IniciarAsync();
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

    private async Task IniciarAsync()
    {
        var api = App.Api;
        var args = _args;
        if (api is null || args is null) return;

        _cts?.Cancel();
        _cts?.Dispose();
        var cts = new CancellationTokenSource();
        _cts = cts;
        var ct = cts.Token;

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

        // El registro de visionado y la resolución van en paralelo.
        var watchTask = api.IniciarWatchAsync(args.AnimeRef, args.EpisodeRef, args.Modo, args.StartAtS, ct);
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
        try
        {
            var sesion = sender.PlaybackSession;
            var duracion = sesion.NaturalDuration.TotalSeconds;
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
        DispatcherQueue.TryEnqueue(() =>
        {
            _vigilancia.Stop();
            _ = GuardarProgresoAsync();
        });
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
            _ultimaPosVigilada = sesion.Position.TotalSeconds;
            return;
        }

        var pos = sesion.Position.TotalSeconds;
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
        _ = SaltarTramoAtascadoAsync(pos, sesion.NaturalDuration.TotalSeconds);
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
        if (_guardando || _saliendo || !_abierto || _watchId <= 0) return;
        var api = App.Api;
        if (api is null) return;
        var (pos, dur) = LeerPosicion();
        if (dur <= 0 || pos < 0) return;

        _guardando = true;
        try { await api.ActualizarWatchAsync(_watchId, pos, dur); }
        finally { _guardando = false; }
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
        _cts?.Cancel();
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

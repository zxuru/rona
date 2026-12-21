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

    public PlayerPage()
    {
        InitializeComponent();
        _mp.AutoPlay = true;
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
                _ = AlFallarAsync("La fuente tardó demasiado", "El proveedor no empezó a enviar vídeo a tiempo.");
        };
    }

    protected override void OnNavigatedTo(NavigationEventArgs e)
    {
        base.OnNavigatedTo(e);
        if (e.Parameter is not PlayerArgs args) return;
        _args = args;
        _inicioPendiente = args.StartAtS;

        var numero = args.EpisodioNumero % 1 == 0 ? ((int)args.EpisodioNumero).ToString() : args.EpisodioNumero.ToString("0.##");
        var temporada = args.Temporada is > 0 ? $"T{args.Temporada} · " : "";
        TituloTexto.Text = args.Titulo;
        SubtituloTexto.Text = $"{temporada}Episodio {numero}  ·  {Proveedores.Nombre(args.EpisodeRef.ProviderId)}";
        _ = IniciarAsync();
    }

    // --- Resolución de fuentes ---

    private void MostrarCargando(string titulo, string detalle)
    {
        ErrorPanel.Visibility = Visibility.Collapsed;
        EstadoCarga.Text = titulo;
        DetalleCarga.Text = detalle;
        CargandoPanel.Visibility = Visibility.Visible;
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

        _fuentes = [];
        _probadas.Clear();
        _indiceActual = -1;
        _abierto = false;
        _inicioAplicado = false;
        _watchId = 0;
        ErrorPanel.Visibility = Visibility.Collapsed;
        MostrarCargando("Buscando fuentes del episodio…", $"Preguntando a {Proveedores.Nombre(args.EpisodeRef.ProviderId)} y preparando el vídeo.");
        Registro.Escribe($"IniciarAsync {args.EpisodeRef.ProviderId}/{args.EpisodeRef.Value} modo={args.Modo} inicio={args.StartAtS}");

        // El registro de visionado y la resolución van en paralelo.
        var watchTask = api.IniciarWatchAsync(args.AnimeRef, args.EpisodeRef, args.Modo, args.StartAtS, ct);
        try
        {
            _fuentes = await api.ResolveStreamAsync(args.EpisodeRef.ProviderId, args.EpisodeRef.Value, args.Modo, ct: ct);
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

    private async Task CargarFuenteAsync(int indice)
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
        // Se corta la fuente anterior antes de conectar la nueva: si no, el
        // audio del episodio sigue sonando detrás del cartel «Conectando…».
        try
        {
            _mp.Pause();
            _mp.Source = null;
        }
        catch { }
        MostrarCargando($"Conectando con la fuente {indice + 1} de {_fuentes.Count}…", $"{fuente.Etiqueta}  ·  {Proveedores.Nombre(_args?.EpisodeRef.ProviderId)}");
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
                    var resultado = await AdaptiveMediaSource.CreateFromUriAsync(uri);
                    if (_saliendo || generacion != _generacion) return;
                    Registro.Escribe($"AdaptiveMediaSource status={resultado.Status} err={resultado.ExtendedError?.Message}");
                    if (resultado.Status == AdaptiveMediaSourceCreationStatus.Success && resultado.MediaSource is not null)
                        origen = MediaSource.CreateFromAdaptiveMediaSource(resultado.MediaSource);
                }
                catch (Exception ex)
                {
                    Registro.Escribe($"AdaptiveMediaSource EX {ex.GetType().Name}: {ex.Message}");
                }
            }

            if (_saliendo || generacion != _generacion) return;
            origen ??= MediaSource.CreateFromUri(uri);
            _mp.Source = origen;
            _mp.Play();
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
                if (destino > 0.5) sesion.Position = TimeSpan.FromSeconds(destino);
            }
            _inicioAplicado = true;
            if (sender.PlaybackSession.PlaybackState != MediaPlaybackState.Playing) sender.Play();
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
        DispatcherQueue.TryEnqueue(() => _ = GuardarProgresoAsync());
    }

    private void Sesion_PlaybackStateChanged(MediaPlaybackSession sender, object args)
    {
        if (sender.PlaybackState == MediaPlaybackState.Playing && !_saliendo)
        {
            DispatcherQueue.TryEnqueue(() =>
            {
                if (!_saliendo && _abierto) OcultarCargando();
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
        var indice = _indiceActual >= 0 && _indiceActual < _fuentes.Count ? _indiceActual : 0;
        _ = CargarFuenteAsync(indice);
    }

    private void BotonSiguienteFuente_Click(object sender, RoutedEventArgs e)
    {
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
        _ = CargarFuenteAsync(indice);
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

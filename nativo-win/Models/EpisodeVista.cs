using System.ComponentModel;
using Microsoft.UI.Xaml.Media;
using RonaWin.Models;

namespace RonaWin.Models;

/// <summary>
/// Episodio tal como lo pinta la ficha: el episodio, su miniatura y el estado de
/// descarga (sin descargar, en cola o bajando, o ya descargado).
/// </summary>
public sealed class EpisodeVista : INotifyPropertyChanged
{
    private bool _descargando;
    private bool _descargada;

    public EpisodeVista(Episode episodio) => Episodio = episodio;

    public Episode Episodio { get; }
    public string NumeroTexto => Episodio.NumeroTexto;
    public string NumeroCorto => Episodio.NumeroCorto;
    public string SubtituloTexto => Episodio.SubtituloTexto;
    public string ModeLabel => Episodio.ModeLabel;
    public string DuracionTexto => Episodio.DuracionTexto;

    [System.Text.Json.Serialization.JsonIgnore]
    public string InfoTexto
    {
        get
        {
            var duracion = DuracionTexto;
            return duracion.Length > 0 ? $"{ModeLabel}  ·  {duracion}" : ModeLabel;
        }
    }

    /// <summary>En cola o bajando: la ficha enseña el anillo de progreso.</summary>
    public bool Descargando
    {
        get => _descargando;
        set
        {
            if (_descargando == value) return;
            _descargando = value;
            Notificar(nameof(Descargando));
            Notificar(nameof(SinDescarga));
        }
    }

    /// <summary>Ya está completa en disco: la ficha enseña la marca verde.</summary>
    public bool Descargada
    {
        get => _descargada;
        set
        {
            if (_descargada == value) return;
            _descargada = value;
            Notificar(nameof(Descargada));
            Notificar(nameof(SinDescarga));
        }
    }

    /// <summary>Sin descarga: se puede pulsar el botón de descargar.</summary>
    public bool SinDescarga => !_descargando && !_descargada;

    private ImageSource? _miniatura;

    public ImageSource? Miniatura
    {
        get => _miniatura;
        set
        {
            if (ReferenceEquals(_miniatura, value)) return;
            _miniatura = value;
            Notificar(nameof(Miniatura));
        }
    }

    private void Notificar(string propiedad) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propiedad));

    public event PropertyChangedEventHandler? PropertyChanged;
}

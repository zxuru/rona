// Autoextraible de RoNa para Windows x64.
//
// Lleva dentro el ZIP portable del cliente WinUI 3 como recurso incrustado
// (RonaPayload.zip), el icono oficial (RonaIcono.png) y el lanzador estable
// (IniciarRoNa.exe). Al abrirlo por primera vez lo descomprime en
// %LOCALAPPDATA%\Programs\RoNa\<version>, coloca el lanzador en
// %LOCALAPPDATA%\Programs\RoNa\Iniciar RoNa.exe y muestra una ventana con dos
// botones: "Colocar icono en el escritorio" y "Abrir RoNa". El acceso directo
// apunta al lanzador (no a una version concreta), asi que sigue funcionando
// despues de cada actualizacion aunque se borren las carpetas viejas.
//
// Tras la primera vez, los siguientes arranques abren la app directamente.
// El actualizador de la app lo llama con "--abrir": extrae y abre sin mostrar
// la ventana de bienvenida. "--icono-escritorio" crea el acceso directo sin
// interfaz (solo para pruebas automatizadas).
//
// Se compila con csc.exe de .NET Framework 4.x desde empaquetar-winui.ps1
// (C# 5, sin caracteres no ASCII en el codigo fuente).
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("RoNa")]
[assembly: AssemblyProduct("RoNa")]
[assembly: AssemblyDescription("RoNa: autoextraible del cliente WinUI 3")]

namespace RonaAutoextraible
{
    internal static class Program
    {
        private const string Recurso = "RonaPayload.zip";
        private const string RecursoIcono = "RonaIcono.png";
        private const string RecursoLanzador = "IniciarRoNa.exe";
        private const string Ejecutable = "Rona.exe";
        private const string Servidor = "rona-servidor.exe";
        private const string Icono = "Assets\\AppIcon.ico";
        private const string NombreLanzador = "Iniciar RoNa.exe";
        private const string NombreAccesoDirecto = "RoNa.lnk";
        private const string NombreMarca = "autoextraible.estado";

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [STAThread]
        private static int Main(string[] args)
        {
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string version = RonaGenerado.Version;
            string destino = Destino(version);
            string baseDir = Path.GetDirectoryName(destino);
            string exe = Path.Combine(destino, Ejecutable);
            bool abrirDirecto = TieneArgumento(args, "--abrir");
            bool ponerIcono = TieneArgumento(args, "--icono-escritorio");

            try
            {
                if (!EstaCompleto(destino))
                {
                    Extraer(destino, version);
                }
                AsegurarLanzador(baseDir);

                if (ponerIcono)
                {
                    string errorIcono = CrearAccesoDirecto(baseDir);
                    if (errorIcono != null)
                    {
                        return 1;
                    }
                }

                // "--abrir" (actualizador) no marca la primera vez como decidida: quien venga de una
                // version sin este boton podra abrir el autoextraible a mano y ver la ventana.
                bool yaDecidido = File.Exists(RutaMarca(baseDir)) || ExisteAccesoDirecto();
                if (abrirDirecto || yaDecidido)
                {
                    AbrirRona(exe, destino);
                    return 0;
                }

                // Primera vez (o nunca se decidio): ventana con los dos botones.
                bool colocado = ExisteAccesoDirecto();
                Bitmap iconoListo = CargarIcono();
                using (VentanaRona ventana = new VentanaRona(version, 0, iconoListo))
                {
                    ventana.ConfigurarListo(colocado, delegate { return CrearAccesoDirecto(baseDir); });
                    Application.Run(ventana);
                }

                // Tanto "Abrir RoNa" como cerrar la ventana (X o Esc) abren la app.
                MarcarDecidido(baseDir);
                AbrirRona(exe, destino);
                return 0;
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "No se pudo preparar RoNa " + version + ":\n\n" + ex.Message,
                    "RoNa",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }
        }

        private static bool TieneArgumento(string[] args, string nombre)
        {
            if (args == null)
            {
                return false;
            }
            foreach (string arg in args)
            {
                if (string.Equals(arg, nombre, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            return false;
        }

        private static string Destino(string version)
        {
            string forzado = Environment.GetEnvironmentVariable("RONA_AUTOEXTRAIBLE_DESTINO");
            if (!string.IsNullOrEmpty(forzado))
            {
                return Path.GetFullPath(forzado).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            }

            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            return Path.Combine(Path.Combine(Path.Combine(local, "Programs"), "RoNa"), version);
        }

        private static string CarpetaEscritorio()
        {
            string forzado = Environment.GetEnvironmentVariable("RONA_ESCRITORIO_DIR");
            if (!string.IsNullOrEmpty(forzado))
            {
                return Path.GetFullPath(forzado);
            }
            return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        }

        private static string RutaLanzador(string baseDir)
        {
            return Path.Combine(baseDir, NombreLanzador);
        }

        private static string RutaMarca(string baseDir)
        {
            return Path.Combine(baseDir, NombreMarca);
        }

        private static void MarcarDecidido(string baseDir)
        {
            try
            {
                Directory.CreateDirectory(baseDir);
                File.WriteAllText(RutaMarca(baseDir), "listo", new UTF8Encoding(false));
            }
            catch
            {
                // Si no se puede escribir la marca, como mucho se volvera a preguntar.
            }
        }

        private static bool ExisteAccesoDirecto()
        {
            try
            {
                string escritorio = CarpetaEscritorio();
                if (string.IsNullOrEmpty(escritorio))
                {
                    return false;
                }
                return File.Exists(Path.Combine(escritorio, NombreAccesoDirecto));
            }
            catch
            {
                return false;
            }
        }

        private static bool EstaCompleto(string destino)
        {
            return File.Exists(Path.Combine(destino, Ejecutable))
                && File.Exists(Path.Combine(destino, Servidor))
                && File.Exists(Path.Combine(destino, Icono));
        }

        private static void AbrirRona(string exe, string destino)
        {
            ProcessStartInfo inicio = new ProcessStartInfo(exe);
            inicio.WorkingDirectory = destino;
            inicio.UseShellExecute = true;
            Process.Start(inicio);
        }

        private static Bitmap CargarIcono()
        {
            try
            {
                using (Stream recurso = Assembly.GetExecutingAssembly().GetManifestResourceStream(RecursoIcono))
                {
                    if (recurso == null)
                    {
                        return null;
                    }
                    using (Image imagen = Image.FromStream(recurso))
                    {
                        return new Bitmap(imagen);
                    }
                }
            }
            catch
            {
                return null;
            }
        }

        /// <summary>
        /// Copia el lanzador estable en la carpeta oficial (no en la de la version).
        /// Si ya existe y es identico no lo toca; si esta en uso se conserva el anterior,
        /// que hace el mismo trabajo.
        /// </summary>
        private static void AsegurarLanzador(string baseDir)
        {
            try
            {
                byte[] datos;
                using (Stream recurso = Assembly.GetExecutingAssembly().GetManifestResourceStream(RecursoLanzador))
                {
                    if (recurso == null)
                    {
                        return;
                    }
                    using (MemoryStream memoria = new MemoryStream())
                    {
                        recurso.CopyTo(memoria);
                        datos = memoria.ToArray();
                    }
                }

                string ruta = RutaLanzador(baseDir);
                if (File.Exists(ruta))
                {
                    byte[] actuales = File.ReadAllBytes(ruta);
                    if (MismosBytes(actuales, datos))
                    {
                        return;
                    }
                }

                Directory.CreateDirectory(baseDir);
                string temporal = ruta + ".tmp";
                File.WriteAllBytes(temporal, datos);
                if (File.Exists(ruta))
                {
                    File.Delete(ruta);
                }
                File.Move(temporal, ruta);
            }
            catch
            {
                // El lanzador es una ayuda: si no se puede refrescar, se sigue con el que haya.
            }
        }

        private static bool MismosBytes(byte[] a, byte[] b)
        {
            if (a == null || b == null || a.Length != b.Length)
            {
                return false;
            }
            for (int i = 0; i < a.Length; i++)
            {
                if (a[i] != b[i])
                {
                    return false;
                }
            }
            return true;
        }

        /// <summary>
        /// Crea (o reemplaza) "RoNa.lnk" en el escritorio apuntando al lanzador estable.
        /// Devuelve null si fue bien o el texto del error.
        /// </summary>
        private static string CrearAccesoDirecto(string baseDir)
        {
            try
            {
                string escritorio = CarpetaEscritorio();
                if (string.IsNullOrEmpty(escritorio))
                {
                    return "Windows no indica cual es tu carpeta de escritorio.";
                }
                string lanzador = RutaLanzador(baseDir);
                if (!File.Exists(lanzador))
                {
                    return "No se encontro el lanzador de RoNa en:\n\n" + lanzador;
                }

                Directory.CreateDirectory(escritorio);
                string ruta = Path.Combine(escritorio, NombreAccesoDirecto);
                IShellLinkW enlace = (IShellLinkW)new ShellLink();
                try
                {
                    enlace.SetPath(lanzador);
                    enlace.SetWorkingDirectory(baseDir);
                    enlace.SetDescription("RoNa: abre la ultima version instalada");
                    enlace.SetIconLocation(lanzador, 0);
                    ((IPersistFile)enlace).Save(ruta, true);
                }
                finally
                {
                    Marshal.FinalReleaseComObject(enlace);
                }

                return File.Exists(ruta) ? null : "Windows no guardo el acceso directo.";
            }
            catch (Exception ex)
            {
                return "No se pudo crear el acceso directo:\n\n" + ex.Message;
            }
        }

        private static void Extraer(string destino, string version)
        {
            string parcial = destino + ".parcial";
            if (Directory.Exists(parcial))
            {
                Directory.Delete(parcial, true);
            }
            Directory.CreateDirectory(parcial);

            VentanaRona ventana = null;
            Bitmap icono = null;
            try
            {
                icono = CargarIcono();
                using (Stream recurso = Assembly.GetExecutingAssembly().GetManifestResourceStream(Recurso))
                {
                    if (recurso == null)
                    {
                        throw new InvalidOperationException("El autoextraible no contiene el paquete de RoNa.");
                    }

                    using (ZipArchive zip = new ZipArchive(recurso, ZipArchiveMode.Read))
                    {
                        string prefijo = PrefijoComun(zip);
                        int total = 0;
                        foreach (ZipArchiveEntry entrada in zip.Entries)
                        {
                            if (!string.IsNullOrEmpty(entrada.Name))
                            {
                                total++;
                            }
                        }
                        if (total == 0)
                        {
                            throw new InvalidOperationException("El paquete de RoNa esta vacio.");
                        }

                        ventana = new VentanaRona(version, total, icono);
                        icono = null; // la ventana pasa a ser la duena
                        ventana.ShowInTaskbar = true;
                        ventana.Show();
                        Application.DoEvents();
                        ventana.ActualizarProgreso(0, total);

                        string raiz = Path.GetFullPath(parcial);
                        string raizConSeparador = raiz.EndsWith(Path.DirectorySeparatorChar.ToString())
                            ? raiz
                            : raiz + Path.DirectorySeparatorChar;
                        int hechos = 0;

                        foreach (ZipArchiveEntry entrada in zip.Entries)
                        {
                            if (string.IsNullOrEmpty(entrada.Name))
                            {
                                continue;
                            }

                            string normalizada = entrada.FullName.Replace('\\', '/');
                            if (prefijo.Length > 0)
                            {
                                if (!normalizada.StartsWith(prefijo, StringComparison.OrdinalIgnoreCase))
                                {
                                    continue;
                                }
                                normalizada = normalizada.Substring(prefijo.Length);
                            }
                            if (normalizada.Length == 0)
                            {
                                continue;
                            }

                            string relativa = normalizada.Replace('/', Path.DirectorySeparatorChar);
                            string completo = Path.GetFullPath(Path.Combine(raiz, relativa));
                            if (!completo.StartsWith(raizConSeparador, StringComparison.OrdinalIgnoreCase))
                            {
                                throw new InvalidOperationException("El paquete contiene una ruta no valida: " + entrada.FullName);
                            }

                            string carpeta = Path.GetDirectoryName(completo);
                            if (!Directory.Exists(carpeta))
                            {
                                Directory.CreateDirectory(carpeta);
                            }

                            using (Stream origen = entrada.Open())
                            using (FileStream salida = new FileStream(completo, FileMode.Create, FileAccess.Write, FileShare.None))
                            {
                                origen.CopyTo(salida);
                            }

                            hechos++;
                            if (hechos % 4 == 0 || hechos == total)
                            {
                                ventana.ActualizarProgreso(hechos, total);
                            }
                        }
                    }
                }

                if (!File.Exists(Path.Combine(parcial, Ejecutable)) || !File.Exists(Path.Combine(parcial, Servidor)))
                {
                    throw new InvalidOperationException("El paquete extraido esta incompleto.");
                }

                if (ventana != null)
                {
                    ventana.TerminarExtraccion();
                    ventana.Dispose();
                    ventana = null;
                }

                if (Directory.Exists(destino))
                {
                    Directory.Delete(destino, true);
                }
                Directory.CreateDirectory(Path.GetDirectoryName(destino));
                Directory.Move(parcial, destino);
            }
            catch
            {
                if (ventana != null)
                {
                    try
                    {
                        ventana.TerminarExtraccion();
                    }
                    catch
                    {
                    }
                    ventana.Dispose();
                }
                if (icono != null)
                {
                    icono.Dispose();
                }
                try
                {
                    if (Directory.Exists(parcial))
                    {
                        Directory.Delete(parcial, true);
                    }
                }
                catch
                {
                }
                throw;
            }
        }

        private static string PrefijoComun(ZipArchive zip)
        {
            string prefijo = null;
            foreach (ZipArchiveEntry entrada in zip.Entries)
            {
                string nombre = entrada.FullName.Replace('\\', '/');
                int corte = nombre.IndexOf('/');
                if (corte <= 0)
                {
                    return string.Empty;
                }
                string primero = nombre.Substring(0, corte + 1);
                if (prefijo == null)
                {
                    prefijo = primero;
                }
                else if (!string.Equals(prefijo, primero, StringComparison.OrdinalIgnoreCase))
                {
                    return string.Empty;
                }
            }
            return prefijo ?? string.Empty;
        }
    }

    // Colores de la app (nativo-win/App.xaml).
    internal static class Paleta
    {
        public static readonly Color FondoArriba = Color.FromArgb(0x17, 0x10, 0x20);
        public static readonly Color FondoAbajo = Color.FromArgb(0x0B, 0x08, 0x0F);
        public static readonly Color Borde = Color.FromArgb(0x2C, 0x22, 0x36);
        public static readonly Color Texto = Color.FromArgb(0xFD, 0xF3, 0xE7);
        public static readonly Color TextoDim = Color.FromArgb(0xB5, 0xA7, 0xBD);
        public static readonly Color TextoMuted = Color.FromArgb(0x81, 0x74, 0x8C);
        public static readonly Color Acento = Color.FromArgb(0xFF, 0x6A, 0x3D);
        public static readonly Color AcentoClaro = Color.FromArgb(0xFF, 0x8A, 0x4A);
        public static readonly Color AcentoFuerte = Color.FromArgb(0xF4, 0x55, 0x2A);
        public static readonly Color TintaSobreAcento = Color.FromArgb(0x1B, 0x0D, 0x07);
        public static readonly Color Elevada = Color.FromArgb(0x20, 0x18, 0x27);
        public static readonly Color Hover = Color.FromArgb(0x26, 0x1C, 0x31);
        public static readonly Color FondoPresionado = Color.FromArgb(0x17, 0x11, 0x1F);
        public static readonly Color BordeBoton = Color.FromArgb(0x3A, 0x2C, 0x46);
        public static readonly Color BordeHover = Color.FromArgb(0x57, 0x41, 0x5F);
        public static readonly Color Pista = Color.FromArgb(0x20, 0x18, 0x27);
        public static readonly Color Exito = Color.FromArgb(0x5E, 0xD3, 0x9B);
        public static readonly Color FondoExito = Color.FromArgb(0x14, 0x23, 0x1D);
        public static readonly Color BordeExito = Color.FromArgb(0x2C, 0x5A, 0x47);
    }

    internal static class Dibujo
    {
        public static GraphicsPath FormaRedonda(Rectangle r, float radio)
        {
            GraphicsPath p = new GraphicsPath();
            float d = Math.Max(1f, radio * 2f);
            if (d > r.Width)
            {
                d = r.Width;
            }
            if (d > r.Height)
            {
                d = r.Height;
            }
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        public static bool ExisteFamilia(string nombre)
        {
            try
            {
                using (FontFamily familia = new FontFamily(nombre))
                {
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }
    }

    internal sealed class VentanaRona : Form
    {
        private const int Ancho = 480;
        private const int Alto = 372;
        private const int BotonesY = 256;
        private const int BotonAlto = 46;
        private const int Margen = 32;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        private readonly string version;
        private readonly float escala;
        private readonly float factorTexto;
        private readonly Bitmap icono;
        private readonly Font fuenteTitulo;
        private readonly Font fuenteVersion;
        private readonly Font fuenteCabecera;
        private readonly Font fuenteListo;
        private readonly Font fuenteCuerpo;
        private readonly Font fuenteCuerpoGrande;
        private readonly Font fuenteEstado;
        private readonly Font fuentePorcentaje;
        private readonly Font fuenteBoton;
        private readonly Font fuenteNota;
        private readonly BotonRona botonIcono;
        private readonly BotonRona botonAbrir;
        private Rectangle rectCerrar;
        private bool hoverCerrar;
        private bool extraiendo;
        private bool iconoColocado;
        private bool cierreSolicitado;
        private int total;
        private int hechos;
        private Func<string> alColocarIcono;

        public VentanaRona(string version, int total, Bitmap icono)
        {
            this.version = version;
            this.total = total;
            this.hechos = 0;
            this.icono = icono;
            this.extraiendo = total > 0;

            Text = "RoNa " + version;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ShowInTaskbar = true;
            MaximizeBox = false;
            MinimizeBox = false;
            KeyPreview = true;
            TopMost = true;
            BackColor = Paleta.FondoAbajo;
            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
            }

            using (Graphics g = Graphics.FromHwnd(IntPtr.Zero))
            {
                escala = g.DpiX / 96f;
            }
            factorTexto = 1f;
            ClientSize = new Size(S(Ancho), S(Alto));
            MinimumSize = Size;
            MaximumSize = Size;

            SetStyle(
                ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint
                | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw,
                true);

            bool seminegritaReal = Dibujo.ExisteFamilia("Segoe UI Semibold");
            string familiaSemi = seminegritaReal ? "Segoe UI Semibold" : "Segoe UI";
            FontStyle estiloSemi = seminegritaReal ? FontStyle.Regular : FontStyle.Bold;
            string familiaTexto = Dibujo.ExisteFamilia("Segoe UI Variable Text") ? "Segoe UI Variable Text" : "Segoe UI";

            fuenteTitulo = new Font(familiaSemi, 26f * factorTexto, estiloSemi, GraphicsUnit.Point);
            fuenteVersion = new Font(familiaTexto, 10.5f * factorTexto, FontStyle.Regular, GraphicsUnit.Point);
            fuenteCabecera = new Font(familiaSemi, 15f * factorTexto, estiloSemi, GraphicsUnit.Point);
            fuenteListo = new Font(familiaSemi, 21f * factorTexto, estiloSemi, GraphicsUnit.Point);
            fuenteCuerpo = new Font(familiaTexto, 10.5f * factorTexto, FontStyle.Regular, GraphicsUnit.Point);
            fuenteCuerpoGrande = new Font(familiaTexto, 11.5f * factorTexto, FontStyle.Regular, GraphicsUnit.Point);
            fuenteEstado = new Font(familiaTexto, 9.5f * factorTexto, FontStyle.Regular, GraphicsUnit.Point);
            fuentePorcentaje = new Font(familiaSemi, 10.5f * factorTexto, estiloSemi, GraphicsUnit.Point);
            fuenteBoton = new Font(familiaSemi, 10f * factorTexto, estiloSemi, GraphicsUnit.Point);
            fuenteNota = new Font(familiaTexto, 9f * factorTexto, FontStyle.Regular, GraphicsUnit.Point);

            botonAbrir = new BotonRona();
            botonAbrir.Estilo = BotonRona.EstiloPrimario;
            botonAbrir.Icono = BotonRona.IconoPlay;
            botonAbrir.Text = "Abrir RoNa";
            botonAbrir.Font = fuenteBoton;
            botonAbrir.Visible = false;
            botonAbrir.Click += delegate
            {
                cierreSolicitado = true;
                Close();
            };
            Controls.Add(botonAbrir);

            botonIcono = new BotonRona();
            botonIcono.Estilo = BotonRona.EstiloSecundario;
            botonIcono.Icono = BotonRona.IconoEscritorio;
            botonIcono.Text = "Colocar icono en el escritorio";
            botonIcono.Font = fuenteBoton;
            botonIcono.Visible = false;
            botonIcono.Click += delegate
            {
                string error = alColocarIcono != null ? alColocarIcono() : "No se pudo crear el acceso directo.";
                if (error == null)
                {
                    iconoColocado = true;
                    AplicarEstadoIcono();
                    botonAbrir.Focus();
                    Invalidate();
                }
                else
                {
                    MessageBox.Show(this, error, "RoNa", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            };
            Controls.Add(botonIcono);
        }

        public bool AbrirSolicitado
        {
            get { return cierreSolicitado; }
        }

        public void ConfigurarListo(bool colocado, Func<string> colocarIcono)
        {
            extraiendo = false;
            iconoColocado = colocado;
            alColocarIcono = colocarIcono;
            botonAbrir.Visible = true;
            botonIcono.Visible = true;
            AplicarEstadoIcono();
            ColocarBotones();
            AcceptButton = botonAbrir;
            ActiveControl = botonAbrir;
            botonAbrir.Focus();
            Invalidate();
        }

        private void AplicarEstadoIcono()
        {
            if (iconoColocado)
            {
                botonIcono.Estilo = BotonRona.EstiloColocado;
                botonIcono.Icono = BotonRona.IconoCheck;
                botonIcono.Text = "Icono colocado en el escritorio";
                botonIcono.Enabled = false;
            }
            else
            {
                botonIcono.Estilo = BotonRona.EstiloSecundario;
                botonIcono.Icono = BotonRona.IconoEscritorio;
                botonIcono.Text = "Colocar icono en el escritorio";
                botonIcono.Enabled = true;
            }
        }

        public void ActualizarProgreso(int hechos, int total)
        {
            this.hechos = hechos;
            this.total = total;
            if (!IsDisposed)
            {
                Invalidate();
                Update();
                Application.DoEvents();
            }
        }

        public void TerminarExtraccion()
        {
            extraiendo = false;
            Close();
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            AplicarForma();
            ColocarBotones();
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            AplicarForma();
            ColocarBotones();
        }

        private void AplicarForma()
        {
            if (Width <= 0 || Height <= 0)
            {
                return;
            }
            using (GraphicsPath p = Dibujo.FormaRedonda(new Rectangle(0, 0, Width, Height), S(16)))
            {
                Region anterior = Region;
                Region = new Region(p);
                if (anterior != null)
                {
                    anterior.Dispose();
                }
            }
        }

        private int S(float v)
        {
            return (int)Math.Round(v * escala);
        }

        private Color ColorDeFondo(int y)
        {
            float t = Math.Max(0f, Math.Min(1f, (float)y / Math.Max(1, Height)));
            return Color.FromArgb(
                (int)Math.Round(Paleta.FondoArriba.R + (Paleta.FondoAbajo.R - Paleta.FondoArriba.R) * t),
                (int)Math.Round(Paleta.FondoArriba.G + (Paleta.FondoAbajo.G - Paleta.FondoArriba.G) * t),
                (int)Math.Round(Paleta.FondoArriba.B + (Paleta.FondoAbajo.B - Paleta.FondoArriba.B) * t));
        }

        private void ColocarBotones()
        {
            if (botonAbrir == null || ClientSize.Width <= 0)
            {
                return;
            }
            int alto = S(BotonAlto);
            int y = S(BotonesY);
            int derecha = ClientSize.Width - S(Margen);
            int separacion = S(10);

            int anchoAbrir = Math.Max(S(138), botonAbrir.AnchoPreferido());
            botonAbrir.Bounds = new Rectangle(derecha - anchoAbrir, y, anchoAbrir, alto);

            int anchoIcono = Math.Max(S(244), botonIcono.AnchoPreferido());
            int maximoIcono = botonAbrir.Left - separacion - S(Margen);
            if (anchoIcono > maximoIcono)
            {
                anchoIcono = maximoIcono;
            }
            botonIcono.Bounds = new Rectangle(S(Margen), y, anchoIcono, alto);

            Color fondoBotones = ColorDeFondo(y + alto / 2);
            botonIcono.ColorFondo = fondoBotones;
            botonAbrir.ColorFondo = fondoBotones;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;

            Rectangle fondo = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height);
            using (LinearGradientBrush pincel = new LinearGradientBrush(
                new Rectangle(0, 0, fondo.Width, fondo.Height + 1),
                Paleta.FondoArriba, Paleta.FondoAbajo, LinearGradientMode.Vertical))
            {
                g.FillRectangle(pincel, fondo);
            }

            using (GraphicsPath borde = Dibujo.FormaRedonda(new Rectangle(0, 0, fondo.Width - 1, fondo.Height - 1), S(16)))
            using (Pen lapiz = new Pen(Paleta.Borde, Math.Max(1f, escala)))
            {
                g.DrawPath(lapiz, borde);
            }

            Rectangle areaIcono = new Rectangle(S(Margen), S(30), S(68), S(68));
            if (icono != null)
            {
                g.DrawImage(icono, areaIcono);
            }
            else
            {
                using (GraphicsPath forma = Dibujo.FormaRedonda(areaIcono, S(16)))
                using (SolidBrush relleno = new SolidBrush(Paleta.Acento))
                {
                    g.FillPath(relleno, forma);
                }
            }

            Texto(g, "RoNa", fuenteTitulo, Paleta.Texto, S(114), S(20));

            using (SolidBrush punto = new SolidBrush(Paleta.Acento))
            {
                g.FillEllipse(punto, S(117), S(80), S(7), S(7));
            }
            Texto(g, "Versi\u00f3n " + version, fuenteVersion, Paleta.TextoDim, S(131), S(74));

            PintarCerrar(g);

            if (extraiendo)
            {
                PintarExtraccion(g);
            }
            else
            {
                PintarListo(g);
            }
        }

        private void PintarCerrar(Graphics g)
        {
            rectCerrar = new Rectangle(ClientSize.Width - S(Margen) - S(28), S(24), S(28), S(28));
            if (extraiendo)
            {
                return;
            }
            if (hoverCerrar)
            {
                using (GraphicsPath forma = Dibujo.FormaRedonda(rectCerrar, S(8)))
                using (SolidBrush relleno = new SolidBrush(Paleta.Elevada))
                {
                    g.FillPath(relleno, forma);
                }
            }
            Color color = hoverCerrar ? Paleta.Texto : Paleta.TextoMuted;
            float cx = rectCerrar.X + rectCerrar.Width / 2f;
            float cy = rectCerrar.Y + rectCerrar.Height / 2f;
            float d = S(4.5f);
            using (Pen lapiz = new Pen(color, 1.7f * Math.Max(1f, escala)))
            {
                lapiz.StartCap = LineCap.Round;
                lapiz.EndCap = LineCap.Round;
                g.DrawLine(lapiz, cx - d, cy - d, cx + d, cy + d);
                g.DrawLine(lapiz, cx + d, cy - d, cx - d, cy + d);
            }
        }

        private void PintarExtraccion(Graphics g)
        {
            float fraccion = total > 0 ? Math.Min(1f, (float)hechos / total) : 0f;
            int porcentaje = (int)Math.Round(fraccion * 100f);

            Texto(g, "Preparando RoNa", fuenteCabecera, Paleta.Texto, S(Margen), S(136));
            Texto(g, "Solo hace falta esta primera vez. Tardar\u00e1 unos segundos.", fuenteCuerpo, Paleta.TextoDim, S(Margen), S(172));

            int yEstado = S(254);
            Texto(g, "Extrayendo archivos\u2026  " + hechos + " de " + total, fuenteEstado, Paleta.TextoMuted, S(Margen), yEstado + S(1));
            string marca = porcentaje + " %";
            SizeF tam = g.MeasureString(marca, fuentePorcentaje);
            using (SolidBrush relleno = new SolidBrush(Paleta.AcentoClaro))
            {
                g.DrawString(marca, fuentePorcentaje, relleno, ClientSize.Width - S(Margen) - tam.Width, yEstado - S(2));
            }

            Rectangle barra = new Rectangle(S(Margen), S(288), S(Ancho - Margen * 2), S(8));
            using (GraphicsPath pista = Dibujo.FormaRedonda(barra, S(4)))
            using (SolidBrush relleno = new SolidBrush(Paleta.Pista))
            {
                g.FillPath(relleno, pista);
            }
            if (fraccion > 0f)
            {
                int ancho = Math.Max(barra.Height, (int)Math.Round(barra.Width * fraccion));
                Rectangle rellenoRect = new Rectangle(barra.X, barra.Y, Math.Min(barra.Width, ancho), barra.Height);
                using (GraphicsPath progreso = Dibujo.FormaRedonda(rellenoRect, S(4)))
                using (LinearGradientBrush pincel = new LinearGradientBrush(
                    new Rectangle(barra.X - 1, barra.Y, barra.Width + 2, barra.Height + 1),
                    Paleta.AcentoFuerte, Paleta.AcentoClaro, LinearGradientMode.Horizontal))
                {
                    g.FillPath(pincel, progreso);
                }
            }

            Texto(g, "No cierres esta ventana.", fuenteNota, Paleta.TextoMuted, S(Margen), S(322));
        }

        private void PintarListo(Graphics g)
        {
            Texto(g, "Todo listo", fuenteListo, Paleta.Texto, S(Margen), S(130));
            Texto(g, "RoNa " + version + " ya est\u00e1 preparado en tu equipo.", fuenteCuerpoGrande, Paleta.TextoDim, S(Margen), S(178));
            Texto(g, "Puedes abrirlo ahora o dejar un acceso directo en el escritorio.", fuenteCuerpo, Paleta.TextoDim, S(Margen), S(204));

            if (iconoColocado)
            {
                Texto(g, "Ya puedes abrir RoNa desde el escritorio.", fuenteNota, Paleta.Exito, S(Margen), S(323));
            }
            else
            {
                Texto(g, "El acceso directo abre siempre la \u00faltima versi\u00f3n instalada.", fuenteNota, Paleta.TextoMuted, S(Margen), S(323));
            }
        }

        private void Texto(Graphics g, string texto, Font fuente, Color color, int x, int y)
        {
            using (SolidBrush pincel = new SolidBrush(color))
            {
                g.DrawString(texto, fuente, pincel, x, y);
            }
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            bool sobreCerrar = !extraiendo && rectCerrar.Contains(e.Location);
            if (sobreCerrar != hoverCerrar)
            {
                hoverCerrar = sobreCerrar;
                Cursor = hoverCerrar ? Cursors.Hand : Cursors.Default;
                Invalidate();
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (hoverCerrar)
            {
                hoverCerrar = false;
                Cursor = Cursors.Default;
                Invalidate();
            }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left)
            {
                return;
            }
            if (!extraiendo && rectCerrar.Contains(e.Location))
            {
                Close();
                return;
            }
            ReleaseCapture();
            SendMessage(Handle, 0xA1, 0x2, 0);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Escape && !extraiendo)
            {
                Close();
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (extraiendo)
            {
                e.Cancel = true;
                return;
            }
            base.OnFormClosing(e);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                fuenteTitulo.Dispose();
                fuenteVersion.Dispose();
                fuenteCabecera.Dispose();
                fuenteListo.Dispose();
                fuenteCuerpo.Dispose();
                fuenteCuerpoGrande.Dispose();
                fuenteEstado.Dispose();
                fuentePorcentaje.Dispose();
                fuenteBoton.Dispose();
                fuenteNota.Dispose();
                if (icono != null)
                {
                    icono.Dispose();
                }
            }
            base.Dispose(disposing);
        }
    }

    internal sealed class BotonRona : Button
    {
        public const int EstiloPrimario = 0;
        public const int EstiloSecundario = 1;
        public const int EstiloColocado = 2;
        public const int IconoNinguno = 0;
        public const int IconoPlay = 1;
        public const int IconoEscritorio = 2;
        public const int IconoCheck = 3;

        private readonly float escala;
        private bool hover;
        private bool presionado;
        private int estilo;
        private int icono;
        private Color colorFondo;

        public BotonRona()
        {
            SetStyle(
                ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint
                | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw
                | ControlStyles.Selectable,
                true);
            using (Graphics g = Graphics.FromHwnd(IntPtr.Zero))
            {
                escala = g.DpiX / 96f;
            }
            estilo = EstiloSecundario;
            icono = IconoNinguno;
            colorFondo = Paleta.FondoAbajo;
            TabStop = true;
            Cursor = Cursors.Hand;
        }

        public int Estilo
        {
            get { return estilo; }
            set { estilo = value; Invalidate(); }
        }

        public int Icono
        {
            get { return icono; }
            set { icono = value; Invalidate(); }
        }

        public Color ColorFondo
        {
            get { return colorFondo; }
            set { colorFondo = value; Invalidate(); }
        }

        private int S(float v)
        {
            return (int)Math.Round(v * escala);
        }

        public int AnchoPreferido()
        {
            int anchoTexto = TextRenderer.MeasureText(
                Text, Font, new Size(int.MaxValue, int.MaxValue),
                TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
            int extra = icono != IconoNinguno ? S(18) + S(9) : 0;
            return anchoTexto + extra + S(16) * 2;
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs pevent)
        {
            Graphics g = pevent.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(colorFondo);

            Rectangle r = new Rectangle(0, 0, Width - 1, Height - 1);
            float radio = S(10);
            Color texto;
            Color borde = Color.Transparent;

            if (estilo == EstiloPrimario)
            {
                using (GraphicsPath forma = Dibujo.FormaRedonda(r, radio))
                {
                    if (presionado)
                    {
                        using (SolidBrush relleno = new SolidBrush(Paleta.AcentoFuerte))
                        {
                            g.FillPath(relleno, forma);
                        }
                    }
                    else
                    {
                        Color izquierda = hover ? Paleta.AcentoClaro : Paleta.Acento;
                        Color derecha = hover ? Paleta.Acento : Paleta.AcentoFuerte;
                        using (LinearGradientBrush pincel = new LinearGradientBrush(
                            new Rectangle(0, 0, Width, Height + 1), izquierda, derecha, LinearGradientMode.Horizontal))
                        {
                            g.FillPath(pincel, forma);
                        }
                    }
                }
                texto = Paleta.TintaSobreAcento;
            }
            else if (estilo == EstiloColocado)
            {
                using (GraphicsPath forma = Dibujo.FormaRedonda(r, radio))
                using (SolidBrush relleno = new SolidBrush(Paleta.FondoExito))
                {
                    g.FillPath(relleno, forma);
                }
                borde = Paleta.BordeExito;
                texto = Paleta.Exito;
            }
            else
            {
                Color fondo = presionado ? Paleta.FondoPresionado : (hover && Enabled ? Paleta.Hover : Paleta.Elevada);
                using (GraphicsPath forma = Dibujo.FormaRedonda(r, radio))
                using (SolidBrush relleno = new SolidBrush(fondo))
                {
                    g.FillPath(relleno, forma);
                }
                borde = hover && Enabled ? Paleta.BordeHover : Paleta.BordeBoton;
                texto = Paleta.Texto;
            }

            if (borde != Color.Transparent)
            {
                using (GraphicsPath forma = Dibujo.FormaRedonda(r, radio))
                using (Pen lapiz = new Pen(borde, Math.Max(1f, escala)))
                {
                    g.DrawPath(lapiz, forma);
                }
            }

            if (Focused && Enabled)
            {
                Rectangle interior = Rectangle.Inflate(r, -S(3), -S(3));
                Color colorFoco = estilo == EstiloPrimario ? Color.FromArgb(150, 27, 13, 7) : Paleta.AcentoClaro;
                using (GraphicsPath forma = Dibujo.FormaRedonda(interior, Math.Max(2f, radio - S(3))))
                using (Pen lapiz = new Pen(colorFoco, 1.4f * Math.Max(1f, escala)))
                {
                    g.DrawPath(lapiz, forma);
                }
            }

            int tamIcono = S(18);
            int separacion = S(9);
            int anchoTexto = TextRenderer.MeasureText(
                Text, Font, new Size(int.MaxValue, int.MaxValue),
                TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
            bool hayIcono = icono != IconoNinguno;
            int anchoIcono = hayIcono ? tamIcono : 0;
            int total = anchoIcono + (hayIcono ? separacion : 0) + anchoTexto;
            int x = (Width - total) / 2;

            if (hayIcono)
            {
                Rectangle area = new Rectangle(x, (Height - tamIcono) / 2, tamIcono, tamIcono);
                if (icono == IconoPlay)
                {
                    DibujarPlay(g, area, texto);
                }
                else if (icono == IconoEscritorio)
                {
                    DibujarEscritorio(g, area, texto);
                }
                else if (icono == IconoCheck)
                {
                    DibujarCheck(g, area, texto);
                }
                x += tamIcono + separacion;
            }

            Rectangle areaTexto = new Rectangle(x, 0, Math.Max(1, Width - x), Height);
            TextRenderer.DrawText(
                g, Text, Font, areaTexto, texto,
                TextFormatFlags.NoPadding | TextFormatFlags.VerticalCenter
                | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
        }

        private void DibujarPlay(Graphics g, Rectangle area, Color color)
        {
            float s = area.Width / 18f;
            float x = area.X;
            float y = area.Y;
            PointF[] puntos = new PointF[]
            {
                new PointF(x + 4.5f * s, y + 2.5f * s),
                new PointF(x + 15f * s, y + 9f * s),
                new PointF(x + 4.5f * s, y + 15.5f * s),
            };
            using (SolidBrush relleno = new SolidBrush(color))
            {
                g.FillPolygon(relleno, puntos);
            }
        }

        private void DibujarEscritorio(Graphics g, Rectangle area, Color color)
        {
            float s = area.Width / 18f;
            float x = area.X;
            float y = area.Y;
            using (Pen lapiz = new Pen(color, 1.5f * Math.Max(1f, escala) * s))
            {
                lapiz.LineJoin = LineJoin.Round;
                lapiz.StartCap = LineCap.Round;
                lapiz.EndCap = LineCap.Round;
                Rectangle monitor = new Rectangle((int)(x + 1.5f * s), (int)(y + 2.5f * s), (int)(15f * s), (int)(10f * s));
                using (GraphicsPath forma = Dibujo.FormaRedonda(monitor, 2f * s))
                {
                    g.DrawPath(lapiz, forma);
                }
                g.DrawLine(lapiz, x + 9f * s, y + 12.5f * s, x + 9f * s, y + 15f * s);
                g.DrawLine(lapiz, x + 5.5f * s, y + 15.5f * s, x + 12.5f * s, y + 15.5f * s);
            }
        }

        private void DibujarCheck(Graphics g, Rectangle area, Color color)
        {
            float s = area.Width / 18f;
            float x = area.X;
            float y = area.Y;
            using (Pen lapiz = new Pen(color, 1.5f * Math.Max(1f, escala) * s))
            {
                lapiz.LineJoin = LineJoin.Round;
                lapiz.StartCap = LineCap.Round;
                lapiz.EndCap = LineCap.Round;
                g.DrawEllipse(lapiz, x + 1.5f * s, y + 1.5f * s, 15f * s, 15f * s);
                g.DrawLines(lapiz, new PointF[]
                {
                    new PointF(x + 5.2f * s, y + 9.2f * s),
                    new PointF(x + 8f * s, y + 12f * s),
                    new PointF(x + 12.8f * s, y + 6.4f * s),
                });
            }
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            hover = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            hover = false;
            presionado = false;
            Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs mevent)
        {
            base.OnMouseDown(mevent);
            if (mevent.Button == MouseButtons.Left)
            {
                presionado = true;
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs mevent)
        {
            base.OnMouseUp(mevent);
            presionado = false;
            Invalidate();
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            base.OnEnabledChanged(e);
            hover = false;
            presionado = false;
            Cursor = Enabled ? Cursors.Hand : Cursors.Default;
            Invalidate();
        }

        protected override void OnGotFocus(EventArgs e)
        {
            base.OnGotFocus(e);
            Invalidate();
        }

        protected override void OnLostFocus(EventArgs e)
        {
            base.OnLostFocus(e);
            presionado = false;
            Invalidate();
        }
    }

    // Acceso directo .lnk mediante las interfaces COM de Windows (no depende de WScript).
    [ComImport]
    [Guid("00021401-0000-0000-C000-000000000046")]
    internal class ShellLink
    {
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("000214F9-0000-0000-C000-000000000046")]
    internal interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder archivo, int max, IntPtr datos, int flags);
        void GetIDList(out IntPtr lista);
        void SetIDList(IntPtr lista);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder texto, int max);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string texto);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder carpeta, int max);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string carpeta);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder argumentos, int max);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string argumentos);
        void GetHotkey(out short tecla);
        void SetHotkey(short tecla);
        void GetShowCmd(out int comando);
        void SetShowCmd(int comando);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder ruta, int max, out int indice);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string ruta, int indice);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string ruta, int reservado);
        void Resolve(IntPtr ventana, int flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string archivo);
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("0000010b-0000-0000-C000-000000000046")]
    internal interface IPersistFile
    {
        void GetClassID(out Guid id);
        [PreserveSig]
        int IsDirty();
        void Load([MarshalAs(UnmanagedType.LPWStr)] string archivo, uint modo);
        void Save([MarshalAs(UnmanagedType.LPWStr)] string archivo, [MarshalAs(UnmanagedType.Bool)] bool recordar);
        void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string archivo);
        void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string archivo);
    }
}

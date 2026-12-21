// Autoextraible de RoNa para Windows x64.
//
// Lleva dentro el ZIP portable del cliente WinUI 3 como recurso incrustado
// (RonaPayload.zip). Al abrirlo por primera vez lo descomprime en
// %LOCALAPPDATA%\Programs\RoNa\<version> y arranca Rona.exe; en los siguientes
// arranques reutiliza la carpeta extraida y abre la app directamente.
//
// Se compila con csc.exe de .NET Framework 4.x desde empaquetar-winui.ps1
// (C# 5, sin caracteres no ASCII en el codigo fuente).
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("RoNa")]
[assembly: AssemblyProduct("RoNa")]
[assembly: AssemblyDescription("RoNa: autoextraible del cliente WinUI 3")]

namespace RonaAutoextraible
{
    internal static class Program
    {
        private const string Recurso = "RonaPayload.zip";
        private const string Ejecutable = "Rona.exe";
        private const string Servidor = "rona-servidor.exe";
        private const string Icono = "Assets\\AppIcon.ico";

        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string version = RonaGenerado.Version;
            string destino = Destino(version);
            string exe = Path.Combine(destino, Ejecutable);

            try
            {
                if (!EstaCompleto(destino))
                {
                    Extraer(destino, version);
                }

                ProcessStartInfo inicio = new ProcessStartInfo(exe);
                inicio.WorkingDirectory = destino;
                inicio.UseShellExecute = true;
                Process.Start(inicio);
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

        private static string Destino(string version)
        {
            string forzado = Environment.GetEnvironmentVariable("RONA_AUTOEXTRAIBLE_DESTINO");
            if (!string.IsNullOrEmpty(forzado))
            {
                return Path.GetFullPath(forzado);
            }

            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            return Path.Combine(Path.Combine(Path.Combine(local, "Programs"), "RoNa"), version);
        }

        private static bool EstaCompleto(string destino)
        {
            return File.Exists(Path.Combine(destino, Ejecutable))
                && File.Exists(Path.Combine(destino, Servidor))
                && File.Exists(Path.Combine(destino, Icono));
        }

        private static void Extraer(string destino, string version)
        {
            string parcial = destino + ".parcial";
            if (Directory.Exists(parcial))
            {
                Directory.Delete(parcial, true);
            }
            Directory.CreateDirectory(parcial);

            Form ventana = null;
            try
            {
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

                        ProgressBar barra;
                        ventana = CrearVentana(version, total, out barra);
                        ventana.Show();
                        Application.DoEvents();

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
                            if (hechos % 5 == 0 || hechos == total)
                            {
                                barra.Value = Math.Min(barra.Maximum, hechos);
                                barra.Refresh();
                                Application.DoEvents();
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
                    ventana.Close();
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
                    ventana.Close();
                    ventana.Dispose();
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

        private static Form CrearVentana(string version, int total, out ProgressBar barra)
        {
            Form form = new Form();
            form.Text = "RoNa " + version;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.StartPosition = FormStartPosition.CenterScreen;
            form.MaximizeBox = false;
            form.MinimizeBox = false;
            form.ControlBox = false;
            form.ClientSize = new Size(420, 86);
            form.ShowInTaskbar = true;
            form.TopMost = true;

            Label etiqueta = new Label();
            etiqueta.Text = "Preparando RoNa " + version + " (solo la primera vez)...";
            etiqueta.AutoSize = false;
            etiqueta.Location = new Point(16, 16);
            etiqueta.Size = new Size(388, 22);
            etiqueta.TextAlign = ContentAlignment.MiddleLeft;
            form.Controls.Add(etiqueta);

            barra = new ProgressBar();
            barra.Minimum = 0;
            barra.Maximum = total;
            barra.Location = new Point(16, 48);
            barra.Size = new Size(388, 22);
            barra.Style = ProgressBarStyle.Continuous;
            form.Controls.Add(barra);
            return form;
        }
    }
}

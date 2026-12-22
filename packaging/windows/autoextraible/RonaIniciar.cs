// Lanzador estable de RoNa para los accesos directos (escritorio, barra de tareas, Inicio).
//
// El autoextraible lo copia en %LOCALAPPDATA%\Programs\RoNa\Iniciar RoNa.exe y los accesos
// directos apuntan a el, nunca a una version concreta: al actualizar se borran las carpetas
// viejas y el acceso directo sigue funcionando porque este lanzador abre siempre la version
// mas nueva instalada.
//
// Se compila con csc.exe de .NET Framework 4.x desde empaquetar-winui.ps1
// (C# 5, sin caracteres no ASCII en el codigo fuente).
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("RoNa")]
[assembly: AssemblyProduct("RoNa")]
[assembly: AssemblyDescription("RoNa: lanzador de la ultima version instalada")]

namespace RonaIniciar
{
    public static class Program
    {
        private const string Ejecutable = "Rona.exe";
        private const string Servidor = "rona-servidor.exe";

        [STAThread]
        public static int Main(string[] args)
        {
            string baseDir = Environment.GetEnvironmentVariable("RONA_INSTALACIONES_DIR");
            if (string.IsNullOrEmpty(baseDir))
            {
                string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                baseDir = Path.Combine(Path.Combine(local, "Programs"), "RoNa");
            }

            string exe = ElegirEjecutable(baseDir);
            if (exe == null)
            {
                MessageBox.Show(
                    "No se encontro ninguna version instalada de RoNa en:\n\n" + baseDir
                    + "\n\nVuelve a abrir el autoextraible de RoNa para instalarla.",
                    "RoNa",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
                return 1;
            }

            try
            {
                ProcessStartInfo inicio = new ProcessStartInfo(exe);
                inicio.WorkingDirectory = Path.GetDirectoryName(exe);
                inicio.UseShellExecute = true;
                Process.Start(inicio);
                return 0;
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "No se pudo abrir RoNa:\n\n" + ex.Message,
                    "RoNa",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }
        }

        /// <summary>
        /// Devuelve el Rona.exe de la version mas nueva que este completa dentro de la carpeta
        /// oficial, o null si no hay ninguna. Las carpetas que no son una version (Updates,
        /// restos ".parcial", carpetas ajenas) se ignoran.
        /// </summary>
        public static string ElegirEjecutable(string baseDir)
        {
            try
            {
                if (string.IsNullOrEmpty(baseDir) || !Directory.Exists(baseDir))
                {
                    return null;
                }

                Version mejor = null;
                string mejorRuta = null;
                foreach (string dir in Directory.EnumerateDirectories(baseDir))
                {
                    Version version;
                    if (!Version.TryParse(Path.GetFileName(dir), out version))
                    {
                        continue;
                    }

                    string exe = Path.Combine(dir, Ejecutable);
                    if (!File.Exists(exe) || !File.Exists(Path.Combine(dir, Servidor)))
                    {
                        continue;
                    }

                    if (mejor == null || version > mejor)
                    {
                        mejor = version;
                        mejorRuta = exe;
                    }
                }
                return mejorRuta;
            }
            catch
            {
                return null;
            }
        }
    }
}

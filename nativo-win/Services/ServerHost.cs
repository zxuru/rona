using System.Diagnostics;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace RonaWin.Services;

public sealed record ServerReady(string BaseUrl, string Cookie);

/// <summary>
/// Lanza el servidor Bun local (o usa el empaquetado junto al .exe), lee la línea
/// RONA_BOOT y canjea el token de arranque por la cookie de sesión.
/// Sin WebView: el cliente WinUI habla HTTP directamente.
/// </summary>
public sealed class ServerHost : IDisposable
{
    private readonly object _lock = new();
    private Process? _process;
    private IntPtr _job = IntPtr.Zero;
    private readonly StringBuilder _errores = new();
    private string? _baseUrl;
    private string? _cookie;

    public string? ErrorServidor
    {
        get { lock (_lock) return _errores.ToString().Trim(); }
    }

    public bool HayProceso
    {
        get { lock (_lock) return _process is { HasExited: false }; }
    }

    public async Task<ServerReady> StartAsync(string? urlExterna = null, CancellationToken ct = default)
    {
        Stop();
        var url = !string.IsNullOrWhiteSpace(urlExterna)
            ? urlExterna
            : Environment.GetEnvironmentVariable("RONA_NATIVA_URL")?.Trim();

        if (string.IsNullOrWhiteSpace(url))
        {
            IniciarProceso(out var arranqueUrl);
            url = arranqueUrl;
        }

        if (string.IsNullOrWhiteSpace(url))
            throw new InvalidOperationException("No se pudo lanzar el servidor local de RoNa.");

        var listo = await CanjearUrlAsync(url!, ct).ConfigureAwait(false);
        _baseUrl = listo.BaseUrl;
        _cookie = listo.Cookie;
        return listo;
    }

    private void IniciarProceso(out string? urlArranque)
    {
        urlArranque = null;

        var empaquetado = BuscarServidorEmpaquetado();
        string fileName;
        string arguments;
        string workingDirectory;

        if (empaquetado is not null)
        {
            fileName = empaquetado;
            arguments = "--no-open";
            workingDirectory = Path.GetDirectoryName(empaquetado)!;
        }
        else
        {
            var raiz = BuscarRaizProyecto()
                ?? throw new InvalidOperationException(
                    "No encuentro el servidor de RoNa. Define RONA_RAIZ o ejecuta desde el repositorio.");
            var bun = BuscarBun()
                ?? throw new InvalidOperationException(
                    "No encuentro `bun` en el PATH ni el servidor empaquetado. Instala Bun o usa el paquete de RoNa.");
            fileName = bun;
            arguments = $"run \"{Path.Combine(raiz, "packages", "cli", "src", "index.ts")}\" --no-open";
            workingDirectory = raiz;
        }

        const int intentos = 4;
        for (var intento = 0; intento < intentos; intento++)
        {
            _errores.Clear();
            GuardarJob(CrearJobObject());

            var psi = new ProcessStartInfo
            {
                FileName = fileName,
                Arguments = arguments,
                WorkingDirectory = workingDirectory,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardInput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };

            var process = new Process { StartInfo = psi, EnableRaisingEvents = true };
            process.ErrorDataReceived += (_, e) =>
            {
                if (string.IsNullOrEmpty(e.Data)) return;
                lock (_lock)
                {
                    if (_errores.Length > 4000) _errores.Remove(0, _errores.Length - 2000);
                    _errores.AppendLine(e.Data);
                }
            };
            process.Exited += (_, _) =>
            {
                // Si no se pidió detener, el error de salida queda en _errores y la lectura
                // de RONA_BOOT termina sin URL.
            };

            if (!process.Start())
                throw new InvalidOperationException("No se pudo iniciar el proceso del servidor.");

            process.BeginErrorReadLine();

            lock (_lock) _process = process;
            AsignarJobObject(process);

            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            try
            {
                while (!cts.IsCancellationRequested)
                {
                    var tareaLectura = process.StandardOutput.ReadLineAsync(cts.Token).AsTask();
                    var linea = tareaLectura.GetAwaiter().GetResult();
                    if (linea is null) break;
                    if (!linea.StartsWith("RONA_BOOT ", StringComparison.Ordinal)) continue;

                    using var doc = JsonDocument.Parse(linea["RONA_BOOT ".Length..]);
                    if (doc.RootElement.TryGetProperty("url", out var prop))
                    {
                        urlArranque = prop.GetString();
                        if (!string.IsNullOrWhiteSpace(urlArranque)) return;
                    }
                }
            }
            catch (OperationCanceledException)
            {
                Stop();
                throw new InvalidOperationException("El servidor tardó demasiado en arrancar.");
            }

            var detalle = ErrorServidor;
            var codigo = process.HasExited ? process.ExitCode : (int?)null;
            Stop();

            // SQLite puede devolver "unable to open database file" un instante si
            // otra ventana de RoNa se está cerrando o el antivirus acaba de tocar
            // el archivo. Se reintenta antes de rendirse; si el fallo sigue al
            // agotar los intentos, se enseña un mensaje que se puede accionar.
            if (intento + 1 < intentos && PareceFalloDeBase(detalle))
            {
                Thread.Sleep(700 * (intento + 1));
                continue;
            }

            if (PareceFalloDeBase(detalle))
            {
                throw new InvalidOperationException(
                    "No se pudo abrir la base de datos de RoNa. Si hay otra ventana de RoNa abierta o un servidor de pruebas en marcha, ciérrala y pulsa Reintentar.");
            }

            throw new InvalidOperationException(string.IsNullOrWhiteSpace(detalle)
                ? $"El servidor se cerró antes de arrancar (código {codigo?.ToString() ?? "?"})."
                : $"El servidor se cerró antes de arrancar: {ÚltimaLinea(detalle)}");
        }
    }

    /// <summary>
    /// Reconoce los errores de SQLite que suelen ser pasajeros al abrir la base.
    /// </summary>
    private static bool PareceFalloDeBase(string? detalle) =>
        detalle is not null &&
        (detalle.Contains("unable to open database file", StringComparison.OrdinalIgnoreCase) ||
         detalle.Contains("database is locked", StringComparison.OrdinalIgnoreCase) ||
         detalle.Contains("database is busy", StringComparison.OrdinalIgnoreCase) ||
         detalle.Contains("SQLITE_BUSY", StringComparison.OrdinalIgnoreCase) ||
         detalle.Contains("readonly", StringComparison.OrdinalIgnoreCase) ||
         detalle.Contains("read-only", StringComparison.OrdinalIgnoreCase) ||
         detalle.Contains("sólo lectura", StringComparison.OrdinalIgnoreCase));

    private static string ÚltimaLinea(string texto)
    {
        var lineas = texto.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return lineas.Length == 0 ? texto : lineas[^1];
    }

    private static async Task<ServerReady> CanjearUrlAsync(string url, CancellationToken ct)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var destino) || string.IsNullOrEmpty(destino.Host))
            throw new InvalidOperationException("La dirección del servidor no es válida.");

        using var handler = new HttpClientHandler { AllowAutoRedirect = false };
        using var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(10) };
        using var response = await client.GetAsync(destino, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);

        string? cookie = null;
        if (response.Headers.TryGetValues("Set-Cookie", out var cookies))
        {
            foreach (var valor in cookies)
            {
                var primera = valor.Split(';', 2)[0].Trim();
                if (primera.StartsWith("nn_session=", StringComparison.Ordinal))
                {
                    cookie = primera;
                    break;
                }
            }
        }

        if (cookie is null)
        {
            if ((int)response.StatusCode == 401)
                throw new InvalidOperationException("El enlace de arranque ya no es válido. Reinicia la aplicación.");
            throw new InvalidOperationException($"El servidor no devolvió una sesión (HTTP {(int)response.StatusCode}).");
        }

        var baseUrl = $"{destino.Scheme}://{destino.Authority}";
        return new ServerReady(baseUrl, cookie);
    }

    public void Stop()
    {
        Process? process;
        lock (_lock)
        {
            process = _process;
            _process = null;
        }

        if (process is not null)
        {
            try
            {
                if (!process.HasExited)
                {
                    // El CLI escucha `shutdown` por la entrada estándar para cerrar ordenado.
                    try
                    {
                        process.StandardInput.WriteLine("shutdown");
                        process.StandardInput.Close();
                    }
                    catch { /* el proceso ya pudo cerrar su pipe */ }

                    if (!process.WaitForExit(4000))
                    {
                        try { process.Kill(entireProcessTree: true); } catch { }
                        process.WaitForExit(1500);
                    }
                }
            }
            catch { }
            finally
            {
                process.Dispose();
            }
        }

        LiberarJobObject();
    }

    private static string? BuscarRaizProyecto()
    {
        static bool Valida(string? ruta) =>
            !string.IsNullOrWhiteSpace(ruta) &&
            File.Exists(Path.Combine(ruta!, "packages", "cli", "src", "index.ts"));

        var porEntorno = Environment.GetEnvironmentVariable("RONA_RAIZ");
        if (Valida(porEntorno)) return Path.GetFullPath(porEntorno!);

        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        for (var nivel = 0; nivel < 9 && dir is not null; nivel++)
        {
            if (Valida(dir.FullName)) return dir.FullName;
            dir = dir.Parent;
        }
        return null;
    }

    private static string? BuscarServidorEmpaquetado()
    {
        static bool Valido(string? ruta) => !string.IsNullOrWhiteSpace(ruta) && File.Exists(ruta);

        var porEntorno = Environment.GetEnvironmentVariable("RONA_SERVIDOR")?.Trim();
        if (Valido(porEntorno)) return Path.GetFullPath(porEntorno!);

        var dir = AppContext.BaseDirectory;
        foreach (var candidato in new[]
                 {
                     Path.Combine(dir, "rona-servidor.exe"),
                     Path.Combine(dir, "..", "lib", "rona", "rona-servidor.exe"),
                     Path.Combine(dir, "..", "libexec", "rona", "rona-servidor.exe"),
                 })
        {
            if (Valido(candidato)) return Path.GetFullPath(candidato);
        }
        return null;
    }

    private static string? BuscarBun()
    {
        var nombre = OperatingSystem.IsWindows() ? "bun.exe" : "bun";
        var path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (var dir in path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            var candidato = Path.Combine(dir.Trim(), nombre);
            if (File.Exists(candidato)) return candidato;
        }
        var perfil = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".bun", "bin", nombre);
        return File.Exists(perfil) ? perfil : null;
    }

    // --- Job Object de Windows: el servidor muere si el cliente muere de golpe ---

    private static IntPtr CrearJobObject()
    {
        if (!OperatingSystem.IsWindows()) return IntPtr.Zero;
        var job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return IntPtr.Zero;

        var limites = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            BasicLimitInformation = new JOBOBJECT_BASIC_LIMIT_INFORMATION
            {
                LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            },
        };
        var tam = Marshal.SizeOf<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>();
        var ptr = Marshal.AllocHGlobal(tam);
        try
        {
            Marshal.StructureToPtr(limites, ptr, false);
            if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, ptr, (uint)tam))
            {
                CloseHandle(job);
                return IntPtr.Zero;
            }
        }
        finally
        {
            Marshal.FreeHGlobal(ptr);
        }
        return job;
    }

    private void GuardarJob(IntPtr job)
    {
        LiberarJobObject();
        _job = job;
    }

    private void AsignarJobObject(Process process)
    {
        if (_job == IntPtr.Zero || !OperatingSystem.IsWindows()) return;
        if (!AssignProcessToJobObject(_job, process.Handle))
        {
            Debug.WriteLine($"[RoNa] No se pudo asociar el servidor al Job Object (error {Marshal.GetLastWin32Error()}).");
        }
    }

    private void LiberarJobObject()
    {
        if (_job != IntPtr.Zero)
        {
            CloseHandle(_job);
            _job = IntPtr.Zero;
        }
    }

    private const int JobObjectExtendedLimitInformation = 9;
    private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct IO_COUNTERS
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string? lpName);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr hJob, int infoClass, IntPtr lpInfo, uint cbInfo);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    public void Dispose() => Stop();
}

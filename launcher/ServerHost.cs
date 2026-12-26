using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;

namespace Torii;

/// The local server that loads the Android extensions (Suwayomi), started hidden behind the Torii window.
internal sealed class ServerHost : IDisposable
{
    public static readonly string AppDir = AppContext.BaseDirectory;
    public static readonly string DataDir =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Torii", "data");

    public static readonly string BackupDir =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Torii");

    private const string DefaultStore = "https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb";

    private Process? process;
    public int Port { get; private set; } = 4567;
    public string BaseUrl => $"http://127.0.0.1:{Port}";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(10) };

    private static int FreePort(int preferred)
    {
        for (var port = preferred; port < preferred + 50; port++)
        {
            try
            {
                var listener = new TcpListener(IPAddress.Loopback, port);
                listener.Start();
                listener.Stop();
                return port;
            }
            catch (SocketException)
            {
            }
        }
        return preferred;
    }

    private void WriteConfig()
    {
        Directory.CreateDirectory(DataDir);
        Directory.CreateDirectory(BackupDir);
        var conf = new StringBuilder()
            .AppendLine("server.ip = \"127.0.0.1\"")
            .AppendLine($"server.port = {Port}")
            .AppendLine("server.webUIFlavor = \"Custom\"")
            .AppendLine("server.webUIInterface = \"browser\"")
            .AppendLine("server.initialOpenInBrowserEnabled = false")
            .AppendLine("server.systemTrayEnabled = false")
            .AppendLine("server.webUIUpdateCheckInterval = 0")
            .AppendLine("server.globalUpdateInterval = 12")
            .AppendLine($"server.backupPath = \"{BackupDir.Replace('\\', '/')}\"")
            .AppendLine("server.backupInterval = 1")
            .AppendLine("server.backupTTL = 7")
            .AppendLine("server.debugLogsEnabled = false");
        File.WriteAllText(Path.Combine(DataDir, "server.conf"), conf.ToString());
    }

    /// The Torii interface goes where the server serves its web interface from.
    private static void CopyInterface()
    {
        var from = Path.Combine(AppDir, "ui");
        var to = Path.Combine(DataDir, "webUI");
        if (Directory.Exists(to)) Directory.Delete(to, true);
        Directory.CreateDirectory(to);
        foreach (var file in Directory.GetFiles(from, "*", SearchOption.AllDirectories))
        {
            var target = Path.Combine(to, Path.GetRelativePath(from, file));
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            File.Copy(file, target, true);
        }
    }

    public async Task StartAsync(IProgress<string> progress)
    {
        Port = FreePort(4567);
        WriteConfig();
        CopyInterface();

        var java = Path.Combine(AppDir, "jre", "bin", "javaw.exe");
        var jar = Directory.GetFiles(Path.Combine(AppDir, "server"), "*.jar").First();
        var info = new ProcessStartInfo(java)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            WorkingDirectory = DataDir,
        };
        info.ArgumentList.Add("-Xmx2g");
        info.ArgumentList.Add($"-Dsuwayomi.tachidesk.config.server.rootDir={DataDir}");
        info.ArgumentList.Add("-jar");
        info.ArgumentList.Add(jar);
        process = Process.Start(info) ?? throw new InvalidOperationException("O servidor não abriu");
        NativeMethods.TieToApp(process);

        progress.Report("Preparando as fontes…");
        var started = DateTime.UtcNow;
        while (DateTime.UtcNow - started < TimeSpan.FromMinutes(3))
        {
            if (process.HasExited) throw new InvalidOperationException("O servidor fechou ao iniciar");
            try
            {
                var r = await GraphQL("{ aboutServer { version } }");
                if (r.Contains("version")) break;
            }
            catch
            {
            }
            await Task.Delay(700);
        }

        await AddDefaultStoreOnce();
    }

    /// Adds the extensions repository once, and moves whoever has its old address (gone) to the new one.
    private async Task AddDefaultStoreOnce()
    {
        var flag = Path.Combine(DataDir, ".torii-store2");
        if (File.Exists(flag)) return;
        try
        {
            // Errors come inside the answer, so the list is read back before calling it done
            await GraphQL("mutation($u: String!) { addExtensionStore(input: { indexUrl: $u }) { clientMutationId } }",
                new Dictionary<string, object?> { ["u"] = DefaultStore });
            var answer = System.Text.Json.Nodes.JsonNode.Parse(await GraphQL("{ extensionStores { nodes { indexUrl } } }"));
            var urls = answer?["data"]?["extensionStores"]?["nodes"]?.AsArray().Select(n => n!["indexUrl"]!.GetValue<string>()).ToList();
            if (urls == null || !urls.Contains(DefaultStore)) return;
            foreach (var old in urls.Where(u => u.Contains("keiyoushi/extensions") && (u.EndsWith("/repo.json") || u.EndsWith("/index.min.json"))))
                await GraphQL("mutation($u: String!) { removeExtensionStore(input: { indexUrl: $u }) { clientMutationId } }",
                    new Dictionary<string, object?> { ["u"] = old });
            File.WriteAllText(flag, "ok");
        }
        catch
        {
            // Tried again next time
        }
    }

    public async Task<string> GraphQL(string query, Dictionary<string, object?>? variables = null)
    {
        var body = System.Text.Json.JsonSerializer.Serialize(new { query, variables = variables ?? new() });
        using var content = new StringContent(body, Encoding.UTF8, "application/json");
        using var response = await Http.PostAsync($"{BaseUrl}/api/graphql", content);
        return await response.Content.ReadAsStringAsync();
    }

    public void Dispose()
    {
        try
        {
            if (process is { HasExited: false })
            {
                process.Kill(true);
                process.WaitForExit(5000);
            }
        }
        catch
        {
        }
    }
}

using System.Diagnostics;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Torii;

/// The Torii window: the interface in WebView2, the local server behind it, and the Google sync.
internal sealed class MainForm : Form
{
    private readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(21, 19, 29) };
    private readonly ServerHost server = new();
    private readonly SyncService sync;
    private readonly System.Windows.Forms.Timer syncTimer = new() { Interval = 12 * 1000 };
    private readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(40) };
    private bool closingSynced;
    private readonly NotifyIcon tray = new() { Text = "Torii", Visible = true };

    private static readonly string Version =
        Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "1.0.0";

    public MainForm()
    {
        sync = new SyncService(server);
        Text = "Torii";
        BackColor = Color.FromArgb(21, 19, 29);
        MinimumSize = new Size(900, 600);
        StartPosition = FormStartPosition.CenterScreen;
        using (var icon = Assembly.GetExecutingAssembly().GetManifestResourceStream("torii.ico"))
            if (icon != null) Icon = new Icon(icon);
        LoadBounds();
        Controls.Add(web);
        tray.Icon = Icon;
        tray.BalloonTipClicked += (_, _) => { Show(); WindowState = WindowState == FormWindowState.Minimized ? FormWindowState.Normal : WindowState; Activate(); };
        tray.DoubleClick += (_, _) => Activate();
        http.DefaultRequestHeaders.UserAgent.ParseAdd($"Torii/{Version} (github.com/lohanlilson/Torii)");
        Shown += async (_, _) => await StartAsync();
        syncTimer.Tick += (_, _) => _ = sync.Tick();
        FormClosing += OnClosing;
    }

    private string BoundsFile => Path.Combine(ServerHost.DataDir, "window.txt");

    private void LoadBounds()
    {
        try
        {
            var p = File.ReadAllText(BoundsFile).Split(',').Select(int.Parse).ToArray();
            Bounds = new Rectangle(p[0], p[1], p[2], p[3]);
            if (p[4] == 1) WindowState = FormWindowState.Maximized;
        }
        catch
        {
            Size = new Size(1360, 860);
        }
    }

    private const string Splash = """
        <html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;flex-direction:column;
        background:#15131D;color:#F4EEE2;font-family:Segoe UI">
        <div style="color:#D0384C;font:700 28px Georgia;letter-spacing:.3em">⛩ TORII</div>
        <div id="m" style="margin-top:14px;color:#A9A2B3">{0}</div></body></html>
        """;

    private async Task StartAsync()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(ServerHost.DataDir, "..", "webview"));
            await web.EnsureCoreWebView2Async(env);
        }
        catch (Exception e)
        {
            MessageBox.Show("O Torii precisa do Microsoft Edge WebView2 Runtime.\n\n" + e.Message, "Torii");
            Close();
            return;
        }

        var core = web.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = true;
        core.NewWindowRequested += (_, e) => { e.Handled = true; OpenExternal(e.Uri); };
        core.WebMessageReceived += OnMessage;
        core.NavigateToString(string.Format(Splash, "Abrindo…"));

        try
        {
            await server.StartAsync(new Progress<string>(m =>
                core.ExecuteScriptAsync($"document.getElementById('m') && (document.getElementById('m').textContent = {JsonSerializer.Serialize(m)})")));
        }
        catch (Exception e)
        {
            core.NavigateToString(string.Format(Splash, "Não foi possível abrir: " + WebUtility(e.Message)));
            return;
        }

        core.Navigate(server.BaseUrl + "/");
        syncTimer.Start();
        _ = sync.SyncAsync();
    }

    private static string WebUtility(string s) => System.Net.WebUtility.HtmlEncode(s);

    private static void OpenExternal(string url)
    {
        if (url.StartsWith("http://") || url.StartsWith("https://"))
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }

    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        JsonObject msg;
        try { msg = JsonNode.Parse(e.TryGetWebMessageAsString())!.AsObject(); }
        catch { return; }
        var id = msg["id"]?.GetValue<int>() ?? 0;
        object? result = null;
        string? error = null;
        try
        {
            switch (msg["type"]?.GetValue<string>())
            {
                case "fetch":
                    result = await Fetch(msg);
                    break;
                case "profile":
                    result = sync.Profile();
                    break;
                case "setProfile":
                    result = sync.SetProfile(msg["name"]?.GetValue<string>(), msg["avatar"]?.GetValue<string>());
                    break;
                case "syncStatus":
                    result = sync.Status();
                    break;
                case "signIn":
                    Activate();
                    result = await sync.SignInAsync();
                    Activate();
                    break;
                case "signOut":
                    sync.SignOut();
                    break;
                case "syncNow":
                    _ = sync.SyncAsync();
                    break;
                case "changed":
                    sync.Changed();
                    break;
                case "backups":
                    result = await sync.Backups();
                    break;
                case "restoreBackup":
                    await sync.RestoreBackup(msg["backupId"]!.GetValue<string>());
                    break;
                case "open":
                    OpenExternal(msg["url"]?.GetValue<string>() ?? "");
                    break;
                case "notify":
                    tray.ShowBalloonTip(6000, msg["title"]?.GetValue<string>() ?? "Torii", msg["text"]?.GetValue<string>() ?? "", ToolTipIcon.None);
                    break;
                case "exportBackup":
                {
                    using var dialog = new SaveFileDialog
                    {
                        Title = "Salvar backup do Torii",
                        Filter = "Backup do Torii (*.tachibk)|*.tachibk",
                        FileName = $"Torii backup {DateTime.Now:yyyy-MM-dd}.tachibk",
                        InitialDirectory = ServerHost.BackupDir,
                    };
                    if (dialog.ShowDialog(this) == DialogResult.OK)
                    {
                        await File.WriteAllBytesAsync(dialog.FileName, await sync.FullBackup());
                        result = dialog.FileName;
                    }
                    break;
                }
                case "importBackup":
                {
                    using var dialog = new OpenFileDialog
                    {
                        Title = "Restaurar backup",
                        Filter = "Backup do Torii, Mihon ou Tachiyomi (*.tachibk;*.proto.gz)|*.tachibk;*.proto.gz|Todos os arquivos|*.*",
                        InitialDirectory = ServerHost.BackupDir,
                    };
                    result = false;
                    if (dialog.ShowDialog(this) == DialogResult.OK)
                    {
                        await sync.RestoreFile(await File.ReadAllBytesAsync(dialog.FileName));
                        result = true;
                    }
                    break;
                }
                case "openBackups":
                    Process.Start(new ProcessStartInfo(ServerHost.BackupDir) { UseShellExecute = true });
                    break;
                case "installUpdate":
                    await InstallUpdate(msg["url"]!.GetValue<string>());
                    break;
                case "version":
                    result = Version;
                    break;
                default:
                    error = "Pedido desconhecido";
                    break;
            }
        }
        catch (Exception ex)
        {
            error = ex.Message;
        }
        var reply = JsonSerializer.Serialize(new { id, ok = error == null, result, error });
        web.CoreWebView2?.PostWebMessageAsJson(reply);
    }

    /// Downloads the new installer, then installs it without windows and opens Torii again.
    private async Task InstallUpdate(string url)
    {
        if (!url.StartsWith("https://github.com/lohanlilson/Torii-Desktop/")) throw new InvalidOperationException("Endereço inválido");
        var file = Path.Combine(Path.GetTempPath(), "Torii-Setup.exe");
        using (var client = new HttpClient { Timeout = TimeSpan.FromMinutes(20) })
        using (var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead))
        {
            response.EnsureSuccessStatusCode();
            var total = response.Content.Headers.ContentLength ?? 0;
            await using var input = await response.Content.ReadAsStreamAsync();
            await using var output = File.Create(file);
            var buffer = new byte[1 << 16];
            long done = 0;
            int read, lastPct = -1;
            while ((read = await input.ReadAsync(buffer)) > 0)
            {
                await output.WriteAsync(buffer.AsMemory(0, read));
                done += read;
                var pct = total > 0 ? (int)(done * 100 / total) : 0;
                if (pct != lastPct)
                {
                    lastPct = pct;
                    web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(new { evt = "updateProgress", pct }));
                }
            }
        }
        // Last reading goes out before Torii closes
        if (sync.IsOn) await Task.WhenAny(sync.SyncAsync(), Task.Delay(TimeSpan.FromSeconds(20)));
        closingSynced = true;
        Process.Start(new ProcessStartInfo(file, "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS") { UseShellExecute = true });
        Close();
    }

    private async Task<object> Fetch(JsonObject msg)
    {
        var request = new HttpRequestMessage(new HttpMethod(msg["method"]?.GetValue<string>() ?? "GET"), msg["url"]!.GetValue<string>());
        var body = msg["body"]?.GetValue<string>() ?? "";
        string? contentType = null;
        if (msg["headers"] is JsonObject headers)
        {
            foreach (var (key, value) in headers)
            {
                var v = value?.GetValue<string>() ?? "";
                if (key.Equals("Content-Type", StringComparison.OrdinalIgnoreCase)) contentType = v;
                else if (key.Equals("User-Agent", StringComparison.OrdinalIgnoreCase)) { request.Headers.UserAgent.Clear(); request.Headers.TryAddWithoutValidation(key, v); }
                else request.Headers.TryAddWithoutValidation(key, v);
            }
        }
        if (body.Length > 0) request.Content = new StringContent(body, Encoding.UTF8, contentType ?? "application/json");
        using var response = await http.SendAsync(request);
        return new { status = (int)response.StatusCode, body = await response.Content.ReadAsStringAsync(), url = response.RequestMessage?.RequestUri?.ToString() };
    }

    private async void OnClosing(object? sender, FormClosingEventArgs e)
    {
        try
        {
            var max = WindowState == FormWindowState.Maximized ? 1 : 0;
            var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            File.WriteAllText(BoundsFile, $"{b.X},{b.Y},{b.Width},{b.Height},{max}");
        }
        catch
        {
        }

        // Share the last reading before closing
        if (!closingSynced && sync.IsOn)
        {
            e.Cancel = true;
            closingSynced = true;
            Hide();
            await Task.WhenAny(sync.SyncAsync(), Task.Delay(TimeSpan.FromSeconds(25)));
            Close();
            return;
        }
        syncTimer.Stop();
        tray.Visible = false;
        tray.Dispose();
        server.Dispose();
    }
}

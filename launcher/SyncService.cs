using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Torii;

/// Keeps this computer and the phone in step through a hidden folder of the app in the user's Google Drive.
/// Each device keeps its own copy there ("torii-*.tachibk"); the others' copies are merged in like a restore.
internal sealed class SyncService
{
    private const string Scope = "https://www.googleapis.com/auth/drive.appdata";
    private const string Api = "https://www.googleapis.com/drive/v3";
    private const string Upload = "https://www.googleapis.com/upload/drive/v3";

    private readonly ServerHost server;
    private readonly HttpClient http = new() { Timeout = TimeSpan.FromMinutes(5) };
    private readonly string stateFile = Path.Combine(ServerHost.DataDir, "sync.json");
    private readonly string tokenFile = Path.Combine(ServerHost.DataDir, "sync.token");
    private readonly SemaphoreSlim running = new(1, 1);

    private string? accessToken;
    private DateTime accessExpires = DateTime.MinValue;
    public bool Busy { get; private set; }
    public string? LastError { get; private set; }

    public SyncService(ServerHost server) => this.server = server;

    private JsonObject State()
    {
        try { return JsonNode.Parse(File.ReadAllText(stateFile))?.AsObject() ?? new JsonObject(); }
        catch { return new JsonObject(); }
    }

    private void Save(JsonObject state) => File.WriteAllText(stateFile, state.ToJsonString());

    public bool IsOn => File.Exists(tokenFile);

    public object Status()
    {
        var s = State();
        return new
        {
            on = IsOn,
            email = s["email"]?.GetValue<string>(),
            last = s["last"]?.GetValue<long>() ?? 0,
            busy = Busy,
            error = LastError,
        };
    }

    private string? RefreshToken
    {
        get
        {
            if (!File.Exists(tokenFile)) return null;
            var bytes = ProtectedData.Unprotect(File.ReadAllBytes(tokenFile), null, DataProtectionScope.CurrentUser);
            return Encoding.UTF8.GetString(bytes);
        }
        set
        {
            if (value == null) { File.Delete(tokenFile); return; }
            File.WriteAllBytes(tokenFile, ProtectedData.Protect(Encoding.UTF8.GetBytes(value), null, DataProtectionScope.CurrentUser));
        }
    }

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    /// Google sign-in in the browser; Google sends the answer back to a local address of this app.
    public async Task<object> SignInAsync()
    {
        var verifier = Base64Url(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var listener = new HttpListener();
        var port = 0;
        for (var p = 51723; p < 51800; p++)
        {
            try { listener.Prefixes.Clear(); listener.Prefixes.Add($"http://127.0.0.1:{p}/"); listener.Start(); port = p; break; }
            catch (HttpListenerException) { listener = new HttpListener(); }
        }
        if (port == 0) throw new InvalidOperationException("Nenhuma porta livre para o login");
        var redirect = $"http://127.0.0.1:{port}/";
        var url = "https://accounts.google.com/o/oauth2/v2/auth" +
                  $"?client_id={Uri.EscapeDataString(GoogleClient.Id)}" +
                  $"&redirect_uri={Uri.EscapeDataString(redirect)}" +
                  "&response_type=code" +
                  $"&scope={Uri.EscapeDataString(Scope)}" +
                  "&access_type=offline&prompt=consent" +
                  $"&code_challenge={challenge}&code_challenge_method=S256";
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });

        var contextTask = listener.GetContextAsync();
        if (await Task.WhenAny(contextTask, Task.Delay(TimeSpan.FromMinutes(5))) != contextTask)
        {
            listener.Stop();
            throw new TimeoutException("O login não foi concluído");
        }
        var context = contextTask.Result;
        var code = context.Request.QueryString["code"];
        var page = Encoding.UTF8.GetBytes(
            "<html><body style='font-family:Segoe UI;background:#15131D;color:#F4EEE2;text-align:center;padding-top:80px'>" +
            (code != null ? "<h2>Pronto! Pode voltar para o Torii.</h2>" : "<h2>O login foi cancelado.</h2>") + "</body></html>");
        context.Response.ContentType = "text/html; charset=utf-8";
        await context.Response.OutputStream.WriteAsync(page);
        context.Response.Close();
        listener.Stop();
        if (code == null) throw new InvalidOperationException("Login cancelado");

        var token = await TokenRequest(new Dictionary<string, string>
        {
            ["code"] = code,
            ["client_id"] = GoogleClient.Id,
            ["client_secret"] = GoogleClient.Secret,
            ["redirect_uri"] = redirect,
            ["grant_type"] = "authorization_code",
            ["code_verifier"] = verifier,
        });
        RefreshToken = token["refresh_token"]?.GetValue<string>() ?? throw new InvalidOperationException("O Google não devolveu a permissão");
        UseToken(token);

        var state = State();
        try
        {
            var about = await DriveJson(new HttpRequestMessage(HttpMethod.Get, $"{Api}/about?fields=user(emailAddress)"));
            state["email"] = about["user"]?["emailAddress"]?.GetValue<string>();
        }
        catch
        {
        }
        Save(state);
        _ = SyncAsync();
        return Status();
    }

    public void SignOut()
    {
        RefreshToken = null;
        accessToken = null;
        if (File.Exists(stateFile)) File.Delete(stateFile);
    }

    private async Task<JsonObject> TokenRequest(Dictionary<string, string> form)
    {
        using var response = await http.PostAsync("https://oauth2.googleapis.com/token", new FormUrlEncodedContent(form));
        var text = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode) throw new InvalidOperationException("Google: " + text);
        return JsonNode.Parse(text)!.AsObject();
    }

    private void UseToken(JsonObject token)
    {
        accessToken = token["access_token"]!.GetValue<string>();
        accessExpires = DateTime.UtcNow.AddSeconds((token["expires_in"]?.GetValue<int>() ?? 3600) - 120);
    }

    private async Task<string> Token()
    {
        if (accessToken != null && DateTime.UtcNow < accessExpires) return accessToken;
        var refresh = RefreshToken ?? throw new InvalidOperationException("Entre com o Google de novo");
        UseToken(await TokenRequest(new Dictionary<string, string>
        {
            ["refresh_token"] = refresh,
            ["client_id"] = GoogleClient.Id,
            ["client_secret"] = GoogleClient.Secret,
            ["grant_type"] = "refresh_token",
        }));
        return accessToken!;
    }

    private async Task<HttpResponseMessage> Drive(HttpRequestMessage request)
    {
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await Token());
        var response = await http.SendAsync(request);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Drive {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return response;
    }

    private async Task<JsonObject> DriveJson(HttpRequestMessage request)
    {
        using var response = await Drive(request);
        return JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject();
    }

    private static string DeviceFile => $"torii-windows-{Environment.MachineName.ToLowerInvariant()}.tachibk";

    /// One pass: take in the phone's changes, then share this computer's.
    public async Task SyncAsync()
    {
        if (!IsOn || !await running.WaitAsync(0)) return;
        Busy = true;
        try
        {
            var state = State();
            var seen = state["seen"]?.AsObject() ?? new JsonObject();
            var list = await DriveJson(new HttpRequestMessage(HttpMethod.Get,
                $"{Api}/files?spaces=appDataFolder&pageSize=100&fields=files(id,name,modifiedTime)"));
            var files = list["files"]!.AsArray().Select(f => new
            {
                Id = f!["id"]!.GetValue<string>(),
                Name = f["name"]!.GetValue<string>(),
                Modified = DateTimeOffset.Parse(f["modifiedTime"]!.GetValue<string>()).ToUnixTimeMilliseconds(),
            }).ToList();

            foreach (var file in files.Where(f => f.Name != DeviceFile && f.Name.EndsWith(".tachibk")))
            {
                if (file.Modified <= (seen[file.Name]?.GetValue<long>() ?? 0)) continue;
                using var response = await Drive(new HttpRequestMessage(HttpMethod.Get, $"{Api}/files/{file.Id}?alt=media"));
                var bytes = await response.Content.ReadAsByteArrayAsync();
                await RestoreIntoServer(bytes);
                seen[file.Name] = file.Modified;
            }

            var backup = await BackupFromServer();
            var own = files.FirstOrDefault(f => f.Name == DeviceFile);
            if (own != null)
            {
                await Drive(new HttpRequestMessage(HttpMethod.Patch, $"{Upload}/files/{own.Id}?uploadType=media")
                {
                    Content = new ByteArrayContent(backup),
                });
            }
            else
            {
                var multipart = new MultipartContent("related");
                multipart.Add(new StringContent(
                    JsonSerializer.Serialize(new { name = DeviceFile, parents = new[] { "appDataFolder" } }),
                    Encoding.UTF8, "application/json"));
                multipart.Add(new ByteArrayContent(backup) { Headers = { ContentType = new MediaTypeHeaderValue("application/octet-stream") } });
                await Drive(new HttpRequestMessage(HttpMethod.Post, $"{Upload}/files?uploadType=multipart") { Content = multipart });
            }

            state["seen"] = seen;
            state["last"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            Save(state);
            LastError = null;
        }
        catch (Exception e)
        {
            LastError = e.Message.Length > 160 ? e.Message[..160] : e.Message;
        }
        finally
        {
            Busy = false;
            running.Release();
        }
    }

    private const string Flags = "{ includeManga: true, includeCategories: true, includeChapters: true, includeTracking: true, " +
                                 "includeHistory: true, includeClientData: false, includeServerSettings: false, includeUserSettings: false }";

    private async Task<byte[]> BackupFromServer()
    {
        var r = JsonNode.Parse(await server.GraphQL($"mutation {{ createBackup(input: {{ flags: {Flags} }}) {{ url }} }}"))!;
        var url = r["data"]?["createBackup"]?["url"]?.GetValue<string>() ?? throw new InvalidOperationException("Backup do servidor falhou: " + r.ToJsonString());
        return await http.GetByteArrayAsync(url.StartsWith("http") ? url : server.BaseUrl + url);
    }

    private async Task RestoreIntoServer(byte[] backup)
    {
        // GraphQL multipart upload
        var operations = JsonSerializer.Serialize(new
        {
            query = $"mutation($f: Upload!) {{ restoreBackup(input: {{ backup: $f, flags: {Flags} }}) {{ id }} }}",
            variables = new { f = (string?)null },
        });
        using var form = new MultipartFormDataContent
        {
            { new StringContent(operations, Encoding.UTF8), "operations" },
            { new StringContent("{\"0\":[\"variables.f\"]}", Encoding.UTF8), "map" },
        };
        var file = new ByteArrayContent(backup);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "0", "sync.tachibk");
        using var response = await http.PostAsync($"{server.BaseUrl}/api/graphql", form);
        var r = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;
        var id = r["data"]?["restoreBackup"]?["id"]?.GetValue<string>() ?? throw new InvalidOperationException("Restauração falhou: " + r.ToJsonString());

        for (var i = 0; i < 600; i++)
        {
            await Task.Delay(1000);
            var s = JsonNode.Parse(await server.GraphQL("query($id: String!) { restoreStatus(id: $id) { state } }",
                new Dictionary<string, object?> { ["id"] = id }))!;
            var st = s["data"]?["restoreStatus"]?["state"]?.GetValue<string>();
            if (st == "SUCCESS") return;
            if (st == "FAILURE") throw new InvalidOperationException("A restauração da sincronização falhou");
        }
    }
}

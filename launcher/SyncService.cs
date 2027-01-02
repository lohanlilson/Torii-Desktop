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

    // The profile: a name and an avatar. Kept apart from the account, so signing out keeps it (offline).
    private string ProfileFile => Path.Combine(ServerHost.DataDir, "profile.json");

    public SyncProfile LoadProfile()
    {
        try { return JsonSerializer.Deserialize<SyncProfile>(File.ReadAllText(ProfileFile), SyncState.Json) ?? new SyncProfile(); }
        catch { return new SyncProfile(); }
    }

    private void StoreProfile(SyncProfile p) => File.WriteAllText(ProfileFile, JsonSerializer.Serialize(p, SyncState.Json));

    public object Profile()
    {
        var p = LoadProfile();
        return new { name = p.Name, avatar = string.IsNullOrEmpty(p.Avatar) ? "fox" : p.Avatar, at = p.At };
    }

    /// An edit made here: goes to the other devices in a few seconds.
    public object SetProfile(string? name, string? avatar)
    {
        var p = LoadProfile();
        var newName = (name ?? p.Name).Trim();
        if (newName.Length > 40) newName = newName[..40];
        StoreProfile(p with
        {
            Name = newName,
            Avatar = avatar ?? (string.IsNullOrEmpty(p.Avatar) ? "fox" : p.Avatar),
            At = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
        });
        Changed();
        return Profile();
    }

    /// First sign-in: takes the Google name and photo when the profile was never set.
    private void AdoptGoogle(string? name)
    {
        var p = LoadProfile();
        if (p.At != 0) return;
        StoreProfile(new SyncProfile { Name = string.IsNullOrWhiteSpace(name) ? p.Name : name, Avatar = "google", At = 1 }); // any edit made on a device wins over this
    }

    public object Status()
    {
        var s = State();
        return new
        {
            on = IsOn,
            email = s["email"]?.GetValue<string>(),
            photo = s["photo"]?.GetValue<string>(),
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
            "<html><body style='font-family:Segoe UI;background:#1C1315;color:#F6ECDC;text-align:center;padding-top:80px'>" +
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
            var about = await DriveJson(new HttpRequestMessage(HttpMethod.Get, $"{Api}/about?fields=user(emailAddress,displayName,photoLink)"));
            state["email"] = about["user"]?["emailAddress"]?.GetValue<string>();
            state["photo"] = about["user"]?["photoLink"]?.GetValue<string>() ?? "";
            AdoptGoogle(about["user"]?["displayName"]?.GetValue<string>());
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

    private static string Device => $"windows-{Environment.MachineName.ToLowerInvariant()}";
    private string StateFile => Path.Combine(ServerHost.DataDir, "sync-state.json");

    private static byte[] Gzip(string text)
    {
        using var ms = new MemoryStream();
        using (var z = new System.IO.Compression.GZipStream(ms, System.IO.Compression.CompressionLevel.Optimal, true))
            z.Write(Encoding.UTF8.GetBytes(text));
        return ms.ToArray();
    }

    private static string Gunzip(byte[] bytes)
    {
        using var z = new System.IO.Compression.GZipStream(new MemoryStream(bytes), System.IO.Compression.CompressionMode.Decompress);
        using var r = new StreamReader(z, Encoding.UTF8);
        return r.ReadToEnd();
    }

    private record DriveFile(string Id, string Name, long Modified);

    private async Task<List<DriveFile>> ListFiles()
    {
        var list = await DriveJson(new HttpRequestMessage(HttpMethod.Get,
            $"{Api}/files?spaces=appDataFolder&pageSize=200&fields=files(id,name,modifiedTime)"));
        return list["files"]!.AsArray().Select(f => new DriveFile(
            f!["id"]!.GetValue<string>(),
            f["name"]!.GetValue<string>(),
            DateTimeOffset.Parse(f["modifiedTime"]!.GetValue<string>()).ToUnixTimeMilliseconds())).ToList();
    }

    private async Task<byte[]> DownloadFile(string id)
    {
        using var response = await Drive(new HttpRequestMessage(HttpMethod.Get, $"{Api}/files/{id}?alt=media"));
        return await response.Content.ReadAsByteArrayAsync();
    }

    private async Task UploadFile(string name, string? existingId, byte[] data)
    {
        if (existingId != null)
        {
            await Drive(new HttpRequestMessage(HttpMethod.Patch, $"{Upload}/files/{existingId}?uploadType=media") { Content = new ByteArrayContent(data) });
            return;
        }
        var multipart = new MultipartContent("related");
        multipart.Add(new StringContent(JsonSerializer.Serialize(new { name, parents = new[] { "appDataFolder" } }), Encoding.UTF8, "application/json"));
        multipart.Add(new ByteArrayContent(data) { Headers = { ContentType = new MediaTypeHeaderValue("application/octet-stream") } });
        await Drive(new HttpRequestMessage(HttpMethod.Post, $"{Upload}/files?uploadType=multipart") { Content = multipart });
    }

    private async Task<JsonNode> Gql(string query, Dictionary<string, object?>? vars = null)
    {
        var r = JsonNode.Parse(await server.GraphQL(query, vars))!;
        if (r["errors"] is JsonArray errors && errors.Count > 0) throw new InvalidOperationException("Servidor: " + errors[0]?["message"]);
        return r["data"]!;
    }

    private const string LibraryQuery = """
        { mangas(condition: { inLibrary: true }) { nodes { id sourceId url title thumbnailUrl
            source { name } categories { nodes { name } }
            chapters { nodes { id url name chapterNumber isRead isBookmarked lastPageRead } } } } }
        """;

    /// What this computer has right now, with the server's ids for each item.
    private async Task<(SyncState State, Dictionary<string, int> MangaIds, Dictionary<string, (int Id, SyncChapter Value)> ChapterIds)> Current(SyncState previous)
    {
        var data = await Gql(LibraryQuery);
        var profile = LoadProfile();
        var state = new SyncState { Device = Device, Profile = profile.At == 0 ? null : profile };
        var mangaIds = new Dictionary<string, int>();
        var chapterIds = new Dictionary<string, (int, SyncChapter)>();
        foreach (var n in data["mangas"]!["nodes"]!.AsArray())
        {
            var source = n!["sourceId"]!.ToString();
            var url = n["url"]!.GetValue<string>();
            var key = SyncMerge.MangaKey(source, url);
            var thumb = n["thumbnailUrl"]?.GetValue<string>();
            state.Manga[key] = new SyncManga
            {
                Source = source,
                Url = url,
                Title = n["title"]!.GetValue<string>(),
                Thumbnail = thumb != null && thumb.StartsWith("http") ? thumb : null,
                SourceName = n["source"]?["name"]?.GetValue<string>() ?? "",
                InLibrary = true,
                Categories = n["categories"]!["nodes"]!.AsArray().Select(c => c!["name"]!.GetValue<string>()).Where(c => c != "Default").ToList(),
            };
            mangaIds[key] = n["id"]!.GetValue<int>();
            foreach (var c in n["chapters"]!["nodes"]!.AsArray())
            {
                var ck = SyncMerge.ChapterKey(source, url, c!["url"]!.GetValue<string>());
                var value = new SyncChapter
                {
                    Url = c["url"]!.GetValue<string>(),
                    Name = c["name"]!.GetValue<string>(),
                    Number = c["chapterNumber"]!.GetValue<double>(),
                    Read = c["isRead"]!.GetValue<bool>(),
                    Bookmark = c["isBookmarked"]!.GetValue<bool>(),
                    Page = c["lastPageRead"]!.GetValue<int>(),
                };
                state.Chapters[ck] = value;
                chapterIds[ck] = (c["id"]!.GetValue<int>(), value);
            }
        }
        foreach (var (key, old) in previous.Manga)
            if (!state.Manga.ContainsKey(key) && old.InLibrary && !old.Pending) state.Manga[key] = old with { InLibrary = false };
        return (state, mangaIds, chapterIds);
    }

    private async Task<int?> FindManga(SyncManga m)
    {
        var d = await Gql("query($s: LongString, $u: String) { mangas(condition: { sourceId: $s, url: $u }) { nodes { id } } }",
            new Dictionary<string, object?> { ["s"] = m.Source, ["u"] = m.Url });
        return d["mangas"]!["nodes"]!.AsArray().FirstOrDefault()?["id"]?.GetValue<int>();
    }

    private async Task<HashSet<string>> InstalledSources()
    {
        var d = await Gql("{ sources { nodes { id } } }");
        return d["sources"]!["nodes"]!.AsArray().Select(n => n!["id"]!.ToString()).ToHashSet();
    }

    /// Installs the extensions for sources this computer doesn't have, found by the source's name.
    private async Task InstallSources(IEnumerable<string> names)
    {
        var wanted = names.Where(n => !string.IsNullOrEmpty(n)).Select(n => n.ToLowerInvariant()).ToHashSet();
        if (wanted.Count == 0) return;
        var d = await Gql("mutation { fetchExtensions(input: {}) { extensions { pkgName name isInstalled } } }");
        foreach (var e in d["fetchExtensions"]!["extensions"]!.AsArray())
        {
            if (e!["isInstalled"]!.GetValue<bool>()) continue;
            var name = e["name"]!.GetValue<string>().ToLowerInvariant();
            if (!wanted.Any(w => name == w || name.EndsWith(": " + w) || name.Contains(w))) continue;
            try
            {
                await Gql("mutation($i: UpdateExtensionInput!) { updateExtension(input: $i) { clientMutationId } }",
                    new Dictionary<string, object?> { ["i"] = new { id = e["pkgName"]!.GetValue<string>(), patch = new { install = true } } });
            }
            catch
            {
            }
        }
    }

    /// Brings the server to [merged]; what can't be done yet stays pending.
    private async Task<SyncState> Apply(SyncState merged, SyncState current)
    {
        var installed = await InstalledSources();
        var missing = merged.Manga.Where(kv => kv.Value.InLibrary && !installed.Contains(kv.Value.Source)).Select(kv => kv.Value.SourceName).ToList();
        if (missing.Count > 0)
        {
            await InstallSources(missing);
            installed = await InstalledSources();
        }

        // Titles the server doesn't know yet come in as a small backup, read chapters included
        var toImport = new List<(SyncManga, List<SyncChapter>)>();
        foreach (var (key, m) in merged.Manga)
        {
            if (!m.InLibrary || current.Manga.TryGetValue(key, out var here) && here.InLibrary) continue;
            if (!installed.Contains(m.Source)) continue;
            var id = await FindManga(m);
            if (id != null)
            {
                await Gql("mutation($i: Int!) { updateManga(input: { id: $i, patch: { inLibrary: true } }) { clientMutationId } }",
                    new Dictionary<string, object?> { ["i"] = id });
                try { await Gql("mutation($i: Int!) { fetchChapters(input: { mangaId: $i }) { clientMutationId } }", new Dictionary<string, object?> { ["i"] = id }); } catch { }
            }
            else
            {
                var prefix = key + "|";
                toImport.Add((m, merged.Chapters.Where(kv => kv.Key.StartsWith(prefix)).Select(kv => kv.Value).ToList()));
            }
        }
        if (toImport.Count > 0) await RestoreIntoServer(ProtoBackup.Build(toImport));

        // Now, item by item
        var (now, mangaIds, chapterIds) = await Current(new SyncState());
        var manga = new Dictionary<string, SyncManga>(merged.Manga);
        var chapters = new Dictionary<string, SyncChapter>(merged.Chapters);

        var cats = (await Gql("{ categories { nodes { id name } } }"))["categories"]!["nodes"]!.AsArray()
            .ToDictionary(c => c!["name"]!.GetValue<string>(), c => c!["id"]!.GetValue<int>());

        foreach (var (key, m) in merged.Manga)
        {
            var here = now.Manga.GetValueOrDefault(key);
            try
            {
                if (!m.InLibrary && here?.InLibrary == true && mangaIds.TryGetValue(key, out var rid))
                {
                    await Gql("mutation($i: Int!) { updateManga(input: { id: $i, patch: { inLibrary: false } }) { clientMutationId } }",
                        new Dictionary<string, object?> { ["i"] = rid });
                    continue;
                }
                if (m.InLibrary && here == null)
                {
                    manga[key] = m with { Pending = true };
                    continue;
                }
                if (m.InLibrary && here != null && !m.SameCategories(here) && mangaIds.TryGetValue(key, out var id))
                {
                    foreach (var name in m.Categories.Where(n => !cats.ContainsKey(n)))
                    {
                        var c = await Gql("mutation($n: String!) { createCategory(input: { name: $n }) { category { id } } }",
                            new Dictionary<string, object?> { ["n"] = name });
                        cats[name] = c["createCategory"]!["category"]!["id"]!.GetValue<int>();
                    }
                    await Gql("mutation($i: Int!, $a: [Int!]) { updateMangaCategories(input: { id: $i, patch: { clearCategories: true, addToCategories: $a } }) { clientMutationId } }",
                        new Dictionary<string, object?> { ["i"] = id, ["a"] = m.Categories.Select(n => cats[n]).ToArray() });
                }
            }
            catch
            {
                manga[key] = m with { Pending = true };
            }
        }

        if (merged.Tabs is { At: > 0 } tabs) await ApplyTabs(tabs, merged);

        var groups = new Dictionary<(bool Read, bool Bookmark), List<int>>();
        var pages = new List<(int Id, int Page)>();
        foreach (var (key, c) in merged.Chapters)
        {
            if (!chapterIds.TryGetValue(key, out var local))
            {
                var mk = string.Join('|', key.Split('|', 3).Take(2));
                if (merged.Manga.TryGetValue(mk, out var mm) && mm.InLibrary) chapters[key] = c with { Pending = true };
                continue;
            }
            // Read here while this pass talked to the Drive: that's newer than [merged], and goes out on the next one
            if (current.Chapters.TryGetValue(key, out var before) && !local.Value.SameState(before)) continue;
            if (local.Value.Read != c.Read || local.Value.Bookmark != c.Bookmark)
            {
                var g = (c.Read, c.Bookmark);
                if (!groups.TryGetValue(g, out var ids)) groups[g] = ids = new List<int>();
                ids.Add(local.Id);
            }
            if (local.Value.Page != c.Page && !c.Read) pages.Add((local.Id, c.Page));
        }
        foreach (var ((read, bookmark), ids) in groups)
            foreach (var chunk in ids.Chunk(500))
                await Gql("mutation($ids: [Int!]!, $r: Boolean, $b: Boolean) { updateChapters(input: { ids: $ids, patch: { isRead: $r, isBookmarked: $b } }) { clientMutationId } }",
                    new Dictionary<string, object?> { ["ids"] = chunk, ["r"] = read, ["b"] = bookmark });
        foreach (var (id, page) in pages.Take(200))
            await Gql("mutation($i: Int!, $p: Int!) { updateChapter(input: { id: $i, patch: { lastPageRead: $p } }) { clientMutationId } }",
                new Dictionary<string, object?> { ["i"] = id, ["p"] = page });

        return new SyncState { Device = Device, UpdatedAt = merged.UpdatedAt, Manga = manga, Chapters = chapters };
    }

    /// Creates, removes and orders the shelf's tabs like on the phone; one that still has titles in it stays.
    private async Task ApplyTabs(SyncTabs tabs, SyncState merged)
    {
        async Task<List<(int Id, string Name)>> Now() =>
            (await Gql("{ categories(orderBy: ORDER) { nodes { id name } } }"))["categories"]!["nodes"]!.AsArray()
                .Select(c => (c!["id"]!.GetValue<int>(), c["name"]!.GetValue<string>())).Where(c => c.Item1 != 0).ToList();
        try
        {
            var have = await Now();
            var used = merged.Manga.Values.Where(m => m.InLibrary).SelectMany(m => m.Categories).ToHashSet();
            var wanted = tabs.Names.Concat(have.Select(c => c.Name).Where(n => used.Contains(n) && !tabs.Names.Contains(n))).ToList();
            if (have.Select(c => c.Name).SequenceEqual(wanted)) return;
            foreach (var name in tabs.Names.Where(n => have.All(c => c.Name != n)))
                await Gql("mutation($n: String!) { createCategory(input: { name: $n }) { category { id } } }", new Dictionary<string, object?> { ["n"] = name });
            foreach (var c in have.Where(c => !wanted.Contains(c.Name)))
                await Gql("mutation($i: Int!) { deleteCategory(input: { categoryId: $i }) { clientMutationId } }", new Dictionary<string, object?> { ["i"] = c.Id });
            var ids = await Now();
            for (var i = 0; i < wanted.Count; i++)
            {
                var id = ids.FirstOrDefault(c => c.Name == wanted[i]).Id;
                if (id != 0) await Gql("mutation($i: Int!, $p: Int!) { updateCategoryOrder(input: { id: $i, position: $p }) { clientMutationId } }",
                    new Dictionary<string, object?> { ["i"] = id, ["p"] = i + 1 });
            }
        }
        catch
        {
            // the tabs are cosmetic: tried again on the next pass
        }
    }

    private System.Threading.Timer? debounce;

    /// Called after a change in the app: syncs a few seconds later, once the changes stop.
    public void Changed()
    {
        debounce?.Dispose();
        debounce = new System.Threading.Timer(_ => _ = SyncAsync(), null, 3000, Timeout.Infinite);
    }

    /// The other devices' copies and when each last changed.
    private string Fingerprint(List<DriveFile> files) => string.Join(";", files
        .Where(f => f.Name.StartsWith("torii-state-") && f.Name != $"torii-state-{Device}.json.gz")
        .OrderBy(f => f.Name, StringComparer.Ordinal)
        .Select(f => $"{f.Name}={f.Modified}"));

    /// The content of a state, without the time it was made.
    private static string Digest(SyncState s)
    {
        var copy = new SyncState
        {
            Version = s.Version,
            Profile = s.Profile,
            Tabs = s.Tabs,
            Manga = new SortedDictionary<string, SyncManga>(s.Manga, StringComparer.Ordinal).ToDictionary(),
            Chapters = new SortedDictionary<string, SyncChapter>(s.Chapters, StringComparer.Ordinal).ToDictionary(),
        };
        var bytes = System.Security.Cryptography.SHA1.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(copy, SyncState.Json)));
        return Convert.ToHexString(bytes);
    }

    private bool dirty;

    /// Every few seconds while the app is open: sends what changed here and, after a light look at the Drive,
    /// brings in what changed on the other devices.
    public async Task Tick()
    {
        if (!IsOn || Busy) return;
        try
        {
            if (!dirty)
            {
                var files = await ListFiles();
                if (Fingerprint(files) == State()["seen"]?.GetValue<string>()) return;
            }
            dirty = false;
            await SyncAsync();
        }
        catch
        {
            // offline: tried again on the next tick
        }
    }

    /// One pass: what changed here and on the other devices, merged item by item by the time of each change.
    public async Task SyncAsync()
    {
        if (!IsOn || !await running.WaitAsync(0)) return;
        Busy = true;
        try
        {
            if (State()["photo"] == null)
            {
                try
                {
                    var about = await DriveJson(new HttpRequestMessage(HttpMethod.Get, $"{Api}/about?fields=user(displayName,photoLink)"));
                    var st = State();
                    st["photo"] = about["user"]?["photoLink"]?.GetValue<string>() ?? "";
                    Save(st);
                    AdoptGoogle(about["user"]?["displayName"]?.GetValue<string>());
                }
                catch
                {
                }
            }
            var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var fresh = !File.Exists(StateFile);
            SyncState previous;
            try { previous = JsonSerializer.Deserialize<SyncState>(File.ReadAllText(StateFile), SyncState.Json) ?? new SyncState(); }
            catch { previous = new SyncState(); }

            var (current, _, _) = await Current(previous);
            var local = SyncMerge.Local(current, previous, nowMs);

            var files = await ListFiles();
            var seen = Fingerprint(files);
            var ownName = $"torii-state-{Device}.json.gz";
            var remotes = new List<SyncState>();
            foreach (var f in files.Where(f => f.Name.StartsWith("torii-state-") && (fresh || f.Name != ownName))) // reinstalled: its own old copy counts too
            {
                try
                {
                    var st = JsonSerializer.Deserialize<SyncState>(Gunzip(await DownloadFile(f.Id)), SyncState.Json);
                    if (st != null) remotes.Add(st);
                }
                catch
                {
                }
            }

            var merged = SyncMerge.Merge(new[] { local }.Concat(remotes), Device, nowMs);
            var applied = await Apply(merged, current);
            if (merged.Profile != null && merged.Profile.At > LoadProfile().At) StoreProfile(merged.Profile);
            applied.Profile = merged.Profile;
            applied.Tabs = merged.Tabs;
            File.WriteAllText(StateFile, JsonSerializer.Serialize(applied, SyncState.Json));
            // Sent only when something changed, so the devices don't keep waking each other up
            var own = files.FirstOrDefault(f => f.Name == ownName);
            var digest = Digest(applied);
            var state = State();
            if (own == null || state["sent"]?.GetValue<string>() != digest)
            {
                await UploadFile(ownName, own?.Id, Gzip(JsonSerializer.Serialize(applied, SyncState.Json)));
                state["sent"] = digest;
            }
            state["seen"] = seen;
            Save(state);

            // Never an empty backup from a computer just set up
            if (!fresh && current.Manga.Values.Any(m => m.InLibrary)) await DailyBackup(files);

            state = State();
            state["last"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            Save(state);
            LastError = null;
        }
        catch (Exception e)
        {
            var text = e.Message;
            var m = System.Text.RegularExpressions.Regex.Match(text, "\"message\":\"([^\"]+)");
            if (m.Success) text = m.Groups[1].Value;
            LastError = text.Length > 160 ? text[..160] : text;
        }
        finally
        {
            Busy = false;
            running.Release();
        }
    }

    /// A full backup a day in the Drive, the last 3 days kept.
    private async Task DailyBackup(List<DriveFile> files)
    {
        var today = DateTime.Now.ToString("yyyy-MM-dd");
        var name = $"torii-backup-{today}-{Device}.tachibk";
        if (files.All(f => f.Name != name)) await UploadFile(name, null, await BackupFromServer(full: true));
        // Two copies of one day's backup (two syncs at once): the older goes
        foreach (var dup in files.Where(f => f.Name.StartsWith("torii-backup-")).GroupBy(f => f.Name).Where(g => g.Count() > 1))
            foreach (var extra in dup.OrderByDescending(f => f.Modified).Skip(1))
                try { await Drive(new HttpRequestMessage(HttpMethod.Delete, $"{Api}/files/{extra.Id}")); } catch { }
        var oldest = DateTime.Now.AddDays(-3).ToString("yyyy-MM-dd");
        foreach (var f in files.Where(f => f.Name.StartsWith("torii-backup-")))
        {
            var date = f.Name["torii-backup-".Length..][..10];
            if (string.CompareOrdinal(date, oldest) < 0)
            {
                try { await Drive(new HttpRequestMessage(HttpMethod.Delete, $"{Api}/files/{f.Id}")); } catch { }
            }
        }
    }

    public async Task<object> Backups()
    {
        var files = await ListFiles();
        return files.Where(f => f.Name.StartsWith("torii-backup-")).GroupBy(f => f.Name).Select(g => g.OrderByDescending(f => f.Modified).First())
            .OrderByDescending(f => f.Modified).Select(f =>
        {
            var rest = f.Name["torii-backup-".Length..].Replace(".tachibk", "");
            return new { id = f.Id, date = rest[..10], device = rest.Length > 11 ? rest[11..] : "", modified = f.Modified };
        }).ToList();
    }

    public async Task RestoreBackup(string id)
    {
        await RestoreIntoServer(await DownloadFile(id));
        _ = SyncAsync();
    }

    private const string Flags = "{ includeManga: true, includeCategories: true, includeChapters: true, includeTracking: true, " +
                                 "includeHistory: true, includeClientData: false, includeServerSettings: false }";

    public Task<byte[]> FullBackup() => BackupFromServer(full: true);
    public Task RestoreFile(byte[] backup) => RestoreIntoServer(backup);

    private async Task<byte[]> BackupFromServer(bool full = false)
    {
        var flags = full ? Flags.Replace("includeServerSettings: false", "includeServerSettings: true") : Flags;
        var r = JsonNode.Parse(await server.GraphQL($"mutation {{ createBackup(input: {{ flags: {flags} }}) {{ url }} }}"))!;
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

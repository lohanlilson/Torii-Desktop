using System.Text.Json;
using System.Text.Json.Serialization;

namespace Torii;

/// Same format as the phone (ToriiSyncState.kt): each item with the time it last changed.
internal sealed class SyncState
{
    public int Version { get; set; } = 1;
    public string Device { get; set; } = "";
    public long UpdatedAt { get; set; }
    public Dictionary<string, SyncManga> Manga { get; set; } = new();
    public Dictionary<string, SyncChapter> Chapters { get; set; } = new();
    public SyncProfile? Profile { get; set; }
    public SyncTabs? Tabs { get; set; }

    public static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };
}

/// The user's profile (name and avatar); the newest edit wins.
internal sealed record SyncProfile
{
    public string Name { get; init; } = "";
    public string Avatar { get; init; } = "";
    public long At { get; init; }
}

/// The shelf's tabs, in order; the newest edit wins. They are arranged on the phone, this computer follows.
internal sealed record SyncTabs
{
    public List<string> Names { get; init; } = new();
    public long At { get; init; }
}

internal sealed record SyncManga
{
    public string Source { get; init; } = "";
    public string Url { get; init; } = "";
    public string Title { get; init; } = "";
    public string? Thumbnail { get; init; }
    public string SourceName { get; init; } = "";
    public bool InLibrary { get; init; }
    public long LibraryAt { get; init; }
    public List<string> Categories { get; init; } = new();
    public long CategoriesAt { get; init; }
    public bool Pending { get; init; }

    public bool SameCategories(SyncManga o) => Categories.OrderBy(x => x).SequenceEqual(o.Categories.OrderBy(x => x));
}

internal sealed record SyncChapter
{
    public string Url { get; init; } = "";
    public string Name { get; init; } = "";
    public double Number { get; init; } = -1;
    public bool Read { get; init; }
    public bool Bookmark { get; init; }
    public int Page { get; init; }
    public long At { get; init; }
    public bool Pending { get; init; }

    public bool SameState(SyncChapter o) => Read == o.Read && Bookmark == o.Bookmark && Page == o.Page;
}

internal static class SyncMerge
{
    public static string MangaKey(string source, string url) => $"{source}|{url}";
    public static string ChapterKey(string source, string mangaUrl, string chapterUrl) => $"{source}|{mangaUrl}|{chapterUrl}";

    /// This computer's state: whatever differs from the last agreed state changed here, at [now].
    public static SyncState Local(SyncState current, SyncState previous, long now)
    {
        var manga = new Dictionary<string, SyncManga>(previous.Manga);
        foreach (var (key, m) in current.Manga)
        {
            if (!previous.Manga.TryGetValue(key, out var old))
            {
                manga[key] = m with { LibraryAt = now, CategoriesAt = now };
                continue;
            }
            if (old.Pending)
            {
                manga[key] = old with { Pending = false, Title = string.IsNullOrEmpty(m.Title) ? old.Title : m.Title };
                continue;
            }
            manga[key] = old with
            {
                Title = string.IsNullOrEmpty(m.Title) ? old.Title : m.Title,
                Thumbnail = old.Thumbnail ?? m.Thumbnail,
                SourceName = string.IsNullOrEmpty(m.SourceName) ? old.SourceName : m.SourceName,
                InLibrary = m.InLibrary,
                LibraryAt = old.InLibrary == m.InLibrary ? old.LibraryAt : now,
                Categories = m.Categories,
                CategoriesAt = old.SameCategories(m) ? old.CategoriesAt : now,
            };
        }
        var chapters = new Dictionary<string, SyncChapter>(previous.Chapters);
        foreach (var (key, c) in current.Chapters)
        {
            if (!previous.Chapters.TryGetValue(key, out var old))
                chapters[key] = c with { At = c.Read || c.Page > 0 || c.Bookmark ? now : 0 };
            else if (old.Pending)
                chapters[key] = old with { Pending = false, Name = c.Name, Number = c.Number };
            else if (old.SameState(c))
                chapters[key] = old with { Name = c.Name, Number = c.Number };
            else
                chapters[key] = c with { At = now };
        }
        return new SyncState { Device = current.Device, UpdatedAt = now, Manga = manga, Chapters = chapters, Profile = current.Profile, Tabs = previous.Tabs };
    }

    /// Every item from whichever side changed it last.
    public static SyncState Merge(IEnumerable<SyncState> states, string device, long now)
    {
        var manga = new Dictionary<string, SyncManga>();
        var chapters = new Dictionary<string, SyncChapter>();
        foreach (var state in states)
        {
            foreach (var (key, m) in state.Manga)
            {
                if (!manga.TryGetValue(key, out var have)) { manga[key] = m with { Pending = false }; continue; }
                var lib = m.LibraryAt > have.LibraryAt ? m : have;
                var cat = m.CategoriesAt > have.CategoriesAt ? m : have;
                manga[key] = have with
                {
                    Title = string.IsNullOrEmpty(have.Title) ? m.Title : have.Title,
                    Thumbnail = have.Thumbnail ?? m.Thumbnail,
                    SourceName = string.IsNullOrEmpty(have.SourceName) ? m.SourceName : have.SourceName,
                    InLibrary = lib.InLibrary,
                    LibraryAt = lib.LibraryAt,
                    Categories = cat.Categories,
                    CategoriesAt = cat.CategoriesAt,
                };
            }
            foreach (var (key, c) in state.Chapters)
            {
                if (!chapters.TryGetValue(key, out var have)) chapters[key] = c with { Pending = false };
                else if (c.At > have.At) chapters[key] = c with { Pending = false, Name = string.IsNullOrEmpty(c.Name) ? have.Name : c.Name };
            }
        }
        var tabs = states.Select(x => x.Tabs).Where(x => x != null).OrderByDescending(x => x!.At).FirstOrDefault();
        var profile = states.Select(x => x.Profile).Where(x => x != null).OrderByDescending(x => x!.At).FirstOrDefault();
        return new SyncState { Device = device, UpdatedAt = now, Manga = manga, Chapters = chapters, Profile = profile, Tabs = tabs };
    }
}

/// A minimal Mihon/Tachiyomi backup, to bring into the server titles it doesn't have yet.
internal static class ProtoBackup
{
    private static void Tag(Stream s, int field, int wire) => VarInt(s, (ulong)((field << 3) | wire));

    private static void VarInt(Stream s, ulong v)
    {
        while (v >= 0x80) { s.WriteByte((byte)(v | 0x80)); v >>= 7; }
        s.WriteByte((byte)v);
    }

    private static void Bytes(Stream s, int field, byte[] b) { Tag(s, field, 2); VarInt(s, (ulong)b.Length); s.Write(b); }
    private static void Str(Stream s, int field, string? v) { if (!string.IsNullOrEmpty(v)) Bytes(s, field, System.Text.Encoding.UTF8.GetBytes(v)); }
    private static void Long(Stream s, int field, long v) { Tag(s, field, 0); VarInt(s, (ulong)v); }
    private static void Bool(Stream s, int field, bool v) { Tag(s, field, 0); VarInt(s, v ? 1UL : 0UL); }
    private static void Float(Stream s, int field, float v) { Tag(s, field, 5); s.Write(BitConverter.GetBytes(v)); }

    public static byte[] Build(IEnumerable<(SyncManga Manga, List<SyncChapter> Chapters)> titles)
    {
        using var backup = new MemoryStream();
        var sources = new Dictionary<long, string>();
        foreach (var (m, chapters) in titles)
        {
            if (!long.TryParse(m.Source, out var source)) continue;
            sources[source] = m.SourceName;
            using var bm = new MemoryStream();
            Long(bm, 1, source);
            Str(bm, 2, m.Url);
            Str(bm, 3, m.Title);
            Str(bm, 9, m.Thumbnail);
            var order = chapters.Count;
            foreach (var c in chapters.OrderByDescending(c => c.Number))
            {
                using var bc = new MemoryStream();
                Str(bc, 1, c.Url);
                Str(bc, 2, string.IsNullOrEmpty(c.Name) ? $"Capítulo {c.Number}" : c.Name);
                Bool(bc, 4, c.Read);
                Bool(bc, 5, c.Bookmark);
                Long(bc, 6, c.Page);
                Float(bc, 9, (float)c.Number);
                Long(bc, 10, --order);
                Bytes(bm, 16, bc.ToArray());
            }
            Bool(bm, 100, true);
            Bytes(backup, 1, bm.ToArray());
        }
        foreach (var (id, name) in sources)
        {
            using var bs = new MemoryStream();
            Str(bs, 1, name);
            Long(bs, 2, id);
            Bytes(backup, 101, bs.ToArray());
        }
        using var gz = new MemoryStream();
        using (var z = new System.IO.Compression.GZipStream(gz, System.IO.Compression.CompressionLevel.Optimal, true))
            z.Write(backup.ToArray());
        return gz.ToArray();
    }
}

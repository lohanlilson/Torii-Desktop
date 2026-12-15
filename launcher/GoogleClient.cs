namespace Torii;

/// Google sign-in for the desktop app. The secret is put in at build time (GitHub secret), not kept in the code.
internal static partial class GoogleClient
{
    public const string Id = "1088793026552-ht8bllc3ic7b6j1ioja08l8cjlnna8j6.apps.googleusercontent.com";
    public static string Secret => GoogleSecret.Value;
}

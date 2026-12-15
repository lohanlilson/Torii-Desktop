namespace Torii;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        using var single = new Mutex(true, "Torii.Desktop.SingleInstance", out var first);
        if (!first)
        {
            NativeMethods.BringExistingToFront();
            return;
        }
        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm());
    }
}

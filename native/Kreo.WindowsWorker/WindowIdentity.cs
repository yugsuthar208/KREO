using System.Runtime.InteropServices;

/** Windows removes properties when a window is destroyed, even if its HWND is reused. */
internal static class WindowIdentity
{
    private const string Property = "Kreo.WindowEpoch.v1";
    private static readonly string Session = Guid.NewGuid().ToString("N");
    private static long nextEpoch = DateTime.UtcNow.Ticks;
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr GetProp(IntPtr hwnd, string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetProp(IntPtr hwnd, string name, IntPtr value);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateWindowEx(uint extended, string className,
        string title, uint style, int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr parameter);
    [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr hwnd);

    internal static object VerifyReuseFixture()
    {
        var original = CreateWindowEx(0, "STATIC", "Owned HWND identity fixture", 0, 0, 0, 1, 1,
            IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        if (original == IntPtr.Zero) throw new InvalidOperationException("FIXTURE_WINDOW_UNAVAILABLE");
        var identity = Get(original);
        DestroyWindow(original);
        for (var iteration = 1; iteration <= 70000; iteration++) {
            var current = CreateWindowEx(0, "STATIC", "Owned HWND identity fixture", 0, 0, 0, 1, 1,
                IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
            if (current == IntPtr.Zero) throw new InvalidOperationException("FIXTURE_WINDOW_UNAVAILABLE");
            try {
                if (current == original) return new { reused = true, iterations = iteration, staleIdentityRejected = Get(current) != identity };
            } finally { DestroyWindow(current); }
        }
        return new { reused = false, iterations = 70000, staleIdentityRejected = false };
    }

    public static string Get(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) throw new InvalidOperationException("WINDOW_IDENTITY_UNAVAILABLE");
        var cookie = GetProp(hwnd, Property);
        if (cookie == IntPtr.Zero) {
            cookie = new IntPtr(Interlocked.Increment(ref nextEpoch));
            if (!SetProp(hwnd, Property, cookie)) throw new InvalidOperationException("WINDOW_IDENTITY_UNAVAILABLE");
        }
        nextEpoch = Math.Max(nextEpoch, cookie.ToInt64());
        return Session + ":" + cookie.ToInt64();
    }
}

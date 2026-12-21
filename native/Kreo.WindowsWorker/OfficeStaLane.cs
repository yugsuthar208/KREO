using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Diagnostics;

/** All owned Excel COM objects live and are released on one persistent STA. */
internal sealed class OfficeStaLane
{
    internal static bool AllowOwnedFaults { get; set; }
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
    private readonly BlockingCollection<Action> queue = new(8);
    public OfficeStaLane()
    {
        var thread = new Thread(() => { foreach (var action in queue.GetConsumingEnumerable()) action(); }) { IsBackground = true };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
    }

    public object Execute(string operation, JsonElement request)
    {
        object? result = null;
        Exception? failure = null;
        using var done = new ManualResetEventSlim();
        if (!queue.TryAdd(() => {
            try { result = Run(operation, request); } catch (Exception error) { failure = error; }
            finally { done.Set(); }
        })) throw new InvalidOperationException("OFFICE_BUSY");
        if (!done.Wait(TimeSpan.FromSeconds(12))) {
            // Retire the entire uncertain COM worker; never run a second operation on a hung STA.
            Environment.Exit(3);
        }
        if (failure != null) throw failure;
        return result!;
    }

    private static object Run(string operation, JsonElement request)
    {
        var hold = request.TryGetProperty("hold", out var holdValue) && holdValue.ValueKind == JsonValueKind.True;
        if (hold && !AllowOwnedFaults) throw new InvalidOperationException("OFFICE_TEST_MODE_DISABLED");
        string? filename = null;
        string? value = null;
        if (operation != "officeHealth" && operation != "office_read") {
            var root = Environment.GetEnvironmentVariable("KREO_WORKER_DATA_ROOT");
            if (root is null || !Path.IsPathFullyQualified(root)) throw new InvalidOperationException("OFFICE_STORAGE_UNAVAILABLE");
            var name = request.GetProperty("filename").GetString();
            if (name is null || !Regex.IsMatch(name, @"\A[a-zA-Z0-9_-]{1,64}\.xlsx\z")) throw new InvalidOperationException("INVALID_OFFICE_FILENAME");
            Directory.CreateDirectory(root);
            filename = Path.Combine(root, name);
            if (operation == "officeWrite") {
                value = request.GetProperty("value").GetString();
                if (value is null || value.Length > 16384 || File.Exists(filename)) throw new InvalidOperationException("INVALID_OFFICE_WRITE");
            } else if (!File.Exists(filename)) throw new InvalidOperationException("OFFICE_FILE_NOT_FOUND");
        }
        var type = Type.GetTypeFromProgID("Excel.Application") ?? throw new InvalidOperationException("EXCEL_NOT_FOUND");
        var existing = Process.GetProcessesByName("EXCEL");
        var existingPids = existing.Select(process => process.Id).ToHashSet();
        foreach (var process in existing) process.Dispose();
        dynamic excel = Activator.CreateInstance(type) ?? throw new InvalidOperationException("EXCEL_UNAVAILABLE");
        object? books = null, book = null, sheets = null, sheet = null, cell = null;
        OwnedProcessJob? job = null;
        var owned = false;
        try {
            GetWindowThreadProcessId(new IntPtr((int)excel.Hwnd), out var pid);
            if (pid <= 0 || existingPids.Contains(pid)) throw new InvalidOperationException("OFFICE_ISOLATION_UNAVAILABLE");
            owned = true;
            using var process = Process.GetProcessById(pid);
            job = new OwnedProcessJob(process);
            if (hold) {
                var root = Environment.GetEnvironmentVariable("KREO_WORKER_DATA_ROOT") ?? throw new InvalidOperationException("OFFICE_STORAGE_UNAVAILABLE");
                Directory.CreateDirectory(root);
                File.WriteAllText(Path.Combine(root, "owned-process.json"), JsonSerializer.Serialize(new { pid }));
                Thread.Sleep(Timeout.Infinite); // Real owned STA hang, enabled only by explicit fixture launch.
            }
            excel.Visible = false;
            excel.DisplayAlerts = false;
            excel.EnableEvents = false;
            excel.AutomationSecurity = 3; // Disable macros; never attach to a user's running workbook.
            if (filename is null) return new { version = (string)excel.Version,
                apartment = Thread.CurrentThread.GetApartmentState().ToString() };
            books = excel.Workbooks;
            book = operation == "officeWrite" ? ((dynamic)books).Add() : ((dynamic)books).Open(filename, ReadOnly: true);
            sheets = ((dynamic)book).Worksheets;
            sheet = ((dynamic)sheets).Item[1];
            cell = ((dynamic)sheet).Range["A1"];
            if (operation == "officeWrite") {
                // Literal text, including leading '=', cannot become an executable formula.
                ((dynamic)cell).Formula = "'" + value;
                ((dynamic)book).SaveAs(filename, 51);
                return new { accepted = true, filename };
            }
            return new { value = Convert.ToString(((dynamic)cell).Value2), filename,
                apartment = Thread.CurrentThread.GetApartmentState().ToString() };
        } finally {
            if (book != null) { try { ((dynamic)book).Close(false); } catch { } }
            if (owned) { try { excel.Quit(); } catch { } }
            foreach (var com in new object?[] { cell, sheet, sheets, book, books, excel })
                if (com != null && Marshal.IsComObject(com)) Marshal.FinalReleaseComObject(com);
            job?.Dispose();
        }
    }
}

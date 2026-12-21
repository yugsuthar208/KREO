using System.Diagnostics;
using System.IO.Pipes;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FlaUI.Core.AutomationElements;
using FlaUI.UIA3;

internal static class Program
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    private const int MaxFrameBytes = 65536;
    private static readonly Lazy<OfficeStaLane> Office = new(() => new OfficeStaLane());

    [MTAThread]
    private static int Main(string[] args)
    {
        if (args.SequenceEqual(new[] { "--fixture" })) return RunFixture();
        if (args.SequenceEqual(new[] { "--identity-fixture" })) {
            Console.WriteLine(JsonSerializer.Serialize(WindowIdentity.VerifyReuseFixture(), JsonOptions)); return 0;
        }
        OfficeStaLane.AllowOwnedFaults = args.SequenceEqual(new[] { "--owned-faults" });
        var token = Environment.GetEnvironmentVariable("KREO_WORKER_TOKEN");
        Environment.SetEnvironmentVariable("KREO_WORKER_TOKEN", null);
        if (token is null || token.Length != 64) return 2;
        // All UIA calls stay on this dedicated, windowless MTA thread.
        using var automation = new UIA3Automation();
        automation.ConnectionTimeout = TimeSpan.FromMilliseconds(1000);
        automation.TransactionTimeout = TimeSpan.FromMilliseconds(2000);
        var pipeName = $"kreo-uia-{Environment.ProcessId}-{Guid.NewGuid():N}";
        using var pipe = new NamedPipeServerStream(pipeName, PipeDirection.InOut, 1,
            PipeTransmissionMode.Byte, PipeOptions.CurrentUserOnly | PipeOptions.FirstPipeInstance);
        Console.WriteLine(JsonSerializer.Serialize(new { pipe = pipeName, protocol = 1 }, JsonOptions));
        pipe.WaitForConnection();
        using var writer = new StreamWriter(pipe, new UTF8Encoding(false), leaveOpen: true) { AutoFlush = true };
        var unsubscribe = new List<Action>();
        var eventDirty = 0;
        var eventRevision = 0L;
        string? watchedIdentity = null;
        void MarkChanged() { Interlocked.Exchange(ref eventDirty, 1); Interlocked.Increment(ref eventRevision); }
        while (pipe.IsConnected)
        {
            string? frame;
            try { frame = ReadFrame(pipe); } catch (IOException) { break; }
            if (frame is null) break;
            string? id = null;
            string? operation = null;
            object response;
            try
            {
                using var document = JsonDocument.Parse(frame);
                var request = document.RootElement;
                id = request.GetProperty("id").GetString();
                if (string.IsNullOrWhiteSpace(id) || id.Length > 128) throw new InvalidOperationException("INVALID_REQUEST_ID");
                var supplied = request.GetProperty("token").GetString() ?? "";
                if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(supplied)))
                    throw new InvalidOperationException("UNAUTHORIZED");
                operation = request.GetProperty("operation").GetString();
                var watch = Stopwatch.StartNew();
                object data;
                if (operation == "health")
                {
                    using var process = Process.GetCurrentProcess();
                    data = new { pid = process.Id, apartment = Thread.CurrentThread.GetApartmentState().ToString(),
                        workingSetBytes = process.WorkingSet64, cpuMilliseconds = process.TotalProcessorTime.TotalMilliseconds };
                }
                else if (operation is "inspect" or "invoke" or "getValue" or "setValue" or "focus" or "getState" or "select" or "expand" or "collapse" or "toggle")
                {
                    var hwnd = new IntPtr(request.GetProperty("hwnd").GetInt64());
                    var pid = request.GetProperty("pid").GetInt32();
                    if (hwnd == IntPtr.Zero || pid <= 0) throw new InvalidOperationException("INVALID_TARGET");
                    var root = automation.FromHandle(hwnd);
                    if (root.Properties.ProcessId.Value != pid) throw new InvalidOperationException("TARGET_MISMATCH");
                    if (operation == "inspect") data = Inspect(root, pid);
                    else
                    {
                        var automationId = request.GetProperty("automationId").GetString();
                        if (string.IsNullOrWhiteSpace(automationId)) throw new InvalidOperationException("INVALID_SELECTOR");
                        var matches = root.FindAllDescendants(cf => cf.ByAutomationId(automationId));
                        if (matches.Length != 1) throw new InvalidOperationException(matches.Length == 0 ? "ELEMENT_NOT_FOUND" : "AMBIGUOUS_SELECTOR");
                        var element = matches[0];
                        if (element.Properties.ProcessId.Value != pid) throw new InvalidOperationException("ELEMENT_PROCESS_MISMATCH");
                        if (operation != "inspect")
                        {
                            var identity = request.TryGetProperty("identity", out var suppliedIdentity) ? suppliedIdentity.GetString() : null;
                            if (identity != ElementIdentity(TargetIdentity(root, pid), element)) throw new InvalidOperationException("STALE_ELEMENT_IDENTITY");
                        }
                        if (operation == "getState")
                        {
                            data = new { focused = element.Properties.HasKeyboardFocus.ValueOrDefault,
                                enabled = element.IsEnabled,
                                selected = element.Patterns.SelectionItem.IsSupported ? (bool?)element.Patterns.SelectionItem.Pattern.IsSelected.Value : null,
                                expanded = element.Patterns.ExpandCollapse.IsSupported ? element.Patterns.ExpandCollapse.Pattern.ExpandCollapseState.Value.ToString() : null,
                                toggle = element.Patterns.Toggle.IsSupported ? element.Patterns.Toggle.Pattern.ToggleState.Value.ToString() : null };
                        }
                        else if (operation is "focus" or "select" or "expand" or "collapse" or "toggle")
                        {
                            if (!element.IsEnabled) throw new InvalidOperationException("ELEMENT_DISABLED");
                            switch (operation)
                            {
                                case "focus": element.Focus(); break;
                                case "select" when element.Patterns.SelectionItem.IsSupported: element.Patterns.SelectionItem.Pattern.Select(); break;
                                case "expand" when element.Patterns.ExpandCollapse.IsSupported: element.Patterns.ExpandCollapse.Pattern.Expand(); break;
                                case "collapse" when element.Patterns.ExpandCollapse.IsSupported: element.Patterns.ExpandCollapse.Pattern.Collapse(); break;
                                case "toggle" when element.Patterns.Toggle.IsSupported: element.Patterns.Toggle.Pattern.Toggle(); break;
                                default: throw new InvalidOperationException("PATTERN_UNAVAILABLE");
                            }
                            data = new { accepted = true };
                        }
                        else if (operation == "getValue")
                        {
                            if (!element.Patterns.Value.IsSupported) throw new InvalidOperationException("VALUE_UNAVAILABLE");
                            if (!element.Properties.IsPassword.IsSupported || element.Properties.IsPassword.Value) throw new InvalidOperationException("SENSITIVE_VALUE");
                            data = new { value = element.Patterns.Value.Pattern.Value.Value };
                        }
                        else if (operation == "setValue")
                        {
                            if (!element.IsEnabled || !element.Patterns.Value.IsSupported || element.Patterns.Value.Pattern.IsReadOnly.Value)
                                throw new InvalidOperationException("VALUE_NOT_WRITABLE");
                            if (!element.Properties.IsPassword.IsSupported || element.Properties.IsPassword.Value) throw new InvalidOperationException("SENSITIVE_VALUE");
                            var value = request.GetProperty("value").GetString();
                            if (value is null || value.Length > 16384) throw new InvalidOperationException("INVALID_VALUE");
                            element.Patterns.Value.Pattern.SetValue(value);
                            data = new { accepted = true };
                        }
                        else
                        {
                            if (!element.IsEnabled || !element.Patterns.Invoke.IsSupported) throw new InvalidOperationException("INVOKE_UNAVAILABLE");
                            element.Patterns.Invoke.Pattern.Invoke();
                            data = new { accepted = true }; // Invocation is not postcondition evidence.
                        }
                    }
                }
                else if (operation is "office_read" or "officeHealth" or "officeWrite" or "officeRead")
                {
                    data = Office.Value.Execute(operation, request);
                }
                else if (operation == "watch")
                {
                    var hwnd = new IntPtr(request.GetProperty("hwnd").GetInt64());
                    var pid = request.GetProperty("pid").GetInt32();
                    if (hwnd == IntPtr.Zero || pid <= 0) throw new InvalidOperationException("INVALID_TARGET");
                    var root = automation.FromHandle(hwnd);
                    if (root.Properties.ProcessId.Value != pid) throw new InvalidOperationException("TARGET_MISMATCH");
                    var identity = ElementIdentity(TargetIdentity(root, pid), root);
                    if (request.GetProperty("identity").GetString() != identity) throw new InvalidOperationException("STALE_ELEMENT_IDENTITY");
                    foreach (var remove in unsubscribe) remove();
                    unsubscribe.Clear();
                    watchedIdentity = identity;
                    var propertyHandler = root.RegisterPropertyChangedEvent(FlaUI.Core.Definitions.TreeScope.Subtree,
                        (_, _, _) => MarkChanged(), automation.PropertyLibrary.Element.Name,
                        automation.PropertyLibrary.Element.HasKeyboardFocus, automation.PropertyLibrary.Element.IsEnabled,
                        automation.PropertyLibrary.Element.BoundingRectangle, FlaUI.UIA3.Patterns.ValuePattern.ValueProperty);
                    unsubscribe.Add(() => root.FrameworkAutomationElement.UnregisterPropertyChangedEventHandler(propertyHandler));
                    var structureHandler = root.RegisterStructureChangedEvent(FlaUI.Core.Definitions.TreeScope.Subtree, (_, _, _) => MarkChanged());
                    unsubscribe.Add(() => root.FrameworkAutomationElement.UnregisterStructureChangedEventHandler(structureHandler));
                    Interlocked.Exchange(ref eventDirty, 0);
                    data = new { subscribed = true, identity };
                }
                else if (operation == "getEvents") data = new { identity = watchedIdentity,
                    changed = Interlocked.Exchange(ref eventDirty, 0) == 1, revision = Interlocked.Read(ref eventRevision) };
                else throw new InvalidOperationException("UNSUPPORTED_OPERATION");
                response = new { id, success = true, verified = false, data, durationMs = watch.Elapsed.TotalMilliseconds };
            }
            catch (Exception exception)
            {
                var error = exception is InvalidOperationException ? exception.Message : "PROVIDER_ERROR";
                response = new { id, success = false, verified = false, error };
            }
            try { writer.WriteLine(JsonSerializer.Serialize(response, JsonOptions)); } catch (IOException) { break; }
        }
        return 0;
    }

    private static string? ReadFrame(Stream stream)
    {
        using var frame = new MemoryStream();
        while (true)
        {
            var next = stream.ReadByte();
            if (next < 0) return null;
            if (next == '\n') return Encoding.UTF8.GetString(frame.ToArray());
            if (frame.Length >= MaxFrameBytes) throw new IOException("Frame limit exceeded");
            frame.WriteByte((byte)next);
        }
    }


    private static object Inspect(AutomationElement root, int pid)
    {
        // Cache one node at a time: batch its properties without materializing an unbounded subtree.
        var cache = new FlaUI.Core.CacheRequest { TreeScope = FlaUI.Core.Definitions.TreeScope.Element,
            AutomationElementMode = FlaUI.Core.Definitions.AutomationElementMode.Full };
        var properties = root.Automation.PropertyLibrary.Element;
        foreach (var property in new[] { properties.RuntimeId, properties.NativeWindowHandle, properties.ProcessId, properties.AutomationId,
            properties.Name, properties.ControlType, properties.ClassName, properties.IsEnabled,
            properties.IsOffscreen, properties.HasKeyboardFocus, properties.BoundingRectangle, properties.IsPassword }) cache.Add(property);
        cache.Add(FlaUI.UIA3.Patterns.ValuePattern.Pattern);
        cache.Add(FlaUI.UIA3.Patterns.ValuePattern.ValueProperty);
        using (cache.Activate())
        {
            root = root.FrameworkAutomationElement.GetUpdatedCache() ?? throw new InvalidOperationException("CACHE_UNAVAILABLE");
        }
        var targetIdentity = TargetIdentity(root, pid);
        var elements = new List<object>();
        var queue = new Queue<AutomationElement>();
        queue.Enqueue(root);
        while (queue.Count > 0 && elements.Count < 150)
        {
            var element = queue.Dequeue();
            var bounds = element.Properties.BoundingRectangle.ValueOrDefault;
            var password = !element.Properties.IsPassword.IsSupported || element.Properties.IsPassword.ValueOrDefault;
            string? value = null;
            if (!password && element.Patterns.Value.IsSupported) value = element.Patterns.Value.Pattern.Value.ValueOrDefault;
            elements.Add(new { identity = ElementIdentity(targetIdentity, element), automationId = element.Properties.AutomationId.ValueOrDefault ?? "", name = password ? "[REDACTED]" : element.Properties.Name.ValueOrDefault ?? "",
                controlType = "ControlType." + element.Properties.ControlType.ValueOrDefault, className = element.Properties.ClassName.ValueOrDefault ?? "",
                isEnabled = element.Properties.IsEnabled.ValueOrDefault, isOffscreen = element.Properties.IsOffscreen.ValueOrDefault,
                hasFocus = element.Properties.HasKeyboardFocus.ValueOrDefault,
                boundingRect = new { Left = bounds.Left, Top = bounds.Top, Width = bounds.Width, Height = bounds.Height },
                value = password ? "[REDACTED]" : value });
            // Walk sibling nodes lazily; avoid materializing the whole descendant tree.
            var walker = element.Automation.TreeWalkerFactory.GetControlViewWalker();
            var child = walker.GetFirstChild(element);
            while (child is not null && queue.Count + elements.Count < 150)
            {
                queue.Enqueue(child);
                child = walker.GetNextSibling(child);
            }
        }
        var rectangle = root.BoundingRectangle;
        using var process = Process.GetProcessById(pid);
        return new { root = new { pid, processName = process.ProcessName, executablePath = "", title = root.Name,
            className = root.ClassName, bounds = new { x = rectangle.X, y = rectangle.Y, width = rectangle.Width, height = rectangle.Height } }, elements };
    }

    private static string TargetIdentity(AutomationElement root, int pid)
    {
        using var process = Process.GetProcessById(pid);
        var rid = root.Properties.RuntimeId.ValueOrDefault;
        var rootId = rid is not null && rid.Length > 0
            ? string.Join(',', rid)
            : throw new InvalidOperationException("IDENTITY_UNAVAILABLE");
        if (string.IsNullOrEmpty(rootId)) throw new InvalidOperationException("IDENTITY_UNAVAILABLE");
        return $"{pid}:{process.StartTime.ToUniversalTime().Ticks}:{WindowIdentity.Get(root.Properties.NativeWindowHandle.ValueOrDefault)}:{rootId}";
    }

    private static string ElementIdentity(string targetIdentity, AutomationElement element)
    {
        var elementId = element.Properties.RuntimeId.ValueOrDefault;
        string idPart;
        if (elementId is not null && elementId.Length > 0)
        {
            idPart = string.Join(',', elementId);
        }
        else
        {
            var autoId = element.Properties.AutomationId.ValueOrDefault ?? "";
            var name = element.Properties.Name.ValueOrDefault ?? "";
            var type = element.Properties.ControlType.ValueOrDefault.ToString();
            var b = element.Properties.BoundingRectangle.ValueOrDefault;
            idPart = $"anon:{type}:{autoId}:{name}:{b.Left}:{b.Top}:{b.Width}:{b.Height}";
        }
        var source = $"{targetIdentity}:{idPart}";
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(source)));
    }

    private static int RunFixture()
    {
        var thread = new Thread(() =>
        {
            System.Windows.Forms.Application.EnableVisualStyles();
            using var form = new FixtureForm();
            form.Shown += (_, _) => Console.WriteLine(JsonSerializer.Serialize(new { pid = Environment.ProcessId, hwnd = form.Handle.ToInt64() }, JsonOptions));
            System.Windows.Forms.Application.Run(form);
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start(); thread.Join(); return 0;
    }

    private sealed class FixtureForm : Form
    {
        protected override bool ShowWithoutActivation => true;
        public FixtureForm()
        {
            Text = "KREO UIA verification fixture";
            Width = 420; Height = 320; ShowInTaskbar = false;
            var state = new System.Windows.Forms.TextBox { Name = "KreoFixtureState", Text = "0", Left = 20, Top = 20, ReadOnly = true };
            var button = new System.Windows.Forms.Button { Name = "KreoFixtureIncrement", Text = "Increment", Left = 160, Top = 20 };
            button.Click += (_, _) => state.Text = (int.Parse(state.Text) + 1).ToString();
            Controls.Add(state); Controls.Add(button);
            Controls.Add(new System.Windows.Forms.TextBox { Name = "KreoFixtureEditable", Text = "initial", Left = 20, Top = 65, Width = 260 });
            Controls.Add(new System.Windows.Forms.CheckBox { Name = "KreoFixtureToggle", Text = "Owned toggle", Left = 20, Top = 105, Width = 160 });
            Controls.Add(new System.Windows.Forms.RadioButton { Name = "KreoFixtureSelect", Text = "Owned selection", Left = 20, Top = 140, Width = 160 });
            Controls.Add(new System.Windows.Forms.ComboBox { Name = "KreoFixtureExpand", Left = 20, Top = 180, Width = 200,
                DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Owned first", "Owned second" } });
            var recreate = new System.Windows.Forms.Button { Name = "KreoFixtureRecreate", Text = "Recreate field", Left = 230, Top = 140, Width = 140 };
            recreate.Click += (_, _) => {
                Controls["KreoFixtureEditable"]!.Dispose();
                Controls.Add(new System.Windows.Forms.TextBox { Name = "KreoFixtureEditable", Text = "replacement", Left = 20, Top = 65, Width = 260 });
            };
            Controls.Add(recreate);
            var slow = new System.Windows.Forms.Button { Name = "KreoFixtureSlow", Text = "Owned slow action", Left = 20, Top = 220, Width = 180 };
            slow.Click += (_, _) => {
                Thread.Sleep(1800);
                state.Text = (int.Parse(state.Text) + 1).ToString();
            };
            Controls.Add(slow);
            var recreateWindow = new System.Windows.Forms.Button { Name = "KreoFixtureRecreateWindow", Text = "Recreate window", Left = 230, Top = 180, Width = 140 };
            recreateWindow.Click += (_, _) => {
                BeginInvoke(new Action(() => {
                    RecreateHandle();
                    CreateControl();
                    Visible = true;
                    Console.WriteLine(JsonSerializer.Serialize(new { pid = Environment.ProcessId, hwnd = Handle.ToInt64() }, JsonOptions));
                }));
            };
            Controls.Add(recreateWindow);
        }
    }
}

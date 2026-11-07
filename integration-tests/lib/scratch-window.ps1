# A window with one text box for a test to type into, driven over its standard
# streams, one JSON object per line. `lib/scratch-window.ts` starts it. Each
# request names an id, which its answer repeats; the box's text and the keys it
# hears are told as they happen. It also presses keys on the test's behalf, with
# no mark, as a keyboard or another program does.

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Web.Extensions
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Web.Extensions, System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public static class Scratch {
  const string CUSTOM = "HearthscaleTestFormat";
  const uint KEYEVENTF_EXTENDEDKEY = 1;
  const uint KEYEVENTF_KEYUP = 2;
  const ushort NEUTRAL = 0xe8;

  [StructLayout(LayoutKind.Sequential)]
  struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct POINT {
    public int x;
    public int y;
  }

  [StructLayout(LayoutKind.Explicit, Size = 40)]
  struct INPUT {
    [FieldOffset(0)] public uint type;
    [FieldOffset(8)] public KEYBDINPUT ki;
    [FieldOffset(8)] public MOUSEINPUT mi;
  }

  [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] inputs, int size);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
  [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr window);
  [DllImport("user32.dll")] static extern bool CloseClipboard();
  [DllImport("user32.dll")] static extern bool EmptyClipboard();
  [DllImport("user32.dll")] static extern IntPtr SetClipboardData(uint format, IntPtr data);
  [DllImport("kernel32.dll")] static extern IntPtr GlobalAlloc(uint flags, UIntPtr bytes);
  [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr memory);
  [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr memory);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT point);

  static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  // A character outside the basic plane arrives as two units, so the box
  // holds half of one between them, which this encoding does not refuse.
  static readonly StreamWriter Out =
    new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false, false)) { AutoFlush = true };
  static TextBox box;
  static Form form;
  static string copyOnChange;

  static void Say(Dictionary<string, object> line) {
    Out.WriteLine(Json.Serialize(line));
  }

  static void Key(ushort vk, ushort scan, bool up, bool extended) {
    uint flags = (up ? KEYEVENTF_KEYUP : 0) | (extended ? KEYEVENTF_EXTENDEDKEY : 0);
    INPUT input = new INPUT { type = 1, ki = new KEYBDINPUT { wVk = vk, wScan = scan, dwFlags = flags } };
    SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT)));
  }

  // The middle button's flags, or a side button's, with the side in the data.
  static void Mouse(int button, bool up) {
    uint flags = button == 3 ? (up ? 0x0040u : 0x0020u) : (up ? 0x0100u : 0x0080u);
    uint data = button == 3 ? 0u : (uint)(button - 3);
    INPUT input = new INPUT { type = 0, mi = new MOUSEINPUT { mouseData = data, dwFlags = flags } };
    SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT)));
  }

  static void Front(IntPtr window) {
    // The system gives the front to the program that sent the last input,
    // and another program may be sending keys at the same moment.
    for (int tries = 0; tries < 50 && GetForegroundWindow() != window; tries++) {
      Key(NEUTRAL, 0, false, false);
      Key(NEUTRAL, 0, true, false);
      SetForegroundWindow(window);
      System.Threading.Thread.Sleep(10);
    }
  }

  static int holdFor = 0;
  static uint heldFrom = 0;

  /** Holds the clipboard open once it changes, as a program that listens to it does. */
  static void HoldOnChange() {
    if (holdFor == 0 || GetClipboardSequenceNumber() == heldFrom) return;
    int milliseconds = holdFor;
    holdFor = 0;
    if (OpenClipboard(form.Handle)) {
      System.Threading.Thread.Sleep(milliseconds);
      CloseClipboard();
    }
  }

  static void Copy(string text) {
    DataObject data = new DataObject();
    data.SetText(text);
    data.SetData(CUSTOM, "kept beside the text");
    // The system's clipboard history can hold it for seconds, past its own tries.
    for (int tries = 1; ; tries++) {
      try {
        Clipboard.SetDataObject(data, true);
        return;
      } catch (ExternalException) {
        if (tries == 15) throw;
      }
    }
  }

  static string copyOnClipboard;
  static uint copiedFrom = 0;

  /** Puts text on the clipboard once it changes, as a program that takes it does,
   *  in one hold, so that no paste key can go between the change and the text. */
  static void CopyOnClipboard() {
    if (copyOnClipboard == null || GetClipboardSequenceNumber() == copiedFrom) return;
    if (!OpenClipboard(form.Handle)) return;
    char[] text = (copyOnClipboard + "\0").ToCharArray();
    IntPtr memory = GlobalAlloc(2, (UIntPtr)(text.Length * 2));
    Marshal.Copy(text, 0, GlobalLock(memory), text.Length);
    GlobalUnlock(memory);
    EmptyClipboard();
    SetClipboardData(13, memory);
    CloseClipboard();
    copyOnClipboard = null;
  }

  static Dictionary<string, object> Handle(Dictionary<string, object> asked) {
    Dictionary<string, object> answer = new Dictionary<string, object>();
    switch ((string)asked["do"]) {
      case "front":
        Front(form.Handle);
        box.Focus();
        answer["front"] = GetForegroundWindow().ToInt64();
        break;
      case "give-front":
        IntPtr given = new IntPtr(Convert.ToInt64(asked["window"]));
        Front(given);
        answer["front"] = GetForegroundWindow().ToInt64();
        break;
      case "key":
        Key(
          Convert.ToUInt16(asked["vk"]),
          Convert.ToUInt16(asked["scan"]),
          (bool)asked["up"],
          (bool)asked["extended"]
        );
        break;
      case "mouse":
        Mouse(Convert.ToInt32(asked["button"]), (bool)asked["up"]);
        break;
      case "point":
        POINT was;
        GetCursorPos(out was);
        SetCursorPos(Convert.ToInt32(asked["x"]), Convert.ToInt32(asked["y"]));
        answer["x"] = was.x;
        answer["y"] = was.y;
        break;
      case "copy":
        Copy((string)asked["text"]);
        break;
      case "copy-on-change":
        copyOnChange = (string)asked["text"];
        break;
      case "copy-on-clipboard":
        copyOnClipboard = (string)asked["text"];
        copiedFrom = GetClipboardSequenceNumber();
        break;
      case "middle":
        answer["x"] = form.Left + form.Width / 2;
        answer["y"] = form.Top + form.Height / 2;
        break;
      case "clipboard":
        // A program that listens to the clipboard holds it for moments, and a
        // read meanwhile fails, finds no text, or finds another format as zeros in
        // a stream.
        string copied = "";
        object custom = null;
        for (int tries = 0; tries < 20; tries++) {
          try {
            IDataObject held = Clipboard.GetDataObject();
            copied = Clipboard.GetText();
            custom = held != null && held.GetDataPresent(CUSTOM) ? held.GetData(CUSTOM) : null;
            if (copied != "" && !(custom is Stream)) break;
          } catch (ExternalException) {}
          System.Threading.Thread.Sleep(25);
        }
        answer["text"] = copied;
        answer["custom"] = custom as string;
        break;
      case "hold-on-change":
        holdFor = Convert.ToInt32(asked["milliseconds"]);
        heldFrom = GetClipboardSequenceNumber();
        break;
      case "clear":
        box.Clear();
        break;
      case "read-only":
        box.ReadOnly = (bool)asked["on"];
        break;
      case "quit":
        Application.Exit();
        break;
    }
    return answer;
  }

  public static void Run() {
    // A failure ends the program, and the test reports it, with no dialog.
    Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
    form = new Form { Text = "Hearthscale test window", Width = 640, Height = 320, KeyPreview = true };
    box = new TextBox { Multiline = true, AcceptsReturn = true, AcceptsTab = true, Dock = DockStyle.Fill };
    form.Controls.Add(box);
    box.TextChanged += (sender, e) => {
      Say(new Dictionary<string, object> { { "text", box.Text } });
      if (copyOnChange != null) {
        string text = copyOnChange;
        copyOnChange = null;
        // The box still holds the clipboard open while it pastes.
        form.BeginInvoke((Action)(() => Copy(text)));
      }
    };
    // A box of many lines has no Ctrl+A of its own.
    box.KeyDown += (sender, e) => {
      if (e.Control && e.KeyCode == Keys.A) {
        box.SelectAll();
        e.SuppressKeyPress = true;
      }
    };
    form.KeyDown += (sender, e) => Say(new Dictionary<string, object> { { "key", e.KeyValue } });
    form.Shown += (sender, e) => Say(new Dictionary<string, object> { { "window", form.Handle.ToInt64() } });
    StreamReader reader = new StreamReader(Console.OpenStandardInput());
    Task<string> next = reader.ReadLineAsync();
    Timer timer = new Timer { Interval = 5 };
    timer.Tick += (sender, e) => {
      HoldOnChange();
      CopyOnClipboard();
      while (next.IsCompleted) {
        string line = next.Result;
        if (line == null) {
          Application.Exit();
          return;
        }
        next = reader.ReadLineAsync();
        Dictionary<string, object> asked = Json.Deserialize<Dictionary<string, object>>(line);
        Dictionary<string, object> answer = Handle(asked);
        answer["id"] = asked["id"];
        Say(answer);
      }
    };
    timer.Start();
    Application.Run(form);
  }
}
'@

try {
  [Scratch]::Run()
} catch {
  [Console]::Error.WriteLine($_.Exception.InnerException)
  exit 1
}

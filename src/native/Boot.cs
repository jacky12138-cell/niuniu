using System;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Threading;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("牛牛同屏")]
[assembly: AssemblyProduct("牛牛同屏")]
[assembly: AssemblyVersion("1.2.0.0")]
[assembly: AssemblyFileVersion("1.2.0.0")]

internal static class Boot {
    internal static readonly string Home = Path.Combine(Environment.GetFolderPath(
        Environment.SpecialFolder.LocalApplicationData), "NiuNiuLive");
#if CHECK
    const string Instance = "Local\\NiuNiuLive.Check";
#else
    const string Instance = "Local\\NiuNiuLive.Desktop";
#endif
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int n);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);

    internal static byte[] Asset(string key) {
        using (Stream stm = Assembly.GetExecutingAssembly().GetManifestResourceStream(key)) {
            if (stm == null) return null;
            using (BinaryReader r = new BinaryReader(stm)) return r.ReadBytes((int)stm.Length);
        }
    }
    static Assembly Resolve(object sender, ResolveEventArgs e) {
        string name = new AssemblyName(e.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
        return Assembly.Load(Asset(name+".dll"));
    }
    static bool SameFile(string name, byte[] data) {
        if (!File.Exists(name)) return false;
        var prior = File.ReadAllBytes(name);
        if (data.Length != prior.Length) return false;
        for (int i = 0; i < prior.Length; i++) if (prior[i] != data[i]) return false;
        return true;
    }
    static string Loader() {
        string folder = Path.Combine(Home, "runtime", "1.0.4402.50");
        Directory.CreateDirectory(folder);
        string file = Path.Combine(folder, "WebView2Loader.dll");
        var data = Asset("WebView2Loader.dll");
        if (!SameFile(file, data)) File.WriteAllBytes(file, data);
        return folder;
    }
    internal static void Notify(Exception ex) {
#if CHECK
        File.AppendAllText("error.log", ex.ToString() + Environment.NewLine);
        Environment.ExitCode = 1;
#else
        MessageBox.Show("未能打开播放器。请确认已安装 Microsoft Edge WebView2 运行时。\n\n"+ex.Message,
            "牛牛同屏", MessageBoxButtons.OK, MessageBoxIcon.Information);
#endif
    }
    [STAThread]
    static void Main() {
        bool owner;
        using (var m = new Mutex(true, Instance, out owner)) {
            if (!owner) {
                var handle=FindWindow(null,"牛牛同屏");
                if(handle!=IntPtr.Zero) {
                    if(IsIconic(handle)) ShowWindow(handle,9);
                    SetForegroundWindow(handle);
                }
                return;
            }
            try {
                AppDomain.CurrentDomain.AssemblyResolve += Resolve;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.ThreadException += delegate(object sender, ThreadExceptionEventArgs e) {
                    Notify(e.Exception);
                    Application.Exit();
                };
                Run(Loader());
            } catch(Exception e) { Notify(e); }
        }
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Run(string folder) { Application.Run(new LiveWindow(folder)); }
}

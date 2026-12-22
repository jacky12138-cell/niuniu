using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Net;
using System.Net.Http;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

internal sealed partial class LiveWindow : Form {
    const string Host="https://niuniu.local/";
    const string Page=Host+"index.html";
    const string Huya="https://www.huya.com/";
    readonly HashSet<string> allowed=new HashSet<string>(StringComparer.Ordinal);
    readonly List<string> firstRooms=new List<string>();
    readonly Dictionary<string,Task<string>> pendingRooms=new Dictionary<string,Task<string>>();
    readonly Dictionary<string,byte[]> assets=new Dictionary<string,byte[]>();
    readonly WebView2 web=new WebView2();
    readonly HttpClient http;
    readonly SemaphoreSlim slots = new SemaphoreSlim(4);
    readonly CancellationTokenSource ending = new CancellationTokenSource();
    readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=3000000};
    static readonly Regex info=new Regex(@"var\s+TT_(ROOM_DATA|PROFILE_INFO)\s*=\s*\{[^\r\n]*?\}\s*;",RegexOptions.Compiled);
    bool fullscreen=false, wasMax=false;
    Rectangle prior;
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd,int msg,IntPtr wParam,IntPtr lParam);

    internal LiveWindow(string loader) {
        CoreWebView2Environment.SetLoaderDllFolderPath(loader);
        Text="牛牛同屏";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        FormBorderStyle=FormBorderStyle.None;
        BackColor=Color.FromArgb(16,17,22);
        AutoScaleMode=AutoScaleMode.None;
        var area=Screen.PrimaryScreen.WorkingArea;
        MinimumSize=new Size(Math.Min(880,area.Width),Math.Min(560,area.Height));
        StartPosition=FormStartPosition.CenterScreen;
        Size=new Size(Math.Min(1560,area.Width-48),Math.Min(920,area.Height-48));
#if CHECK
        ShowInTaskbar=false;
        StartPosition=FormStartPosition.Manual;
        Location=new Point(-5000,40);
        Size=new Size(1560,920);
#else
        WindowState=FormWindowState.Maximized;
#endif
        web.DefaultBackgroundColor=BackColor;
        web.Dock=DockStyle.Fill;
        Controls.Add(web);
        foreach (string line in Encoding.UTF8.GetString(Boot.Asset("rooms.txt")).TrimStart('\uFEFF').Split('\n')) {
            string url=line.Trim();
            if(!url.StartsWith(Huya, StringComparison.Ordinal)) continue;
            var id=url.Substring(Huya.Length);
            if(allowed.Add(id) && firstRooms.Count<3) firstRooms.Add(id);
        }
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        ServicePointManager.DefaultConnectionLimit=8;
        var handler=new HttpClientHandler {
            AutomaticDecompression=DecompressionMethods.Deflate | DecompressionMethods.GZip,
            UseCookies=false, AllowAutoRedirect=false
        };
        http=new HttpClient(handler) {Timeout=TimeSpan.FromSeconds(9),MaxResponseContentBufferSize=1000000};
        http.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36");
        http.DefaultRequestHeaders.AcceptLanguage.ParseAdd("zh-CN,zh;q=0.9");
        Shown+=Start;
        SizeChanged+=delegate { WindowInfo(); };
        FormClosed+=delegate {
            ending.Cancel();
            DropPlayers();
            CloseAccountView();
            accountTick.Dispose();
            http.Dispose();
            web.Dispose();
        };
    }
    protected override CreateParams CreateParams {
        get { var p=base.CreateParams; p.Style |= 0x00020000 | 0x00010000 | 0x00080000; return p; }
    }
    // Borderless windows otherwise cover the taskbar when maximized.
    [StructLayout(LayoutKind.Sequential)]
    struct Limits { public Point reserved, size, point, min, max; }
    protected override void WndProc(ref Message m) {
        base.WndProc(ref m);
        if(m.Msg==0x24 && !fullscreen) {
            var screen=Screen.FromHandle(Handle);
            var work=screen.WorkingArea;
            var v=(Limits)Marshal.PtrToStructure(m.LParam,typeof(Limits));
            v.point=new Point(work.Left-screen.Bounds.Left,work.Top-screen.Bounds.Top);
            v.size=new Point(work.Width,work.Height);
            Marshal.StructureToPtr(v,m.LParam,false);
        }
    }
    void Full(bool on) {
        if(fullscreen==on) return;
        var screen=Screen.FromControl(this);
        if(on) {
            wasMax=WindowState==FormWindowState.Maximized;
            WindowState=FormWindowState.Normal;
            prior=Bounds;
            fullscreen=true;
            Bounds=screen.Bounds;
        } else {
            fullscreen=false;
            Bounds=prior;
            if(wasMax) WindowState=FormWindowState.Maximized;
        }
        WindowInfo();
    }
    void WindowInfo() {
        if(web.IsDisposed || web.CoreWebView2==null || ending.IsCancellationRequested) return;
        Send(new { type="window",full=fullscreen,max=WindowState==FormWindowState.Maximized,
            minimized=WindowState==FormWindowState.Minimized,pin=TopMost });
    }
    void Send(object o) {
        if(ending.IsCancellationRequested||IsDisposed||web.IsDisposed||web.CoreWebView2==null) return;
        if(web.CoreWebView2.Source!=Page) return;
        web.CoreWebView2.PostWebMessageAsJson(json.Serialize(o));
    }
    async void Start(object sender, EventArgs e) {
        try {
            // Overlap public metadata with WebView startup. Leave one connection
            // free for a restored primary room, which the shell requests first.
            foreach(var room in firstRooms) {
                var id=room;
                pendingRooms.Add(id,Task.Run(()=>FetchRoom(id)));
            }
            string profile=Path.Combine(Boot.Home,"Profile");
#if CHECK
            profile=Path.Combine(Directory.GetCurrentDirectory(),"TestProfile");
#endif
            var opt=new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
            var env=await CoreWebView2Environment.CreateAsync(null,profile,opt);
            if(ending.IsCancellationRequested) return;
            await web.EnsureCoreWebView2Async(env);
            browserEnvironment=env;
            accountTick.Tick+=CheckAccount;
            var c=web.CoreWebView2;
            c.IsMuted=true;
            c.Settings.AreDevToolsEnabled=false;
            c.Settings.IsStatusBarEnabled=false;
            c.Settings.AreDefaultContextMenusEnabled=false;
            c.Settings.IsZoomControlEnabled=false;
            c.Settings.AreBrowserAcceleratorKeysEnabled=false;
            c.Settings.IsPinchZoomEnabled=false;
            c.Settings.IsSwipeNavigationEnabled=false;
            c.Settings.IsNonClientRegionSupportEnabled=true;
            c.Settings.AreHostObjectsAllowed=false;
            c.Settings.IsGeneralAutofillEnabled=false;
            c.Settings.IsPasswordAutosaveEnabled=false;
            c.NavigationStarting+=(o,a)=>{ a.Cancel=a.Uri!=Page; };
            c.FrameCreated+=(o,f)=>{
                f.Frame.NavigationStarting+=(s,a)=>{
                    if(!f.Frame.Name.StartsWith("nn-room-",StringComparison.Ordinal)) return;
                    string room=f.Frame.Name.Substring(8);
                    Uri u;
                    if(!allowed.Contains(room)||!Uri.TryCreate(a.Uri,UriKind.Absolute,out u)||
                        u.GetLeftPart(UriPartial.Path)!=Huya+room) a.Cancel=true;
                };
            };
            c.NewWindowRequested+=(o,a)=>{ a.Handled=true; };
            c.PermissionRequested+=(o,a)=>{a.State=CoreWebView2PermissionState.Deny;};
            c.DownloadStarting+=(o,a)=>{a.Cancel=true;};
            await c.AddScriptToExecuteOnDocumentCreatedAsync(
                "((allow)=>{"+Encoding.UTF8.GetString(Boot.Asset("embed.js"))+"})("+json.Serialize(new List<string>(allowed))+");");
            c.AddWebResourceRequestedFilter(Host+"*",CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
            c.WebResourceRequested+=(o,a)=>{
                var path=new Uri(a.Request.Uri).AbsolutePath.TrimStart('/');
                byte[] b;
                if(!assets.TryGetValue(path,out b)) {
                    b=Boot.Asset("web/"+path);
                    if(b!=null) assets[path]=b;
                }
                string ext=Path.GetExtension(path);
                string type=ext==".js"?"text/javascript":ext==".css"?"text/css":ext==".png"?"image/png":ext==".html"?"text/html":"text/plain";
                a.Response=env.CreateWebResourceResponse(new MemoryStream(b??new byte[0]),b==null?404:200,b==null?"Not Found":"OK",
                   "Content-Type: "+type+"; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            };
            c.WebMessageReceived+=MessageFromUi;
#if CHECK
            c.IsMuted=true;
            if(Array.IndexOf(Environment.GetCommandLineArgs(),"--direct")>=0)
                await c.AddScriptToExecuteOnDocumentCreatedAsync("if(window===top && location.origin==='https://niuniu.local') window.nnTestDirect=true;");
            c.IsDocumentPlayingAudioChanged+=(o,a)=>{
                File.AppendAllText("audio.txt",DateTime.Now.ToString("HH:mm:ss")+" "+c.IsDocumentPlayingAudio+"\n");
            };
            c.NavigationCompleted+=async (o,a)=>{
                await c.ExecuteScriptAsync(Encoding.UTF8.GetString(Boot.Asset("e2e.js")));
            };
#endif
            c.Navigate(Page);
        } catch(Exception ex) { if(!ending.IsCancellationRequested) {Boot.Notify(ex); Close();} }
    }
    async void MessageFromUi(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if(e.Source!=Page || ending.IsCancellationRequested) return;
        string msg=e.TryGetWebMessageAsString();
        if(String.IsNullOrEmpty(msg)) return;
        var a=msg.Split(new[]{'|'},3);
        int n;
        switch(a[0]) {
#if !CHECK
            case "sound": mainSound=a.Length==2 && a[1]=="on"; RouteSound(); break;
#endif
            case "ready": WindowInfo(); break;
            case "focusShell": web.Focus(); break;
            case "nativeOpen":
                if(a.Length==3 && allowed.Contains(a[1]) && Int32.TryParse(a[2],out n)) await StartPlayer(a[1],n);
                break;
            case "nativeSet":
                if(a.Length==3) SetPlayer(a[1],a[2]);
                break;
            case "nativeClose":
                if(a.Length==3 && Int32.TryParse(a[2],out n)) DropPlayer(a[1],n);
                break;
            case "nativeLayout":
                if(a.Length==2) LayoutPlayers(a[1]);
                break;
            case "portal":
                if(a.Length==2) await PositionAccount(a[1]);
                break;
            case "signout": await ClearAccount(); break;
            case "close": Close(); break;
            case "min": WindowState=FormWindowState.Minimized; break;
            case "max":
                if(fullscreen) Full(false);
                else WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;
                break;
            case "full": Full(!fullscreen); break;
            case "pin": TopMost=!TopMost; WindowInfo(); break;
            case "size":
                if(!fullscreen && WindowState==FormWindowState.Normal && a.Length>1 &&
                    Int32.TryParse(a[1],out n) && n>=1 && n<=8) {
                    ReleaseCapture();
                    SendMessage(Handle,0x112,(IntPtr)(0xF000+n),IntPtr.Zero);
                }
                break;
            case "open":
                if(a.Length==2 && allowed.Contains(a[1])) {
                    try { Process.Start(new ProcessStartInfo(Huya+a[1]) {UseShellExecute=true}); }
                    catch { Send(new {type="error", message="无法打开默认浏览器"}); }
                }
                break;
            case "room":
                if(a.Length==3 && allowed.Contains(a[1]) && Int32.TryParse(a[2],out n)) await ReadRoom(a[1],n);
                break;
#if CHECK
            case "save":
                if(a.Length==3 && Int32.TryParse(a[1],out n)) {
                    File.WriteAllText("stats-"+n+".json",a[2]);
                    File.AppendAllText("audio.txt",DateTime.Now.ToString("HH:mm:ss")+" snapshot "+n+" "+web.CoreWebView2.IsDocumentPlayingAudio+"\n");
                    using(var fs=File.Create("screen-"+n+".png"))
                        await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,fs);
                    if(n==43 || n==57 || n==41) await CapturePlayers(n);
                }
                break;
            case "resize":
                if(a.Length==3) Size=new Size(Int32.Parse(a[1]),Int32.Parse(a[2]));
                break;
#endif
        }
    }
    async Task<string> FetchRoom(string id) {
        try {
            await slots.WaitAsync(ending.Token).ConfigureAwait(false);
            try {
                using(var r=await http.GetAsync(Huya+id,ending.Token).ConfigureAwait(false)) {
                    r.EnsureSuccessStatusCode();
                    byte[] b=await r.Content.ReadAsByteArrayAsync().ConfigureAwait(false);
                    var meta=new StringBuilder(1800);
                    foreach (Match m in info.Matches(Encoding.UTF8.GetString(b))) meta.AppendLine(m.Value);
                    return meta.ToString();
                }
            } finally { slots.Release(); }
        } catch(Exception) { return ""; }
    }
    async Task ReadRoom(string id,int request) {
        Task<string> load;
        if(pendingRooms.TryGetValue(id,out load)) pendingRooms.Remove(id);
        else load=FetchRoom(id);
        var body=await load;
        if(!ending.IsCancellationRequested) Send(new {type="data",request=request,id=id,body=body});
    }
}

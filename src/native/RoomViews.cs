using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class LiveWindow {
    // Logged-in rooms each navigate to their own top-level Huya page. The
    // profile is shared with the sign-in control, without copying any cookies.
    sealed class RoomView {
        public WebView2 view;
        public int generation;
        public bool audible,ready;
        public string room,url,config;
    }
    readonly Dictionary<string,RoomView> players=new Dictionary<string,RoomView>();
    readonly string playerAdapter=Encoding.UTF8.GetString(Boot.Asset("embed.js"));
    readonly string playerControls=Encoding.UTF8.GetString(Boot.Asset("tile-overlay.js"));
    sealed class Slot {
        public string id {get;set;}
        public int token {get;set;}
        public int[] rect {get;set;}
        public int radius {get;set;}
        public bool hide {get;set;}
    }
    sealed class Surface {
        public int w {get;set;}
        public int h {get;set;}
        public Slot[] slots {get;set;}
        public int[][] holes {get;set;}
    }
    bool Current(RoomView p) {
        RoomView actual;
        return !ending.IsCancellationRequested && players.TryGetValue(p.room,out actual) && actual==p;
    }
    void DropPlayer(string room,int token) {
        RoomView p;
        if(!players.TryGetValue(room,out p) || token!=p.generation) return;
        players.Remove(room);
        Controls.Remove(p.view);
        p.view.Dispose();
    }
    void DropPlayers() {
        foreach(var p in new List<RoomView>(players.Values)) DropPlayer(p.room,p.generation);
    }
    void PlayerFailure(RoomView p) {
        if(!Current(p)) return;
        Send(new { type="player",id=p.room,token=p.generation,report="{\"stage\":\"failed\"}" });
    }
    void SetPlayerMute(RoomView p) {
        var c=p.view.CoreWebView2;
        if(c==null) return;
#if CHECK
        c.IsMuted=true;
#else
        c.IsMuted=!p.audible || !mainSound || (viewMode=="watch" && readyToShow);
#endif
    }
    void SetPlayer(string id,string payload) {
        RoomView p;
        if(!players.TryGetValue(id,out p) || payload.Length>4096) return;
        try {
            var cfg=json.Deserialize<Dictionary<string,object>>(payload);
            if((int)cfg["token"]!=p.generation) return;
            p.audible=(bool)cfg["on"];
            p.config=payload;
            if(p.ready && p.view.CoreWebView2!=null) {
                p.view.CoreWebView2.PostWebMessageAsJson(payload);
                SetPlayerMute(p);
            }
        } catch { PlayerFailure(p); }
    }
    async Task StartPlayer(string room,int token) {
        if(clearing || token<=0) return;
        RoomView prior;
        if(players.TryGetValue(room,out prior)) DropPlayer(room,prior.generation);
        var view=new WebView2 {Visible=false,DefaultBackgroundColor=Color.Black,TabStop=false};
        var p=new RoomView {view=view,room=room,url=Huya+room,generation=token};
        players[room]=p;
        try {
            Controls.Add(view);
            view.BringToFront();
            await view.EnsureCoreWebView2Async(browserEnvironment);
            if(!Current(p)) return;
            var c=view.CoreWebView2;
            c.IsMuted=true;
            c.Settings.AreDevToolsEnabled=false;
            c.Settings.AreHostObjectsAllowed=false;
            c.Settings.IsPasswordAutosaveEnabled=false;
            c.Settings.IsGeneralAutofillEnabled=false;
            c.Settings.AreDefaultContextMenusEnabled=false;
            c.Settings.AreBrowserAcceleratorKeysEnabled=false;
            c.Settings.IsZoomControlEnabled=false;
            c.Settings.IsStatusBarEnabled=false;
            c.Settings.IsPinchZoomEnabled=false;
            c.Settings.IsSwipeNavigationEnabled=false;
            c.NavigationStarting+=(o,e)=>{
                Uri uri;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out uri)||uri.GetLeftPart(UriPartial.Path)!=p.url) { e.Cancel=true;return; }
                p.ready=false;
                c.IsMuted=true;
            };
            c.NavigationCompleted+=(o,e)=>{
                if(!e.IsSuccess && e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled) PlayerFailure(p);
            };
            c.ProcessFailed+=(o,e)=>{if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited) PlayerFailure(p);};
            c.PermissionRequested+=(o,e)=>{e.State=CoreWebView2PermissionState.Deny;};
            c.NewWindowRequested+=(o,e)=>{e.Handled=true;};
            c.DownloadStarting+=(o,e)=>{e.Cancel=true;};
            c.WebMessageReceived+=(o,e)=>{
                Uri source;
                if(!Current(p) || !Uri.TryCreate(e.Source,UriKind.Absolute,out source) ||
                    source.GetLeftPart(UriPartial.Path)!=p.url) return;
                string report=e.WebMessageAsJson;
                if(report.Length>64000) return;
                if(!p.ready) {
                    p.ready=true;
                    if(p.config!=null) SetPlayer(room,p.config);
                }
                // Room reports never enter MessageFromUi's privileged command dispatcher.
                Send(new {type="player",id=room,token=token,report=report});
            };
            await c.AddScriptToExecuteOnDocumentCreatedAsync(
                "((allow,overlayFactory)=>{"+playerAdapter+"\n})("+json.Serialize(new[]{room})+",("+playerControls+"\n));");
            if(Current(p)) c.Navigate(p.url);
        } catch { PlayerFailure(p); }
    }
    static Rectangle ToPixels(int[] v,double sx,double sy) {
        if(v==null||v.Length!=4) return Rectangle.Empty;
        foreach(int n in v) if(n < -30000||n>30000) return Rectangle.Empty;
        return Rectangle.FromLTRB((int)Math.Round(v[0]*sx),(int)Math.Round(v[1]*sy),
            (int)Math.Round(v[2]*sx),(int)Math.Round(v[3]*sy));
    }
    void LayoutPlayers(string data) {
        if(players.Count==0 || data.Length>16000) return;
        Surface s;
        try { s=json.Deserialize<Surface>(data); } catch {return;}
        if(s==null || s.slots==null || s.holes==null || s.w<100 || s.h<100) return;
        double sx=(double)web.ClientSize.Width/s.w,sy=(double)web.ClientSize.Height/s.h;
        foreach(var slot in s.slots) {
            RoomView p;
            if(slot==null || slot.id==null || !players.TryGetValue(slot.id,out p) || slot.token!=p.generation) continue;
            var b=Rectangle.Intersect(web.ClientRectangle,ToPixels(slot.rect,sx,sy));
            if(slot.hide || b.Width<20 || b.Height<20) { p.view.Visible=false;continue; }
            var region=new Region(new Rectangle(Point.Empty,b.Size));
            int r=Math.Min(18,(int)Math.Round(Math.Max(0,slot.radius)*sx));
            if(r>1 && b.Width>r*2 && b.Height>r*2) {
                using(var path=new GraphicsPath()) {
                    path.AddArc(0,0,r*2,r*2,180,90);
                    path.AddArc(b.Width-r*2,0,r*2,r*2,270,90);
                    path.AddLine(b.Width,r,b.Width,b.Height);
                    path.AddLine(b.Width,b.Height,0,b.Height);
                    path.CloseFigure();
                    region.Intersect(path);
                }
            }
            foreach(var hole in s.holes) {
                var cut=ToPixels(hole,sx,sy);
                if(!cut.IntersectsWith(b)) continue;
                cut.Offset(-b.X,-b.Y);
                region.Exclude(cut);
            }
            p.view.Bounds=b;
            p.view.Region=region;
            p.view.Visible=true;
        }
    }
#if CHECK
    async Task CapturePlayers(int n) {
        foreach(var p in new List<RoomView>(players.Values)) {
            if(!Current(p)||!p.view.Visible||!p.ready) continue;
            try {
                using(var fs=File.Create("tile-"+n+"-"+p.room+".png"))
                    await p.view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,fs);
            } catch { }
        }
    }
#endif
}

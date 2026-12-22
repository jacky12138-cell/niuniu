using System;
using System.Drawing;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class LiveWindow {
    // One first-party view shared between sign-in, the dock and the expanded
    // official room. It has no shell bridge, credentials API or player script.
    CoreWebView2Environment browserEnvironment;
    WebView2 accountView;
    readonly Timer accountTick=new Timer { Interval=800 };
    readonly string officialScript=Encoding.UTF8.GetString(Boot.Asset("official.js"));
    bool checking,clearing,readyToShow;
    int revision;
    string roomId,viewMode,lastReport;
    Rectangle bounds,dockClip;
    int dockWidth,dockHeight;
    bool lightDock;
    // Reuse only the last room's already paused page. Never share a text
    // field or copy a draft across rooms, even when switching very quickly.
    WebView2 previousDock;
    string previousRoom;
    double accountZoom=1;
    bool suppressed;
    bool Probing {get{return viewMode=="probe" || viewMode=="roomProbe";}}
#if !CHECK
    bool mainSound;
#endif
    void RouteSound() {
#if !CHECK
        if(ending.IsCancellationRequested) return;
        var official=accountView==null?null:accountView.CoreWebView2;
        bool watch=viewMode=="watch" && readyToShow && official!=null;
        if(official!=null) official.IsMuted=!watch || !mainSound;
        web.CoreWebView2.IsMuted=watch || !mainSound;
        foreach(var player in players.Values) SetPlayerMute(player);
#endif
    }
    sealed class Placement {
        public string room {get;set;}
        public string mode {get;set;}
        public int width {get;set;}
        public int height {get;set;}
        public int x {get;set;}
        public int y {get;set;}
        public int w {get;set;}
        public int h {get;set;}
        public bool hide {get;set;}
        public bool light {get;set;}
    }
    sealed class Report {
        public string status {get;set;}
        public string nick {get;set;}
        public bool opened {get;set;}
        public bool composer {get;set;}
        public bool limited {get;set;}
        public bool challenge {get;set;}
    }
    void ClearPreviousDock() {
        if(previousDock==null) return;
        Controls.Remove(previousDock);
        previousDock.Dispose();
        previousDock=null;
        previousRoom=null;
    }
    void CloseAccountView(bool switchingRoom=false) {
        revision++;
        accountTick.Stop();
        var old=accountView;
        if(!switchingRoom) ClearPreviousDock();
        if(switchingRoom && old!=null && viewMode=="dock" && readyToShow) {
            ClearPreviousDock();
            old.Enabled=false;
            old.Visible=false;
            previousRoom=roomId;
            previousDock=old;
            old=null;
        }
        accountView=null;
        roomId=viewMode=lastReport=null;
        readyToShow=false;
        if(old!=null) {
            Controls.Remove(old);
            old.Dispose();
            RouteSound();
        }
    }
    void AccountFailed() {
        var id=roomId;
        var mode=viewMode;
        CloseAccountView();
        Send(new {type="portal",room=id,mode=mode,status="error"});
    }
    void PlaceView() {
        if(accountView==null) return;
        bool dock=viewMode=="dock";
        bool show=readyToShow && !suppressed;
        accountView.Enabled=show;
        if(Probing) accountView.Region=new Region(new Rectangle(0,0,1,1));
        else if(dock) {
            // Huya schedules the speaker with requestAnimationFrame. An
            // invisible WebView can therefore wait for its own visibility.
            // Keep a live desktop viewport. Clip its client area to the dock.
            var clip=show?dockClip:new Rectangle(dockClip.X,dockClip.Y,1,1);
            accountView.Region=new Region(clip);
        } else accountView.Region=null;
        accountView.Bounds=bounds;
        if(Math.Abs(accountView.ZoomFactor-accountZoom)>.001) accountView.ZoomFactor=accountZoom;
        accountView.Visible=dock || Probing || show;
        RouteSound();
        if(accountView.Visible) accountView.BringToFront();
    }
    static bool IsAccountPage(string mode) {
        return mode=="login" || mode=="probe";
    }
    async Task PositionAccount(string data) {
        if(clearing) return;
        if(data=="close") { CloseAccountView();return; }
        if(data.Length>600) return;
        Placement p;
        try {p=json.Deserialize<Placement>(data);} catch {return;}
        if(p==null || !allowed.Contains(p.room) ||
           !(IsAccountPage(p.mode) || p.mode=="loginPage" || p.mode=="roomProbe" || p.mode=="full" || p.mode=="dock" || p.mode=="watch")) return;
        bool dock=p.mode=="dock";
        bool account=IsAccountPage(p.mode);
        bool swap=dock && viewMode=="dock" && roomId!=p.room;
        WebView2 cached=null;
        if(swap && previousDock!=null && previousRoom==p.room) {
            cached=previousDock;previousDock=null;previousRoom=null;
        }
        if(roomId!=p.room || (viewMode!=p.mode && (account || IsAccountPage(viewMode) ||
           p.mode=="loginPage" || viewMode=="loginPage"))) CloseAccountView(swap);
        if(p.width<200 || p.height<140 || p.width>30000 || p.height>30000 ||
           p.x<0 || p.y<0 || p.w<100 || p.h<(dock?40:65) || p.w>p.width || p.h>p.height ||
           p.x>p.width-p.w+1 || p.y>p.height-p.h+1) {
            if(cached!=null) {Controls.Remove(cached);cached.Dispose();}
            return;
        }
        double x=(double)web.ClientSize.Width/p.width,y=(double)web.ClientSize.Height/p.height;
        // Leave room for both versions of Huya's fixed-size login dialog.
        accountZoom=p.mode=="login"?Math.Max(.25,Math.Min(1,Math.Min(p.w/728.0,p.h/426.0))):
                    p.mode=="dock" || p.mode=="probe"?1:Math.Max(.66,Math.Min(1,p.w/1220.0));
        bounds=Rectangle.FromLTRB((int)Math.Round(x*p.x),(int)Math.Round(y*p.y),
               (int)Math.Round(x*(p.x+p.w)),(int)Math.Round(y*(p.y+p.h)));
        if(dock) {
            int w=(int)Math.Round(Math.Max(1220,p.w)*x),h=(int)Math.Round(Math.Max(760,p.h)*y);
            dockClip=new Rectangle(w-bounds.Width,h-bounds.Height,bounds.Width,bounds.Height);
            bounds=new Rectangle(bounds.Right-w,bounds.Bottom-h,w,h);
            dockWidth=p.w;dockHeight=p.h;lightDock=p.light;
        }
        suppressed=p.hide || p.mode=="roomProbe" || p.mode=="probe";
        if(viewMode!=p.mode) {
            revision++; lastReport=null;
            accountTick.Interval=dock?170:p.mode=="login" || p.mode=="loginPage"?250:800;
            viewMode=p.mode;
            readyToShow=false;
        }
        if(cached!=null) {
            accountView=cached;
            roomId=p.room;
            accountTick.Start();
        }
        if(accountView!=null) {
            PlaceView();
            if(accountTick.Enabled) CheckAccount(null,EventArgs.Empty);
            return;
        }
        roomId=p.room;
        var child=accountView=new WebView2 { Visible=false, Bounds=bounds, DefaultBackgroundColor=BackColor };
        Controls.Add(child);
        child.ZoomFactor=accountZoom;
        if(dock || Probing) PlaceView();
        try {
            await child.EnsureCoreWebView2Async(browserEnvironment);
            if(child!=accountView || ending.IsCancellationRequested) return;
            var c=child.CoreWebView2;
            c.IsMuted=true;
            c.Settings.IsWebMessageEnabled=false;
            c.Settings.AreHostObjectsAllowed=false;
            c.Settings.AreDevToolsEnabled=false;
            c.Settings.IsPasswordAutosaveEnabled=false;
            c.Settings.IsGeneralAutofillEnabled=false;
            c.Settings.IsZoomControlEnabled=false;
            c.Settings.AreDefaultContextMenusEnabled=false;
            c.Settings.IsStatusBarEnabled=false;
            c.Settings.AreBrowserAcceleratorKeysEnabled=false;
            c.Settings.IsSwipeNavigationEnabled=false;
            var page=Huya+(account?"g":roomId);
            var url=page+(p.mode=="login" || p.mode=="loginPage"?"?evt_fe=login":"");
            c.NavigationStarting+=(o,a)=>{
                Uri uri;
                if(child!=accountView || !Uri.TryCreate(a.Uri,UriKind.Absolute,out uri) ||
                   uri.GetLeftPart(UriPartial.Path)!=page ||
                   (account && uri.Query.Length>0 && (p.mode!="login" || uri.Query!="?evt_fe=login"))) {
                    a.Cancel=true;return;
                }
                revision++;
                lastReport=null;
                readyToShow=false;
                if(viewMode=="dock" || Probing) PlaceView();
                else child.Visible=false;
                accountTick.Stop();
            };
            c.NewWindowRequested+=(o,a)=>{a.Handled=true;};
            c.PermissionRequested+=(o,a)=>{a.State=CoreWebView2PermissionState.Deny;};
            c.DownloadStarting+=(o,a)=>{a.Cancel=true;};
            // A slow script on the page can postpone DOMContentLoaded even
            // though the account header or sign-in dialog is already ready.
            c.ContentLoading+=(o,a)=>{
                if(child==accountView) accountTick.Start();
            };
            c.DOMContentLoaded+=(o,a)=>{
                if(child!=accountView) return;
                accountTick.Start();
                CheckAccount(null,EventArgs.Empty);
            };
            c.NavigationCompleted+=(o,a)=>{
                if(child==accountView && !a.IsSuccess && a.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
                    AccountFailed();
            };
            c.ProcessFailed+=(o,a)=>{if(child==accountView && a.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited) AccountFailed();};
            c.Navigate(url);
        } catch { if(child==accountView) AccountFailed(); }
    }
    async void CheckAccount(object sender,EventArgs e) {
        if(checking || accountView==null || !accountTick.Enabled) return;
        var old=revision;
        checking=true;
        try {
            var c=accountView.CoreWebView2;
            string call="("+officialScript+"\n)("+json.Serialize(roomId)+","+json.Serialize(viewMode)+","+
                json.Serialize(new {width=dockWidth,height=dockHeight,light=lightDock})+")";
            string result=await c.ExecuteScriptAsync(call);
            if(old!=revision || accountView==null || result==null || result.Length>1024) return;
            var report=json.Deserialize<Report>(result);
            if(report==null || (report.status!="signed" && report.status!="guest" && report.status!="pending")) return;
            bool show=viewMode=="login"?report.opened && report.status!="signed":
                      viewMode=="dock"?report.status=="signed" && (report.composer || report.limited):viewMode!="probe" && viewMode!="roomProbe";
            if(viewMode=="dock") accountTick.Interval=show?800:170;
            if(readyToShow!=show) {readyToShow=show;PlaceView();}
            if(result==lastReport) return;
            lastReport=result;
            Send(new {type="portal",room=roomId,mode=viewMode,status=report.status,
                nick=report.nick,opened=report.opened,composer=report.composer,limited=report.limited,challenge=report.challenge});
        } catch { if(old==revision) AccountFailed(); }
        finally { checking=false; }
    }
    async Task ClearAccount() {
        if(clearing) return;
        clearing=true;
        DropPlayers();
        CloseAccountView();
        try {
            // Clear only this app's profile. The UI restores its own non-account preferences.
            await web.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllSite);
            Send(new {type="signedOut",ok=true});
        } catch { Send(new {type="signedOut",ok=false}); }
        finally { clearing=false; }
    }
}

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
    bool checking,clearing,requestLogin,readyToShow;
    int revision;
    string roomId,viewMode,lastReport;
    Rectangle bounds;
    double accountZoom=1;
    bool suppressed;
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
    }
    sealed class Report {
        public string status {get;set;}
        public string nick {get;set;}
        public bool opened {get;set;}
        public bool composer {get;set;}
        public bool challenge {get;set;}
    }
    void CloseAccountView() {
        revision++;
        accountTick.Stop();
        var old=accountView;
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
        CloseAccountView();
        Send(new {type="portal",room=id,status="error"});
    }
    void PlaceView() {
        if(accountView==null) return;
        accountView.Bounds=bounds;
        if(Math.Abs(accountView.ZoomFactor-accountZoom)>.001) accountView.ZoomFactor=accountZoom;
        accountView.Visible=readyToShow && !suppressed;
        RouteSound();
        if(accountView.Visible) accountView.BringToFront();
    }
    async Task PositionAccount(string data) {
        if(clearing) return;
        if(data=="close") { CloseAccountView();return; }
        if(data.Length>600) return;
        Placement p;
        try {p=json.Deserialize<Placement>(data);} catch {return;}
        if(p==null || !allowed.Contains(p.room) ||
           !(p.mode=="login" || p.mode=="full" || p.mode=="dock" || p.mode=="watch") ||
           p.width<200 || p.height<140 || p.width>30000 || p.height>30000 ||
           p.x<0 || p.y<0 || p.w<100 || p.h<65 || p.w>p.width || p.h>p.height ||
           p.x>p.width-p.w+1 || p.y>p.height-p.h+1) return;
        double x=(double)web.ClientSize.Width/p.width,y=(double)web.ClientSize.Height/p.height;
        accountZoom=p.mode=="dock"?1:Math.Max(.66,Math.Min(1,p.w/1220.0));
        bounds=Rectangle.FromLTRB((int)Math.Round(x*p.x),(int)Math.Round(y*p.y),
               (int)Math.Round(x*(p.x+p.w)),(int)Math.Round(y*(p.y+p.h)));
        suppressed=p.hide;
        if(roomId!=p.room) CloseAccountView();
        if(viewMode!=p.mode) {
            revision++; lastReport=null;
            requestLogin=p.mode=="login";
            viewMode=p.mode;
            readyToShow=false;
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
            var url=Huya+roomId;
            c.NavigationStarting+=(o,a)=>{
                Uri uri;
                if(!Uri.TryCreate(a.Uri,UriKind.Absolute,out uri)||uri.GetLeftPart(UriPartial.Path)!=url) {
                    a.Cancel=true;return;
                }
                revision++;
                lastReport=null;
                readyToShow=false;
                child.Visible=false;
                accountTick.Stop();
            };
            c.NewWindowRequested+=(o,a)=>{a.Handled=true;};
            c.PermissionRequested+=(o,a)=>{a.State=CoreWebView2PermissionState.Deny;};
            c.DownloadStarting+=(o,a)=>{a.Cancel=true;};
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
            string call="("+officialScript+"\n)("+json.Serialize(roomId)+","+json.Serialize(viewMode)+","+(requestLogin?"true":"false")+")";
            string result=await c.ExecuteScriptAsync(call);
            if(old!=revision || accountView==null || result==null || result.Length>1024) return;
            var report=json.Deserialize<Report>(result);
            if(report==null || (report.status!="signed" && report.status!="guest" && report.status!="pending")) return;
            if(report.opened || report.status=="signed") requestLogin=false;
            bool show=viewMode!="dock" || (report.status=="signed" && report.composer);
            if(readyToShow!=show) {readyToShow=show;PlaceView();}
            if(result==lastReport) return;
            lastReport=result;
            Send(new {type="portal",room=roomId,mode=viewMode,status=report.status,
                nick=report.nick,composer=report.composer,challenge=report.challenge});
        } catch { if(old==revision) AccountFailed(); }
        finally { checking=false; }
    }
    async Task ClearAccount() {
        if(clearing) return;
        clearing=true;
        CloseAccountView();
        try {
            // Clear only this app's profile. The UI restores its own non-account preferences.
            await web.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllSite);
            Send(new {type="signedOut",ok=true});
        } catch { Send(new {type="signedOut",ok=false}); }
        finally { clearing=false; }
    }
}

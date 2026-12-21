// Fenêtre du launcher : affiche l'interface SDG Launcher (WebView2),
// télécharge / met à jour SDG depuis GitHub et lance le jeu.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SDGLauncher
{
    class LauncherForm : Form
    {
        const string Raw = "https://raw.githubusercontent.com/matheo7-frz/SDG/main/";
        const string Host = "sdg.local";
        readonly string appDir = Path.Combine(Program.InstallDir, "app");
        readonly string webDir = Path.Combine(Program.InstallDir, "webview");
        readonly WebView2 web;
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        static readonly HttpClient http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
        string onlineJson;
        CoreWebView2Environment env;
        bool updateAsked;
        bool fullscreen; FormWindowState prevState; FormBorderStyle prevBorder;

        public LauncherForm()
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            Text = "SDG Launcher";
            BackColor = Color.FromArgb(18, 3, 31);
            ClientSize = new Size(1280, 760);
            MinimumSize = new Size(900, 560);
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = new Icon(new MemoryStream(Res.Bytes("sdg.ico"))); } catch { }
            web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(18, 3, 31) };
            Controls.Add(web);
            ExtractUi(false);
            Load += async (s, e) => await InitWeb();
        }

        // copie l'interface rangée dans le .exe (1er lancement, ou si elle manque)
        void ExtractUi(bool force)
        {
            Directory.CreateDirectory(appDir);
            if (!force && File.Exists(Path.Combine(appDir, "index.html"))) return;
            foreach (var n in Res.Names().Where(x => x.StartsWith("ui/")))
            {
                string rel = n.Substring(3).Replace('/', Path.DirectorySeparatorChar);
                string dst = Path.Combine(appDir, rel);
                Directory.CreateDirectory(Path.GetDirectoryName(dst));
                File.WriteAllBytes(dst, Res.Bytes(n));
            }
        }

        async Task InitWeb()
        {
            try
            {
                var opt = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
                env = await CoreWebView2Environment.CreateAsync(null, webDir, opt);
                await web.EnsureCoreWebView2Async(env);
            }
            catch (Exception ex)
            {
                if (MessageBox.Show("SDG Launcher a besoin de « Microsoft Edge WebView2 » (déjà présent sur Windows 11 en général).\n\nVeux-tu ouvrir la page de téléchargement ?\n\n(" + ex.Message + ")", "SDG Launcher", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
                    OpenUrl("https://developer.microsoft.com/microsoft-edge/webview2/");
                Close(); return;
            }
            var w = web.CoreWebView2;
            w.Settings.AreDevToolsEnabled = false;
            w.Settings.AreDefaultContextMenusEnabled = false;
            w.Settings.IsStatusBarEnabled = false;
            w.Settings.IsZoomControlEnabled = false;
            w.Settings.AreBrowserAcceleratorKeysEnabled = false;
            w.SetVirtualHostNameToFolderMapping(Host, appDir, CoreWebView2HostResourceAccessKind.Allow);
            w.WebMessageReceived += OnMessage;
            w.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                // connexion Discord : petite fenêtre par-dessus le launcher
                if (e.Uri.StartsWith("https://discord.com/oauth2/") || e.Uri.StartsWith("https://discord.com/api/oauth2/"))
                    new LoginForm(env, e.Uri, (tok, exp) => Post("{\"type\":\"discord\",\"token\":\"" + tok + "\",\"expiresIn\":\"" + exp + "\"}")).Show(this);
                else OpenUrl(e.Uri);
            };
            w.ContainsFullScreenElementChanged += (s, e) => SetFullscreen(w.ContainsFullScreenElement);
            w.DocumentTitleChanged += (s, e) => Text = w.DocumentTitle.Contains("SDG —") ? "SDG" : "SDG Launcher";
            web.KeyDown += (s, e) => { if (e.KeyCode == Keys.F11) SetFullscreen(!fullscreen); };
            w.Navigate("https://" + Host + "/index.html");
        }

        void SetFullscreen(bool on)
        {
            if (on == fullscreen) return;
            fullscreen = on;
            if (on) { prevState = WindowState; prevBorder = FormBorderStyle; FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Normal; WindowState = FormWindowState.Maximized; }
            else { FormBorderStyle = prevBorder; WindowState = prevState; }
        }

        static void OpenUrl(string url)
        {
            if (url == null || !(url.StartsWith("https://") || url.StartsWith("http://"))) return;
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }

        void Post(string jsonText) { if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(jsonText); }

        async void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            Dictionary<string, object> m;
            try { m = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson); } catch { return; }
            string cmd = m.ContainsKey("cmd") ? m["cmd"] as string : null;
            if (cmd == "check") await Check();
            else if (cmd == "update") await DoUpdate();
            else if (cmd == "uninstall") { Uninstall(); Post("{\"type\":\"uninstalled\"}"); }
            else if (cmd == "fullscreen") SetFullscreen(m.ContainsKey("on") && (m["on"] as bool? ?? false));
        }

        string LocalJson()
        {
            string p = Path.Combine(appDir, "version.json");
            if (!File.Exists(p) || !File.Exists(Path.Combine(appDir, "jeu", "index.html"))) return null;
            try { return File.ReadAllText(p); } catch { return null; }
        }

        async Task Check()
        {
            onlineJson = null;
            try
            {
                string s = await http.GetStringAsync(Raw + "version.json?t=" + DateTime.UtcNow.Ticks);
                json.DeserializeObject(s); // vérifie que c'est du JSON valide
                onlineJson = s;
            }
            catch { }
            Post("{\"type\":\"versions\",\"local\":" + (LocalJson() ?? "null") + ",\"online\":" + (onlineJson ?? "null") + "}");
            await CheckSelfUpdate();
        }

        static bool SafePath(string p) { return !string.IsNullOrEmpty(p) && !p.Contains("..") && !Path.IsPathRooted(p) && !p.Contains(":"); }

        async Task DoUpdate()
        {
            bool ok = false, uiChanged = false;
            try
            {
                if (onlineJson == null) await CheckQuiet();
                var v = json.Deserialize<Dictionary<string, object>>(onlineJson);
                string ver = v["version"] as string;
                var files = new List<Tuple<string, long, bool>>();
                foreach (var key in new[] { "fichiers", "launcher_fichiers" })
                {
                    if (!v.ContainsKey(key)) continue;
                    foreach (var o in (ArrayList)v[key])
                    {
                        var a = (ArrayList)o;
                        string p = a[0] as string; long size = Convert.ToInt64(a[1]);
                        if (SafePath(p)) files.Add(Tuple.Create(p, size, key == "launcher_fichiers"));
                    }
                }
                long total = files.Sum(x => x.Item2);
                string stage = Path.Combine(Program.InstallDir, "maj");
                if (Directory.Exists(stage)) Directory.Delete(stage, true);
                Directory.CreateDirectory(stage);
                dl = new DlState { Files = files, Total = total, Stage = stage, Ver = ver };
                var tasks = new List<Task>();
                for (int k = 0; k < 4; k++) tasks.Add(Task.Run(() => Worker()));
                await Task.WhenAll(tasks);
                Exception failed = dl.Failed;
                if (failed != null) throw failed;
                // tout est téléchargé : on remplace l'ancienne version
                string jeu = Path.Combine(appDir, "jeu");
                if (Directory.Exists(jeu)) Directory.Delete(jeu, true);
                foreach (var f in files)
                {
                    string src = Path.Combine(stage, f.Item1.Replace('/', Path.DirectorySeparatorChar));
                    string dst = Path.Combine(appDir, f.Item1.Replace('/', Path.DirectorySeparatorChar));
                    Directory.CreateDirectory(Path.GetDirectoryName(dst));
                    if (f.Item3 && File.Exists(dst) && new FileInfo(dst).Length == new FileInfo(src).Length && File.ReadAllBytes(dst).SequenceEqual(File.ReadAllBytes(src))) continue;
                    if (f.Item3) uiChanged = true;
                    File.Copy(src, dst, true);
                }
                File.WriteAllText(Path.Combine(appDir, "version.json"), onlineJson);
                try { Directory.Delete(stage, true); } catch { }
                ok = true;
            }
            catch (Exception ex) { Debug.WriteLine(ex); }
            Post("{\"type\":\"done\",\"ok\":" + (ok ? "true" : "false") + ",\"uiChanged\":" + (uiChanged ? "true" : "false") + "}");
        }

        class DlState { public List<Tuple<string, long, bool>> Files; public long Total, Done; public int Idx = -1; public string Stage, Ver; public Exception Failed; public DateTime LastPost = DateTime.MinValue; }
        DlState dl;

        async Task Worker()
        {
            var st = dl;
            while (st.Failed == null)
            {
                int i = Interlocked.Increment(ref st.Idx);
                if (i >= st.Files.Count) return;
                var f = st.Files[i];
                string dst = Path.Combine(st.Stage, f.Item1.Replace('/', Path.DirectorySeparatorChar));
                Directory.CreateDirectory(Path.GetDirectoryName(dst));
                for (int t = 0; ; t++)
                {
                    try
                    {
                        byte[] b = await http.GetByteArrayAsync(Raw + Uri.EscapeUriString(f.Item1) + "?v=" + st.Ver).ConfigureAwait(false);
                        File.WriteAllBytes(dst, b);
                        break;
                    }
                    catch (Exception ex) { if (t >= 2) { st.Failed = ex; return; } await Task.Delay(800).ConfigureAwait(false); }
                }
                long d = Interlocked.Add(ref st.Done, f.Item2);
                if ((DateTime.Now - st.LastPost).TotalMilliseconds > 80 || d >= st.Total)
                {
                    st.LastPost = DateTime.Now;
                    long tot = st.Total;
                    BeginInvoke((Action)(() => Post("{\"type\":\"progress\",\"done\":" + d + ",\"total\":" + tot + "}")));
                }
            }
        }

        // nouvelle version du launcher (.exe) publiée sur GitHub ?
        async Task CheckSelfUpdate()
        {
            if (updateAsked || onlineJson == null) return;
            try
            {
                var v = json.Deserialize<Dictionary<string, object>>(onlineJson);
                if (!v.ContainsKey("exe_version")) return;
                var online = new Version(v["exe_version"] as string);
                if (online <= new Version(Program.Version)) return;
                updateAsked = true;
                // pas plus d'un essai toutes les 15 minutes pour la même version (évite toute boucle)
                string mark = Path.Combine(Program.InstallDir, "maj-launcher.txt");
                try { var old = File.Exists(mark) ? File.ReadAllText(mark).Split(new[] { '|' }) : null; if (old != null && old.Length == 2 && old[0] == online.ToString() && (DateTime.UtcNow - new DateTime(long.Parse(old[1]), DateTimeKind.Utc)).TotalMinutes < 15) return; } catch { }
                File.WriteAllText(mark, online + "|" + DateTime.UtcNow.Ticks);
                byte[] b = await http.GetByteArrayAsync(Raw + "telecharger/SDG-Launcher-Setup.exe?v=" + online + "&t=" + DateTime.UtcNow.Ticks);
                string tmp = Path.Combine(Path.GetTempPath(), "SDG-Launcher-Setup.exe");
                File.WriteAllBytes(tmp, b);
                // on vérifie que le fichier reçu est bien la nouvelle version (GitHub peut renvoyer l'ancienne quelques minutes)
                var got = System.Reflection.AssemblyName.GetAssemblyName(tmp).Version;
                if (new Version(got.Major, got.Minor, Math.Max(0, got.Build)) < online) return;
                // mise à jour automatique, sans question : on prévient juste l'interface
                Post("{\"type\":\"selfupdate\",\"version\":\"" + online + "\"}");
                await Task.Delay(800);
                Process.Start(new ProcessStartInfo(tmp, "--maj") { UseShellExecute = true });
                Application.Exit();
            }
            catch (Exception ex) { Debug.WriteLine(ex); }
        }

        async Task CheckQuiet()
        {
            onlineJson = await http.GetStringAsync(Raw + "version.json?t=" + DateTime.UtcNow.Ticks);
        }

        void Uninstall()
        {
            try { string jeu = Path.Combine(appDir, "jeu"); if (Directory.Exists(jeu)) Directory.Delete(jeu, true); } catch { }
            try { File.Delete(Path.Combine(appDir, "version.json")); } catch { }
        }
    }
}

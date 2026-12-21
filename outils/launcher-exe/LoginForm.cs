// Petite fenêtre de connexion Discord (par-dessus SDG Launcher)
using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SDGLauncher
{
    class LoginForm : Form
    {
        readonly WebView2 web;
        readonly Action<string, string> done;
        bool finished;

        public LoginForm(CoreWebView2Environment env, string url, Action<string, string> onDone)
        {
            done = onDone;
            Text = "Connexion avec Discord — SDG Launcher";
            ClientSize = new Size(520, 820);
            StartPosition = FormStartPosition.CenterParent;
            BackColor = Color.FromArgb(30, 31, 34);
            MinimizeBox = false;
            ShowInTaskbar = false;
            try { Icon = new Icon(new MemoryStream(Res.Bytes("sdg.ico"))); } catch { }
            web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(30, 31, 34) };
            Controls.Add(web);
            Load += async (s, e) =>
            {
                try
                {
                    await web.EnsureCoreWebView2Async(env);
                    web.CoreWebView2.Settings.AreDevToolsEnabled = false;
                    web.CoreWebView2.NavigationStarting += OnNav;
                    web.CoreWebView2.NewWindowRequested += (o, a) => { a.Handled = true; web.CoreWebView2.Navigate(a.Uri); };
                    web.CoreWebView2.Navigate(url);
                }
                catch (Exception ex) { MessageBox.Show(this, "Connexion impossible : " + ex.Message, "SDG Launcher"); Close(); }
            };
        }

        // Discord renvoie vers https://sdg.local/index.html#access_token=... : on récupère le jeton et on ferme
        void OnNav(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (finished || !e.Uri.StartsWith("https://sdg.local/")) return;
            e.Cancel = true;
            finished = true;
            string frag = "";
            try { frag = new Uri(e.Uri).Fragment.TrimStart('#'); } catch { }
            string token = null, exp = "604800", err = null;
            foreach (var part in frag.Split(new[] { '&' }))
            {
                int i = part.IndexOf('='); if (i <= 0) continue;
                string k = part.Substring(0, i), v = Uri.UnescapeDataString(part.Substring(i + 1));
                if (k == "access_token") token = v; else if (k == "expires_in") exp = v; else if (k == "error") err = v;
            }
            if (token != null && System.Text.RegularExpressions.Regex.IsMatch(token, "^[A-Za-z0-9._-]{10,200}$") && System.Text.RegularExpressions.Regex.IsMatch(exp, "^[0-9]{1,9}$"))
                done(token, exp);
            else if (err != null && err != "access_denied")
                MessageBox.Show(this, "Discord a refusé la connexion (" + err + ").", "SDG Launcher");
            Close();
        }
    }
}

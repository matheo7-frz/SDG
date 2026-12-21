// Fenêtre d'installation de SDG Launcher
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace SDGLauncher
{
    class InstallForm : Form
    {
        readonly CheckBox chkDesk;
        readonly Button btn;
        readonly Label status;
        readonly ProgressBar bar;
        readonly Image logo;
        static readonly Color Orange = Color.FromArgb(255, 176, 32), Lilac = Color.FromArgb(217, 168, 255);

        public InstallForm()
        {
            Text = "Installer SDG Launcher";
            ClientSize = new Size(560, 360);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(22, 4, 40);
            ForeColor = Color.White;
            Font = new Font("Segoe UI", 10f);
            DoubleBuffered = true;
            try { Icon = new Icon(new MemoryStream(Res.Bytes("sdg.ico"))); } catch { }
            try { logo = Image.FromStream(new MemoryStream(Res.Bytes("ui/icons/icon-192.png"))); } catch { }

            var title = new Label { Text = "SDG LAUNCHER", Font = new Font("Impact", 30f), ForeColor = Orange, AutoSize = true, Location = new Point(150, 34), BackColor = Color.Transparent };
            var sub = new Label { Text = "Le launcher de SDG Battle Royale — fait par math_0235", ForeColor = Lilac, AutoSize = true, Location = new Point(153, 88), BackColor = Color.Transparent };
            var where = new Label { Text = "Dossier : " + Program.InstallDir, ForeColor = Color.FromArgb(170, 150, 195), Font = new Font("Segoe UI", 8.5f), AutoSize = false, Size = new Size(500, 36), Location = new Point(30, 150), BackColor = Color.Transparent };
            chkDesk = new CheckBox { Text = "Créer un raccourci sur le bureau", Checked = true, AutoSize = true, Location = new Point(30, 192), BackColor = Color.Transparent, ForeColor = Color.White };
            bar = new ProgressBar { Location = new Point(30, 236), Size = new Size(500, 14), Visible = false };
            status = new Label { Text = "", ForeColor = Lilac, AutoSize = true, Location = new Point(30, 256), BackColor = Color.Transparent };
            btn = new Button { Text = "INSTALLER", Font = new Font("Impact", 18f), Size = new Size(220, 54), Location = new Point(310, 284), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(255, 150, 30), ForeColor = Color.FromArgb(42, 8, 72), Cursor = Cursors.Hand };
            btn.FlatAppearance.BorderSize = 0;
            btn.FlatAppearance.MouseOverBackColor = Color.FromArgb(255, 190, 70);
            btn.Click += async (s, e) => await DoInstall();
            var cancel = new Button { Text = "Annuler", Size = new Size(100, 54), Location = new Point(200, 284), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(50, 20, 80), ForeColor = Color.White };
            cancel.FlatAppearance.BorderColor = Color.FromArgb(90, 60, 120);
            cancel.Click += (s, e) => Close();
            Controls.AddRange(new Control[] { title, sub, where, chkDesk, bar, status, btn, cancel });
            if (File.Exists(Program.InstalledExe)) { btn.Text = "METTRE À JOUR"; status.Text = "SDG Launcher est déjà installé : il sera mis à jour."; }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var br = new LinearGradientBrush(ClientRectangle, Color.FromArgb(58, 14, 108), Color.FromArgb(16, 3, 30), 70f)) g.FillRectangle(br, ClientRectangle);
            using (var p = new Pen(Color.FromArgb(70, 255, 176, 32), 2)) g.DrawLine(p, 30, 130, 530, 130);
            if (logo != null) g.DrawImage(logo, 30, 26, 100, 100);
        }

        async Task DoInstall()
        {
            btn.Enabled = false; chkDesk.Enabled = false; bar.Visible = true;
            bool desk = chkDesk.Checked;
            try
            {
                await Task.Run(() => Program_Install(desk));
                status.Text = "SDG Launcher est installé ! Ouverture…";
                await Task.Delay(700);
                Process.Start(new ProcessStartInfo(Program.InstalledExe) { WorkingDirectory = Program.InstallDir, UseShellExecute = true });
                Close();
            }
            catch (Exception ex)
            {
                status.Text = "Erreur : " + ex.Message;
                btn.Enabled = true; chkDesk.Enabled = true;
            }
        }

        void Program_Install(bool desk)
        {
            Installer.Install(desk, (pct, txt) => BeginInvoke((Action)(() => { bar.Value = pct; status.Text = txt; })));
        }
    }
}

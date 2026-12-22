// ============================================================
//  SDG Launcher — fait par math_0235
//  Un seul .exe :
//   - lancé depuis Téléchargements → installe SDG Launcher
//     (dossier AppData, raccourcis bureau + menu Démarrer, désinstallation)
//   - lancé depuis le dossier d'installation → ouvre le launcher, qui
//     télécharge et met à jour SDG depuis GitHub.
// ============================================================
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SDGLauncher
{
    static class Program
    {
        public const string AppName = "SDG Launcher";
        public const string Version = "1.1.5";
        public static readonly string InstallDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SDG Launcher");
        public static readonly string InstalledExe = Path.Combine(InstallDir, "SDG Launcher.exe");
        public const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\SDGLauncher";

        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [STAThread]
        static void Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            // plus jamais de plantage silencieux : on affiche l'erreur et on l'écrit dans un fichier
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (s, e) => Crash(e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (s, e) => Crash(e.ExceptionObject as Exception);
            // les DLL WebView2 sont rangées dans le .exe : on les sort au besoin
            AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
            {
                string name = new AssemblyName(e.Name).Name + ".dll";
                string p = Path.Combine(InstallDir, name);
                if (File.Exists(p)) return Assembly.LoadFrom(p);
                byte[] b = Res.Bytes("lib/" + name);
                return b != null ? Assembly.Load(b) : null;
            };
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string me = Path.GetFullPath(Application.ExecutablePath);
            bool installed = string.Equals(me, Path.GetFullPath(InstalledExe), StringComparison.OrdinalIgnoreCase);

            if (args.Length > 0 && args[0] == "--desinstaller") { Installer.Uninstall(); return; }
            // mise à jour automatique lancée par l'ancien launcher : installation sans fenêtre
            if (!installed && args.Length > 0 && args[0] == "--maj")
            {
                try
                {
                    bool desk = File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "SDG Launcher.lnk"));
                    System.Threading.Thread.Sleep(1200);
                    Installer.Install(desk, (p, t) => { });
                    Process.Start(new ProcessStartInfo(InstalledExe) { WorkingDirectory = InstallDir, UseShellExecute = true });
                }
                catch (Exception ex) { MessageBox.Show("Mise à jour impossible : " + ex.Message, "SDG Launcher"); }
                return;
            }
            if (!installed) { Application.Run(new InstallForm()); return; }
            Start();
        }

        static void Crash(Exception ex)
        {
            string msg = ex == null ? "Erreur inconnue" : ex.ToString();
            try { Directory.CreateDirectory(InstallDir); File.AppendAllText(Path.Combine(InstallDir, "erreur.txt"), DateTime.Now + "\r\n" + msg + "\r\n\r\n"); } catch { }
            try { MessageBox.Show("SDG Launcher a rencontré une erreur :\r\n\r\n" + (ex == null ? "inconnue" : ex.Message) + "\r\n\r\nLe détail est dans : " + Path.Combine(InstallDir, "erreur.txt"), "SDG Launcher", MessageBoxButtons.OK, MessageBoxIcon.Error); } catch { }
        }

        // séparé pour que les types WebView2 ne soient chargés qu'après l'extraction des DLL
        static void Start()
        {
            Installer.EnsureLibs();
            Application.Run(new LauncherForm());
        }
    }

    static class Res
    {
        public static byte[] Bytes(string name)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (s == null) return null;
                var ms = new MemoryStream(); s.CopyTo(ms); return ms.ToArray();
            }
        }
        public static string[] Names() { return Assembly.GetExecutingAssembly().GetManifestResourceNames(); }
    }

    static class Installer
    {
        static readonly string[] Libs = { "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll" };

        public static void EnsureLibs()
        {
            Directory.CreateDirectory(Program.InstallDir);
            foreach (var l in Libs)
            {
                string p = Path.Combine(Program.InstallDir, l);
                byte[] b = Res.Bytes("lib/" + l);
                if (b == null) continue;
                if (!File.Exists(p) || new FileInfo(p).Length != b.Length) { try { File.WriteAllBytes(p, b); } catch { } }
            }
        }

        public static void Install(bool desktop, Action<int, string> progress)
        {
            progress(10, "Création du dossier…");
            Directory.CreateDirectory(Program.InstallDir);
            // fermer un launcher déjà ouvert
            foreach (var p in Process.GetProcessesByName("SDG Launcher"))
                if (p.Id != Process.GetCurrentProcess().Id) { try { p.Kill(); p.WaitForExit(3000); } catch { } }
            progress(30, "Copie de SDG Launcher…");
            File.Copy(Application.ExecutablePath, Program.InstalledExe, true);
            progress(55, "Installation des composants…");
            EnsureLibs();
            File.WriteAllBytes(Path.Combine(Program.InstallDir, "sdg.ico"), Res.Bytes("sdg.ico"));
            progress(70, "Création des raccourcis…");
            string startMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "SDG Launcher.lnk");
            Shortcut(startMenu);
            string desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "SDG Launcher.lnk");
            if (desktop) Shortcut(desk); else if (File.Exists(desk)) File.Delete(desk);
            progress(85, "Enregistrement dans Windows…");
            using (var k = Registry.CurrentUser.CreateSubKey(Program.UninstallKey))
            {
                k.SetValue("DisplayName", "SDG Launcher");
                k.SetValue("DisplayVersion", Program.Version);
                k.SetValue("Publisher", "math_0235");
                k.SetValue("DisplayIcon", Path.Combine(Program.InstallDir, "sdg.ico"));
                k.SetValue("InstallLocation", Program.InstallDir);
                k.SetValue("UninstallString", "\"" + Program.InstalledExe + "\" --desinstaller");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", 4000, RegistryValueKind.DWord);
            }
            progress(100, "Terminé !");
        }

        static void Shortcut(string path)
        {
            try
            {
                Type t = Type.GetTypeFromProgID("WScript.Shell");
                dynamic sh = Activator.CreateInstance(t);
                dynamic lnk = sh.CreateShortcut(path);
                lnk.TargetPath = Program.InstalledExe;
                lnk.WorkingDirectory = Program.InstallDir;
                lnk.IconLocation = Path.Combine(Program.InstallDir, "sdg.ico");
                lnk.Description = "SDG Launcher — fait par math_0235";
                lnk.Save();
            }
            catch { }
        }

        public static void Uninstall()
        {
            if (MessageBox.Show("Désinstaller SDG Launcher et le jeu SDG de ce PC ?\n\nTa progression sera aussi supprimée (pense à l'exporter avant : Paramètres > Jeu > Exporter).", "SDG Launcher", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            try { File.Delete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "SDG Launcher.lnk")); } catch { }
            try { File.Delete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "SDG Launcher.lnk")); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(Program.UninstallKey, false); } catch { }
            // suppression du dossier une fois le programme fermé
            var psi = new ProcessStartInfo("cmd.exe", "/c timeout /t 2 /nobreak >nul & rmdir /s /q \"" + Program.InstallDir + "\"")
            { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden };
            try { Process.Start(psi); } catch { }
            MessageBox.Show("SDG Launcher a été désinstallé.", "SDG Launcher", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
    }
}

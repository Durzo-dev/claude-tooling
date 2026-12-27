// Command line of regie.exe.
//   regie set <session id> <process id> <score>   asks for a score, starts the regulator if needed
//   regie forget <session id>                     lets the conversation go
//   regie status                                  prints status.json
//   regie home                                    prints the home folder (where status.json is)
//   regie run                                     the regulator itself (started by set)
//   regie guard <regulator process id>            the guard (started by the regulator)
// Every command takes --home <folder> (default: the data folder of the Regie folder, bin\..\..\data) and,
// for run and set, --linger <seconds> (how long the regulator waits with no conversation, 30).
using System;
using System.Collections.Generic;
using System.IO;
using System.Management;
using System.Reflection;
using System.Threading;

public static class Program
{
    public static int Main(string[] args)
    {
        List<string> rest = new List<string>();
        string home = Store.DefaultHome();
        int linger = 30;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--home" && i + 1 < args.Length) home = args[++i];
            else if (args[i] == "--linger" && i + 1 < args.Length) linger = int.Parse(args[++i]);
            else rest.Add(args[i]);
        }
        if (rest.Count == 0) return Usage();
        Store store = new Store(home);
        try
        {
            switch (rest[0])
            {
                case "set": return Set(store, rest, linger);
                case "forget": return Forget(store, rest);
                case "status": Console.WriteLine(Store.ReadWhileReplaced(store.StatusPath) ?? "{}"); return 0;
                case "home": Console.WriteLine(store.Home); return 0;
                case "run": return RunRegulator(store, linger);
                case "guard": Guard.Run(store, int.Parse(rest[1])); return 0;
                default: return Usage();
            }
        }
        catch (ArgumentException e)
        {
            Console.Error.WriteLine(e.Message);
            return 2;
        }
    }

    static int Usage()
    {
        Console.Error.WriteLine("usage: regie set <session id> <process id> <score 1-10> | forget <session id> | status | home | run [--linger s]  [--home folder]");
        return 2;
    }

    static int Set(Store store, List<string> args, int linger)
    {
        if (args.Count != 4) return Usage();
        int pid;
        if (!int.TryParse(args[2], out pid)) throw new ArgumentException("process id must be an integer, got '" + args[2] + "'");
        // Everything is checked before anything is written.
        int score = Policy.ParseScore(args[3]);
        long born = Native.CreationTime(pid);
        if (born == 0) throw new ArgumentException("no process " + pid);
        SessionFile f = new SessionFile(args[1], pid, score, born);
        Store.WriteAtomic(store.SessionPath(f.Id), f.ToJson());
        EnsureRegulator(store, linger);
        Console.WriteLine("ok");
        return 0;
    }

    static int Forget(Store store, List<string> args)
    {
        if (args.Count != 2) return Usage();
        if (!SessionFile.IsValidId(args[1])) throw new ArgumentException("invalid session id '" + args[1] + "'");
        File.Delete(store.SessionPath(args[1]));
        Console.WriteLine("ok");
        return 0;
    }

    static int RunRegulator(Store store, int linger)
    {
        bool mine;
        using (Mutex single = new Mutex(true, store.MutexName, out mine))
        {
            if (!mine) return 0;   // one is already running for this home
            try { new Regulator(store, TimeSpan.FromSeconds(linger)).Run(Assembly.GetExecutingAssembly().Location); }
            finally { single.ReleaseMutex(); }
        }
        return 0;
    }

    // Started through WMI, so that it is the child of no conversation and in
    // none of their jobs: a regulator inside a job would cap and pause itself.
    // Without a console: regie.exe is a console program, and a regulator started
    // with no startup settings got a console window of its own (a terminal tab
    // that stayed open as long as it ran). DETACHED_PROCESS gives it none, and
    // the hidden window is the fallback should a console be made anyway.
    const uint DetachedProcess = 0x00000008;
    const ushort SwHide = 0;

    static void EnsureRegulator(Store store, int linger)
    {
        Mutex existing;
        if (Mutex.TryOpenExisting(store.MutexName, out existing)) { existing.Dispose(); return; }
        string exe = Assembly.GetExecutingAssembly().Location;
        using (ManagementClass startupClass = new ManagementClass("Win32_ProcessStartup"))
        using (ManagementObject startup = startupClass.CreateInstance())
        using (ManagementClass processes = new ManagementClass("Win32_Process"))
        {
            startup["CreateFlags"] = DetachedProcess;
            startup["ShowWindow"] = SwHide;
            object[] input = { "\"" + exe + "\" run --home \"" + store.Home + "\" --linger " + linger, Path.GetDirectoryName(exe), startup, null };
            uint result = (uint)processes.InvokeMethod("Create", input);
            if (result != 0) throw new InvalidOperationException("regulator not started, WMI code " + result);
        }
    }
}




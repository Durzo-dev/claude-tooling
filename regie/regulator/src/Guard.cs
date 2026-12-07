// The guard: a second process that outlives a regulator stopped brutally
// and undoes what it left, so no process stays frozen, capped or lowered.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;

public static class Guard
{
    public static void Run(Store store, int regulatorPid)
    {
        Process regulator;
        try { regulator = Process.GetProcessById(regulatorPid); }
        catch (ArgumentException) { return; }
        // Holding each job's handle keeps the job, and its name, alive after the regulator.
        Dictionary<string, IntPtr> jobs = new Dictionary<string, IntPtr>();
        while (!regulator.WaitForExit(500))
        {
            foreach (SessionFile f in store.ReadSessions((id, why) => { }))
            {
                if (jobs.ContainsKey(f.Id)) continue;
                IntPtr job = Native.OpenJob(store.JobName(f.Id));
                if (job != IntPtr.Zero) jobs[f.Id] = job;
            }
        }
        int resumed = 0;
        // Processes frozen outside any job (children Electron refused to move).
        Dictionary<int, long> paused;
        try { paused = store.ReadPaused(); }
        catch (Exception e) { store.Log("guard: paused list unreadable: " + e.Message); paused = new Dictionary<int, long>(); }
        foreach (KeyValuePair<int, long> p in paused)
        {
            if (Native.CreationTime(p.Key) != p.Value) continue;   // gone, or its id reused
            Native.ResumePid(p.Key);
            resumed++;
        }
        foreach (KeyValuePair<string, IntPtr> j in jobs)
        {
            try
            {
                foreach (int pid in Native.JobProcessIds(j.Value))
                {
                    Native.ResumePid(pid);   // harmless on a process that runs
                    Native.SetProcessPriority(pid, Policy.PriorityNormal);
                    resumed++;
                }
                Native.SetHardCap(j.Value, 0);
                Native.SetJobPriority(j.Value, 0);
            }
            catch (Exception e) { store.Log("guard: job " + j.Key + ": " + e.Message); }
            Native.CloseHandle(j.Value);
        }
        store.Log("guard: regulator " + regulatorPid + " gone; " + jobs.Count + " jobs released, " + resumed + " processes resumed");
    }
}

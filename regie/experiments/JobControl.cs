// Thin wrapper over the Windows Job Object, GPU scheduling and suspend APIs,
// loaded by the experiment scripts through Add-Type.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class JobControl
{
    const uint JOB_OBJECT_ALL_ACCESS = 0x1F001F;
    const uint PROCESS_ALL_ACCESS = 0x1FFFFF;
    const int ClassBasicAccounting = 1;
    const int ClassBasicLimit = 2;
    const int ClassProcessIdList = 3;
    const int ClassCpuRateControl = 15;
    const uint LIMIT_PRIORITY_CLASS = 0x20;

    public const uint RATE_ENABLE = 0x1;
    public const uint RATE_WEIGHT_BASED = 0x2;
    public const uint RATE_HARD_CAP = 0x4;

    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimit
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct BasicAccounting
    {
        public long TotalUserTime;
        public long TotalKernelTime;
        public long ThisPeriodTotalUserTime;
        public long ThisPeriodTotalKernelTime;
        public uint TotalPageFaultCount;
        public uint TotalProcesses;
        public uint ActiveProcesses;
        public uint TotalTerminatedProcesses;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct CpuRate
    {
        public uint ControlFlags;
        public uint Value;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr OpenJobObject(uint access, bool inherit, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int cls, ref CpuRate info, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int cls, ref BasicLimit info, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool QueryInformationJobObject(IntPtr job, int cls, out BasicAccounting info, int size, IntPtr ret);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool QueryInformationJobObject(IntPtr job, int cls, IntPtr buffer, int size, IntPtr ret);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);
    [DllImport("gdi32.dll")]
    static extern int D3DKMTSetProcessSchedulingPriorityClass(IntPtr process, int priority);
    [DllImport("gdi32.dll")]
    static extern int D3DKMTGetProcessSchedulingPriorityClass(IntPtr process, out int priority);
    [DllImport("ntdll.dll")]
    static extern int NtSuspendProcess(IntPtr process);
    [DllImport("ntdll.dll")]
    static extern int NtResumeProcess(IntPtr process);

    static void Check(bool ok, string what)
    {
        if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error(), what);
    }

    static IntPtr Process(int pid)
    {
        IntPtr h = OpenProcess(PROCESS_ALL_ACCESS, false, pid);
        Check(h != IntPtr.Zero, "OpenProcess " + pid);
        return h;
    }

    public static IntPtr Create(string name)
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, name);
        Check(job != IntPtr.Zero, "CreateJobObject");
        return job;
    }

    public static IntPtr Open(string name)
    {
        IntPtr job = OpenJobObject(JOB_OBJECT_ALL_ACCESS, false, name);
        Check(job != IntPtr.Zero, "OpenJobObject " + name);
        return job;
    }

    public static void Assign(IntPtr job, int pid)
    {
        IntPtr h = Process(pid);
        try { Check(AssignProcessToJobObject(job, h), "AssignProcessToJobObject " + pid); }
        finally { CloseHandle(h); }
    }

    // percent: 1..100 of the whole machine; 0 lifts the cap.
    public static void SetHardCap(IntPtr job, int percent)
    {
        CpuRate info = new CpuRate();
        if (percent > 0)
        {
            info.ControlFlags = RATE_ENABLE | RATE_HARD_CAP;
            info.Value = (uint)(percent * 100);
        }
        Check(SetInformationJobObject(job, ClassCpuRateControl, ref info, Marshal.SizeOf(info)), "SetHardCap");
    }

    // weight: 1..9, share relative to sibling jobs.
    public static void SetWeight(IntPtr job, int weight)
    {
        CpuRate info = new CpuRate { ControlFlags = RATE_ENABLE | RATE_WEIGHT_BASED, Value = (uint)weight };
        Check(SetInformationJobObject(job, ClassCpuRateControl, ref info, Marshal.SizeOf(info)), "SetWeight");
    }

    // priorityClass: 0x40 idle, 0x4000 below normal, 0x20 normal; 0 lifts it.
    public static void SetPriorityClass(IntPtr job, uint priorityClass)
    {
        BasicLimit info = new BasicLimit();
        if (priorityClass != 0)
        {
            info.LimitFlags = LIMIT_PRIORITY_CLASS;
            info.PriorityClass = priorityClass;
        }
        Check(SetInformationJobObject(job, ClassBasicLimit, ref info, Marshal.SizeOf(info)), "SetPriorityClass");
    }

    // Total user + kernel CPU time of every process the job ever held, in 100 ns units.
    public static long CpuTime(IntPtr job)
    {
        BasicAccounting info;
        Check(QueryInformationJobObject(job, ClassBasicAccounting, out info, Marshal.SizeOf(typeof(BasicAccounting)), IntPtr.Zero), "QueryAccounting");
        return info.TotalUserTime + info.TotalKernelTime;
    }

    public static int ActiveProcesses(IntPtr job)
    {
        BasicAccounting info;
        Check(QueryInformationJobObject(job, ClassBasicAccounting, out info, Marshal.SizeOf(typeof(BasicAccounting)), IntPtr.Zero), "QueryAccounting");
        return (int)info.ActiveProcesses;
    }

    public static int[] ProcessIds(IntPtr job)
    {
        int size = 8 + 1024 * IntPtr.Size;
        IntPtr buffer = Marshal.AllocHGlobal(size);
        try
        {
            Check(QueryInformationJobObject(job, ClassProcessIdList, buffer, size, IntPtr.Zero), "QueryProcessIds");
            int count = Marshal.ReadInt32(buffer, 4);
            List<int> ids = new List<int>();
            for (int i = 0; i < count; i++) ids.Add((int)Marshal.ReadIntPtr(buffer, 8 + i * IntPtr.Size));
            return ids.ToArray();
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    // 0 idle, 1 below normal, 2 normal.
    public static int SetGpuPriority(int pid, int priority)
    {
        IntPtr h = Process(pid);
        try { return D3DKMTSetProcessSchedulingPriorityClass(h, priority); }
        finally { CloseHandle(h); }
    }

    public static int GetGpuPriority(int pid)
    {
        IntPtr h = Process(pid);
        try { int p; int status = D3DKMTGetProcessSchedulingPriorityClass(h, out p); return status == 0 ? p : -1 - status; }
        finally { CloseHandle(h); }
    }

    public static int Suspend(int pid) { IntPtr h = Process(pid); try { return NtSuspendProcess(h); } finally { CloseHandle(h); } }
    public static int Resume(int pid) { IntPtr h = Process(pid); try { return NtResumeProcess(h); } finally { CloseHandle(h); } }
}

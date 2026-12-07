// Every decision of the regulator, as pure functions: no Windows call here.
using System;
using System.Globalization;

public static class Policy
{
    public const int MinScore = 1;
    public const int MaxScore = 10;
    public const int DefaultScore = 5;

    // Share of the machine all working conversations get together.
    public const int MachineBudget = 80;

    // A conversation works while its processes use at least this share of the
    // machine, and rests once below it for IdleAfterSeconds.
    public const double ActiveCpuPercent = 1.0;
    public const double IdleAfterSeconds = 3.0;

    // A process loads the GPU while it would use at least this share of the
    // GPU's time if it ran freely, and stops once below it for IdleAfterSeconds.
    public const double GpuHeavyPercent = 10.0;

    // Cyclic pauses work on slices of this length. A GPU process keeps frames
    // queued that run on while it is frozen: paused half of 100 ms slices, a
    // 3D load alone lost only 18 % of its GPU time; of 500 ms slices, 43 %.
    public const int PauseSliceMs = 500;

    public const uint PriorityIdle = 0x40;
    public const uint PriorityBelowNormal = 0x4000;
    public const uint PriorityNormal = 0x20;

    public static bool IsValidScore(int score)
    {
        return score >= MinScore && score <= MaxScore;
    }

    // Reads a score typed or stored as text; refuses anything but an integer 1..10.
    public static int ParseScore(string text)
    {
        int score;
        if (text == null || !int.TryParse(text.Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out score) || !IsValidScore(score))
            throw new ArgumentException("score must be an integer from " + MinScore + " to " + MaxScore + ", got '" + text + "'");
        return score;
    }

    static void Require(int score)
    {
        if (!IsValidScore(score)) throw new ArgumentOutOfRangeException("score", score, "score must be 1 to 10");
    }

    // The CPU cap of a conversation alone, in percent of the machine; 0 means no cap.
    public static int OwnCap(int score)
    {
        Require(score);
        return score == MaxScore ? 0 : score * 10;
    }

    // Never above normal: above it, the person's own work would lag.
    public static uint PriorityClass(int score)
    {
        Require(score);
        if (score <= 3) return PriorityIdle;
        if (score <= 7) return PriorityBelowNormal;
        return PriorityNormal;
    }

    // CPU caps of all conversations, in percent of the machine (0: no cap).
    // Alone at work, a conversation gets its own cap. Several at work share
    // MachineBudget in proportion to their scores, never above their own cap.
    // A resting one keeps its own cap, ready for when it works again.
    public static int[] Allocate(int[] scores, bool[] active)
    {
        if (scores.Length != active.Length) throw new ArgumentException("one activity flag per score");
        int working = 0, sum = 0;
        for (int i = 0; i < scores.Length; i++)
        {
            Require(scores[i]);
            if (active[i]) { working++; sum += scores[i]; }
        }
        int[] caps = new int[scores.Length];
        for (int i = 0; i < scores.Length; i++)
        {
            int own = OwnCap(scores[i]);
            if (working < 2 || !active[i]) { caps[i] = own; continue; }
            // Rounded down: together the shares never pass the budget.
            int share = Math.Max(1, MachineBudget * scores[i] / sum);
            caps[i] = own == 0 ? share : Math.Min(own, share);
        }
        return caps;
    }

    // Share of each pause slice a GPU-heavy process runs, in percent; 100: never paused.
    public static int GpuRunShare(int score)
    {
        Require(score);
        return score >= 8 ? 100 : score * 10;
    }

    // GPU use measured while the process ran runShare percent of the time,
    // brought back to what it would use running freely.
    public static double FreeGpuPercent(double measuredPercent, int runShare)
    {
        if (runShare <= 0 || runShare > 100) throw new ArgumentOutOfRangeException("runShare");
        return measuredPercent * 100.0 / runShare;
    }

    // Shared by CPU activity and GPU load: on while above the threshold, and for
    // IdleAfterSeconds after it last was.
    public static bool StillOn(double secondsSinceLastAbove)
    {
        return secondsSinceLastAbove < IdleAfterSeconds;
    }
}

// Unit tests of the pure decisions; exit code 1 on the first failure count.
using System;
using System.Collections.Generic;

static class PolicyTests
{
    static int failures;
    static int checks;

    static void Equal<T>(T expected, T actual, string what)
    {
        checks++;
        if (!EqualityComparer<T>.Default.Equals(expected, actual))
        {
            failures++;
            Console.WriteLine("FAIL " + what + ": expected " + expected + ", got " + actual);
        }
    }

    static void Caps(int[] expected, int[] scores, bool[] active, string what)
    {
        Equal(string.Join(",", expected), string.Join(",", Policy.Allocate(scores, active)), what);
    }

    static void Throws(Action action, string what)
    {
        checks++;
        try { action(); failures++; Console.WriteLine("FAIL " + what + ": no exception"); }
        catch (ArgumentException) { }
    }

    static int Main()
    {
        // Own cap and priority, the scale of the README.
        Equal(10, Policy.OwnCap(1), "own cap at 1");
        Equal(50, Policy.OwnCap(5), "own cap at 5");
        Equal(90, Policy.OwnCap(9), "own cap at 9");
        Equal(0, Policy.OwnCap(10), "no cap at 10");
        Equal(Policy.PriorityIdle, Policy.PriorityClass(3), "idle up to 3");
        Equal(Policy.PriorityBelowNormal, Policy.PriorityClass(4), "below normal from 4");
        Equal(Policy.PriorityBelowNormal, Policy.PriorityClass(7), "below normal up to 7");
        Equal(Policy.PriorityNormal, Policy.PriorityClass(8), "normal from 8");
        Equal(Policy.PriorityNormal, Policy.PriorityClass(10), "never above normal");

        // Sharing between conversations.
        Caps(new[] { 50 }, new[] { 5 }, new[] { true }, "alone at 5");
        Caps(new[] { 0 }, new[] { 10 }, new[] { true }, "alone at 10: no cap");
        Caps(new[] { 64, 16 }, new[] { 8, 2 }, new[] { true, true }, "8 and 2 share 80 %");
        Caps(new[] { 40, 40 }, new[] { 10, 10 }, new[] { true, true }, "two at 10 share 80 %");
        Caps(new[] { 20, 20 }, new[] { 2, 2 }, new[] { true, true }, "a share never passes the own cap");
        Caps(new[] { 80, 20 }, new[] { 8, 2 }, new[] { true, false }, "a resting one gives its share back");
        Caps(new[] { 80, 20 }, new[] { 8, 2 }, new[] { false, false }, "all resting: own caps");
        Caps(new[] { 64, 16, 50 }, new[] { 8, 2, 5 }, new[] { true, true, false }, "a resting one takes no share from two at work");
        Caps(new[] { 26, 26, 26 }, new[] { 5, 5, 5 }, new[] { true, true, true }, "three at 5: rounded down, never above 80 %");
        Caps(new[] { 72, 8 }, new[] { 9, 1 }, new[] { true, true }, "9 and 1");
        Caps(new int[0], new int[0], new bool[0], "no conversation");

        // GPU pauses.
        Equal(50, Policy.GpuRunShare(5), "GPU runs half the time at 5");
        Equal(70, Policy.GpuRunShare(7), "GPU runs 70 % at 7");
        Equal(100, Policy.GpuRunShare(8), "no pause from 8");
        Equal(60.0, Policy.FreeGpuPercent(30, 50), "measured 30 % at half time is 60 % free");
        Equal(true, Policy.StillOn(2.9), "still on just under the delay");
        Equal(false, Policy.StillOn(3.0), "off at the delay");

        // Refusals before any write.
        Equal(7, Policy.ParseScore(" 7 "), "score read from text");
        Throws(() => Policy.ParseScore("0"), "score 0 refused");
        Throws(() => Policy.ParseScore("11"), "score 11 refused");
        Throws(() => Policy.ParseScore("5.5"), "decimal score refused");
        Throws(() => Policy.ParseScore("-3"), "negative score refused");
        Throws(() => Policy.ParseScore(""), "empty score refused");
        Throws(() => Policy.OwnCap(0), "own cap of 0 refused");
        Throws(() => Policy.Allocate(new[] { 11 }, new[] { true }), "allocation of 11 refused");
        Throws(() => new SessionFile("a/b", 12, 5, 1), "id with a slash refused");
        Throws(() => new SessionFile("ok", 0, 5, 1), "process id 0 refused");
        Throws(() => new SessionFile("ok", 12, 0, 1), "session with score 0 refused");
        Throws(() => new SessionFile("ok", 12, 5, 0), "session without a creation time refused");

        // Session files.
        SessionFile f = SessionFile.Parse("37ad254e-fccc", "{\"pid\":25132,\"score\":8,\"born\":134097421837123456}");
        Equal(25132, f.Pid, "pid read");
        Equal(8, f.Score, "score read");
        Equal(134097421837123456L, f.Born, "creation time read");
        Equal("{\"pid\":25132,\"score\":8,\"born\":134097421837123456}", f.ToJson(), "written as read");
        Throws(() => SessionFile.Parse("x", "{\"pid\":1,\"score\":12,\"born\":5}"), "stored score 12 refused");
        Throws(() => SessionFile.Parse("x", "{\"pid\":1,\"score\":5}"), "missing creation time refused");
        Throws(() => SessionFile.Parse("x", "{\"pid\":1,\"score\":\"5\",\"born\":5}"), "score as text refused");
        Throws(() => SessionFile.Parse("x", "{\"pid\":1}"), "missing score refused");
        Throws(() => SessionFile.Parse("x", "not json"), "broken file refused");

        Console.WriteLine(checks + " checks, " + failures + " failed");
        return failures == 0 ? 0 : 1;
    }
}


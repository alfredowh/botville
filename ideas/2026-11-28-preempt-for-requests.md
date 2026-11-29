# Preempt low-priority jobs for urgent requests

**Context.** v0.1 tasks are non-preemptive: a robot cleaning the toilet (2 min) finishes before it takes a drink request.

**Idea.** Let the allocator interrupt a running low-priority auto job when an urgent one (resident request) appears and no idle robot can serve it in time. The interrupted robot stows what it holds, or resumes later.

**Why it matters.** This is the real fleet-ops trade-off (responsiveness vs. throughput), and a good benchmark axis: requests served on time vs. jobs done.

**Sketch.** Score = utility gain − switching cost (travel + abandoned progress). Resume = keep `completed` steps on the task instance.

**Status.** planned for v0.2

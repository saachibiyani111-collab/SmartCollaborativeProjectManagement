package parity;

import exception.DependencyException;
import model.*;
import repository.*;
import service.*;

import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;

/**
 * Golden-file generator for the Java -> TypeScript parity tests.
 *
 * It drives the ORIGINAL, unmodified Java services (SmartTaskAllocator, WorkloadService,
 * RiskDetectionService, SkillGapService, TaskService, WhatIfSimulator, CollaborationService)
 * with many deterministic scenarios and writes every input and every output to one JSON file.
 * The TypeScript tests replay the same inputs and require identical outputs.
 *
 * The original sources are not edited. Private in-memory caches are cleared through reflection
 * so each scenario starts from a known state.
 *
 * Run (JDK needed only to REGENERATE the golden file; the web app itself never needs Java):
 *   see backend/tests/parity/README.md
 */
public class GoldenGenerator {

    // ---------------------------------------------------------------- tiny JSON writer
    static String q(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20 || c > 0x7e) sb.append(String.format("\\u%04x", (int) c));
                    else sb.append(c);
            }
        }
        return sb.append("\"").toString();
    }

    @SuppressWarnings("unchecked")
    static void write(Object o, StringBuilder sb) {
        if (o == null) sb.append("null");
        else if (o instanceof String) sb.append(q((String) o));
        else if (o instanceof Double) sb.append(Double.toString((Double) o));
        else if (o instanceof Number || o instanceof Boolean) sb.append(o.toString());
        else if (o instanceof Map) {
            sb.append("{");
            boolean first = true;
            for (Map.Entry<String, Object> e : ((Map<String, Object>) o).entrySet()) {
                if (!first) sb.append(",");
                first = false;
                sb.append(q(e.getKey())).append(":");
                write(e.getValue(), sb);
            }
            sb.append("}");
        } else if (o instanceof Collection) {
            sb.append("[");
            boolean first = true;
            for (Object x : (Collection<Object>) o) {
                if (!first) sb.append(",");
                first = false;
                write(x, sb);
            }
            sb.append("]");
        } else if (o instanceof double[]) {
            sb.append("[");
            double[] a = (double[]) o;
            for (int i = 0; i < a.length; i++) { if (i > 0) sb.append(","); sb.append(Double.toString(a[i])); }
            sb.append("]");
        } else sb.append(q(o.toString()));
    }

    static Map<String, Object> obj() { return new LinkedHashMap<>(); }
    static List<Object> arr() { return new ArrayList<>(); }

    // ---------------------------------------------------------------- reflection helpers
    static void clearField(Object target, String fieldName) throws Exception {
        Field f = target.getClass().getDeclaredField(fieldName);
        f.setAccessible(true);
        ((Map<?, ?>) f.get(target)).clear();
    }

    // ---------------------------------------------------------------- world (fresh repos + services)
    static class World {
        UserRepository userRepo = new UserRepository();
        ProjectRepository projectRepo = new ProjectRepository();
        TaskRepository taskRepo = new TaskRepository();
        TeamMemberRepository memberRepo = new TeamMemberRepository(userRepo);
        CollaborationRepository collabRepo = new CollaborationRepository();
        WorkloadService workloadService = new WorkloadService(taskRepo);
        RiskDetectionService riskService = new RiskDetectionService(taskRepo);
        SkillGapService skillGapService = new SkillGapService(projectRepo, taskRepo, userRepo);
        CollaborationService collabService = new CollaborationService(collabRepo, taskRepo);
        SmartTaskAllocator allocator = new SmartTaskAllocator(userRepo, taskRepo, workloadService, collabService);
        WhatIfSimulator simulator = new WhatIfSimulator(projectRepo, taskRepo, userRepo, workloadService, riskService, allocator);
        TaskService taskService = new TaskService(taskRepo, userRepo, memberRepo, workloadService);

        void wipe() throws Exception {
            clearField(userRepo, "userCache");
            clearField(userRepo, "usernameIndex");
            clearField(taskRepo, "taskCache");
            clearField(collabRepo, "collaborationCache");
        }
    }

    // ---------------------------------------------------------------- state dump (the TS test inputs)
    static Map<String, Object> dumpTask(Task t) {
        Map<String, Object> m = obj();
        m.put("id", t.getTaskId());
        m.put("projectId", t.getProjectId());
        m.put("title", t.getTitle());
        m.put("priority", t.getPriority().name());
        m.put("complexity", t.getComplexity());
        m.put("estimatedHours", t.getEstimatedHours());
        m.put("progress", t.getProgress());
        m.put("status", t.getStatus().name());
        m.put("deadline", t.getDeadline().toString());
        m.put("assignedUserId", t.getAssignedUserId());
        List<Object> skills = arr();
        for (Skill s : t.getRequiredSkills()) {
            Map<String, Object> sm = obj();
            sm.put("name", s.getName());
            sm.put("level", s.getLevel());
            skills.add(sm);
        }
        m.put("requiredSkills", skills);
        List<Object> prereqs = arr();
        for (int p : t.getPrerequisiteTaskIds()) prereqs.add(p); // HashSet iteration order used by Java
        m.put("prerequisiteIds", prereqs);
        return m;
    }

    static Map<String, Object> dumpMember(TeamMember tm) {
        Map<String, Object> m = obj();
        m.put("id", tm.getUserId());
        m.put("fullName", tm.getFullName());
        m.put("available", tm.isAvailable());
        List<Object> skills = arr();
        for (Skill s : tm.getSkills().values()) {
            Map<String, Object> sm = obj();
            sm.put("name", s.getName());
            sm.put("level", s.getLevel());
            sm.put("confidence", s.getConfidence());
            skills.add(sm);
        }
        m.put("skills", skills);
        return m;
    }

    static void dumpState(World w, int projectId, Map<String, Object> sc) {
        List<Object> members = arr();
        for (TeamMember tm : w.userRepo.findAllTeamMembers()) members.add(dumpMember(tm)); // Java candidate order
        sc.put("members", members);
        List<Object> tasks = arr();
        for (Task t : w.taskRepo.findAll()) tasks.add(dumpTask(t));
        sc.put("tasks", tasks);
        List<Object> collab = arr();
        for (CollaborationRecord r : w.collabRepo.findAll()) {
            Map<String, Object> cm = obj();
            cm.put("user1Id", r.getUser1Id());
            cm.put("user2Id", r.getUser2Id());
            cm.put("sharedTasksCount", r.getSharedTasksCount());
            cm.put("successfulHandoffs", r.getSuccessfulHandoffs());
            cm.put("delayedHandoffs", r.getDelayedHandoffs());
            collab.add(cm);
        }
        sc.put("collaboration", collab);
        Project p = w.projectRepo.findById(projectId).orElse(null);
        Map<String, Object> pm = obj();
        pm.put("id", p.getProjectId());
        pm.put("name", p.getName());
        pm.put("startDate", p.getStartDate().toString());
        pm.put("deadline", p.getDeadline().toString());
        pm.put("status", p.getStatus());
        sc.put("project", pm);
        Map<String, Object> wm = obj();
        wm.put("skill", w.allocator.getWeightSkill());
        wm.put("workload", w.allocator.getWeightWorkload());
        wm.put("availability", w.allocator.getWeightAvailability());
        wm.put("deadline", w.allocator.getWeightDeadline());
        sc.put("weights", wm);
    }

    // ---------------------------------------------------------------- expected outputs
    static Map<String, Object> dumpRecommendation(AllocationRecommendation rec) {
        Map<String, Object> m = obj();
        m.put("taskId", rec.getTask().getTaskId());
        m.put("recommendedMemberId", rec.getRecommendedMember() == null ? null : rec.getRecommendedMember().getUserId());
        m.put("overallScore", rec.getOverallScore());
        m.put("skillScore", rec.getSkillScore());
        m.put("workloadScore", rec.getWorkloadScore());
        m.put("availabilityScore", rec.getAvailabilityScore());
        m.put("deadlineScore", rec.getDeadlineScore());
        m.put("handoffBonus", rec.getHandoffBonus());
        m.put("detailedReason", rec.getDetailedReason());
        List<Object> cands = arr();
        for (AllocationRecommendation.CandidateScore cs : rec.getCandidateScores()) {
            Map<String, Object> c = obj();
            c.put("memberId", cs.getMember().getUserId());
            c.put("overallScore", cs.getOverallScore());
            c.put("skillMatch", cs.getSkillMatch());
            c.put("workloadScore", cs.getWorkloadScore());
            c.put("availabilityScore", cs.getAvailabilityScore());
            c.put("deadlineFit", cs.getDeadlineFit());
            c.put("handoffBonus", cs.getHandoffBonus());
            c.put("summaryReason", cs.getSummaryReason());
            cands.add(c);
        }
        m.put("candidates", cands);
        return m;
    }

    static Map<String, Object> dumpSimulation(WhatIfSimulator.SimulationResult r) {
        Map<String, Object> m = obj();
        m.put("scenarioDescription", r.getScenarioDescription());
        m.put("affectedTasks", new ArrayList<Object>(r.getAffectedTasks()));
        List<Object> wl = arr();
        for (Map.Entry<String, String> e : r.getWorkloadChanges().entrySet()) {
            List<Object> pair = arr();
            pair.add(e.getKey());
            pair.add(e.getValue());
            wl.add(pair);
        }
        m.put("workloadChanges", wl);
        m.put("newRisks", new ArrayList<Object>(r.getNewRisks()));
        m.put("dependencyImpacts", new ArrayList<Object>(r.getDependencyImpacts()));
        List<Object> recs = arr();
        for (AllocationRecommendation rec : r.getSuggestedReallocations()) recs.add(dumpRecommendation(rec));
        m.put("suggestedReallocations", recs);
        m.put("simulatedProjectDeadline", r.getSimulatedProject().getDeadline().toString());
        Map<String, Object> deadlines = obj();
        for (Task t : r.getSimulatedProject().getTasks()) deadlines.put(String.valueOf(t.getTaskId()), t.getDeadline().toString());
        m.put("simulatedTaskDeadlines", deadlines);
        Map<String, Object> avail = obj();
        for (TeamMember tm : r.getSimulatedMembers().values()) avail.put(String.valueOf(tm.getUserId()), tm.isAvailable());
        m.put("simulatedAvailability", avail);
        return m;
    }

    static Map<String, Object> computeExpected(World w, int projectId, Random rnd, boolean withMutations) throws Exception {
        Map<String, Object> ex = obj();
        LocalDate today = LocalDate.now();

        // 1. Effective workload
        List<Object> workload = arr();
        for (TeamMember tm : w.userRepo.findAllTeamMembers()) {
            Map<String, Object> m = obj();
            double score = w.workloadService.calculateEffectiveWorkload(tm);
            m.put("memberId", tm.getUserId());
            m.put("score", score);
            m.put("classification", WorkloadClassification.fromScore(score).name());
            m.put("label", WorkloadClassification.fromScore(score).getLabel());
            m.put("explanation", w.workloadService.getWorkloadExplanation(tm));
            m.put("activeCount", w.taskRepo.findByAssignee(tm.getUserId()).stream().filter(t -> !t.isCompleted()).count());
            m.put("availabilityScore", w.allocator.calculateAvailabilityScore(tm));
            m.put("workloadSuitability", w.allocator.calculateWorkloadSuitability(tm));
            workload.add(m);
        }
        ex.put("workload", workload);

        // 2. Deadline risk (project order = sorted by risk score desc)
        List<Object> risk = arr();
        for (RiskDetectionService.TaskRiskAssessment a : w.riskService.assessProjectTasks(projectId)) {
            Map<String, Object> m = obj();
            m.put("taskId", a.getTask().getTaskId());
            m.put("level", a.getRiskLevel().name());
            m.put("score", a.getRiskScore());
            m.put("explanation", a.getExplanation());
            risk.add(m);
        }
        ex.put("risk", risk);

        // 3. Skill gap
        SkillGapService.SkillGapReport gap = w.skillGapService.analyzeSkillGaps(projectId);
        Map<String, Object> gm = obj();
        gm.put("skillNames", Arrays.asList((Object[]) gap.getSkillNames()));
        gm.put("memberNames", Arrays.asList((Object[]) gap.getMemberNames()));
        List<Object> rows = arr();
        for (double[] row : gap.getSkillMatrix()) rows.add(row);
        gm.put("matrix", rows);
        gm.put("missingSkills", new ArrayList<Object>(gap.getMissingSkills()));
        gm.put("underCapacitySkills", new ArrayList<Object>(gap.getUnderCapacitySkills()));
        gm.put("requiredSkillCounts", new LinkedHashMap<String, Object>(gap.getRequiredSkillCounts()));
        gm.put("availableSkillProficientCounts", new LinkedHashMap<String, Object>(gap.getAvailableSkillProficientCounts()));
        gm.put("hasGaps", gap.hasGaps());
        ex.put("skillGap", gm);

        // 4. Smart allocation for every task of the project (completed ones included on purpose)
        List<Object> alloc = arr();
        List<Task> projectTasks = w.taskRepo.findByProject(projectId);
        for (Task t : projectTasks) alloc.add(dumpRecommendation(w.allocator.evaluateAllocation(t)));
        ex.put("allocation", alloc);

        // 4b. Raw component scores for every (member, task) pair
        List<Object> components = arr();
        for (Task t : projectTasks) {
            for (TeamMember tm : w.userRepo.findAllTeamMembers()) {
                Map<String, Object> m = obj();
                m.put("taskId", t.getTaskId());
                m.put("memberId", tm.getUserId());
                m.put("skill", w.allocator.calculateSkillCompatibility(tm, t));
                m.put("deadline", w.allocator.calculateDeadlineSuitability(tm, t));
                m.put("handoff", w.collabService.calculateHandoffBonus(tm.getUserId(), t));
                components.add(m);
            }
        }
        ex.put("components", components);

        // 5. Predictive reallocation text
        List<Object> realloc = arr();
        int count = 0;
        for (Task t : projectTasks) {
            if (t.isCompleted()) continue;
            if (count++ >= 2) break;
            AllocationRecommendation rec = w.allocator.recommendReallocation(t, "Assignee overload");
            Map<String, Object> m = obj();
            m.put("taskId", t.getTaskId());
            m.put("trigger", "Assignee overload");
            m.put("detailedReason", rec.getDetailedReason());
            realloc.add(m);
        }
        ex.put("reallocation", realloc);

        // 7 + 8. Mutating sequences (replayed in the same order by the TypeScript tests)
        if (withMutations && !projectTasks.isEmpty()) {
            List<Integer> ids = new ArrayList<>();
            for (Task t : projectTasks) ids.add(t.getTaskId());

            List<Object> deps = arr();
            for (int i = 0; i < 8; i++) {
                int a = ids.get(rnd.nextInt(ids.size()));
                int b = (i == 0) ? a : ids.get(rnd.nextInt(ids.size()));
                Map<String, Object> m = obj();
                m.put("taskId", a);
                m.put("dependsOnTaskId", b);
                try {
                    w.taskService.addDependency(a, b);
                    m.put("ok", true);
                    m.put("message", null);
                } catch (DependencyException e) {
                    m.put("ok", false);
                    m.put("message", e.getMessage());
                }
                deps.add(m);
            }
            ex.put("dependencyAttempts", deps);

            List<Object> prog = arr();
            TaskStatus[] statuses = TaskStatus.values();
            for (int i = 0; i < 8; i++) {
                int id = ids.get(rnd.nextInt(ids.size()));
                int progress = (rnd.nextInt(4) == 0) ? 100 : rnd.nextInt(101);
                TaskStatus status = statuses[rnd.nextInt(statuses.length)];
                Map<String, Object> m = obj();
                m.put("taskId", id);
                m.put("progress", progress);
                m.put("status", status.name());
                try {
                    w.taskService.updateProgress(id, progress, status);
                    m.put("ok", true);
                    m.put("message", null);
                } catch (DependencyException e) {
                    m.put("ok", false);
                    m.put("message", e.getMessage());
                }
                Task after = w.taskRepo.findById(id).get();
                m.put("resultProgress", after.getProgress());
                m.put("resultStatus", after.getStatus().name());
                m.put("resultCompleted", after.isCompleted());
                List<Object> conf = arr();
                if (after.getAssignedUserId() != null) {
                    User u = w.userRepo.findById(after.getAssignedUserId()).orElse(null);
                    if (u instanceof TeamMember) {
                        for (Skill rs : after.getRequiredSkills()) {
                            Skill ms = ((TeamMember) u).getSkill(rs.getName());
                            if (ms != null) {
                                Map<String, Object> c = obj();
                                c.put("skill", rs.getName());
                                c.put("confidence", ms.getConfidence());
                                conf.add(c);
                            }
                        }
                    }
                }
                m.put("assigneeConfidence", conf);
                prog.add(m);
            }
            ex.put("progressAttempts", prog);
        }
        return ex;
    }


    /**
     * What-if simulations. They run on their own freshly built world because the original
     * Task.clone() (shallow super.clone() followed by clear()) empties the required skills and
     * prerequisites of the LIVE tasks as soon as a simulation clones them (see MIGRATION_MAP.md, D11).
     */
    static Map<String, Object> computeWhatIf(World w, int projectId, Random rnd) throws Exception {
        LocalDate today = LocalDate.now();
        List<Task> projectTasks = w.taskRepo.findByProject(projectId);
            Map<String, Object> wi = obj();
            List<Object> mu = arr();
            for (TeamMember tm : w.userRepo.findAllTeamMembers()) {
                Map<String, Object> m = obj();
                m.put("userId", tm.getUserId());
                m.put("result", dumpSimulation(w.simulator.simulateMemberUnavailable(projectId, tm.getUserId())));
                mu.add(m);
            }
            Map<String, Object> ghost = obj();
            ghost.put("userId", 9999);
            ghost.put("result", dumpSimulation(w.simulator.simulateMemberUnavailable(projectId, 9999)));
            mu.add(ghost);
            wi.put("memberUnavailable", mu);

            List<Object> td = arr();
            for (int i = 0; i < 3 && !projectTasks.isEmpty(); i++) {
                Task t = projectTasks.get(rnd.nextInt(projectTasks.size()));
                int days = 1 + rnd.nextInt(12);
                Map<String, Object> m = obj();
                m.put("taskId", t.getTaskId());
                m.put("delayDays", days);
                m.put("result", dumpSimulation(w.simulator.simulateTaskDelay(projectId, t.getTaskId(), days)));
                td.add(m);
            }
            Map<String, Object> ghostTask = obj();
            ghostTask.put("taskId", 9999);
            ghostTask.put("delayDays", 4);
            ghostTask.put("result", dumpSimulation(w.simulator.simulateTaskDelay(projectId, 9999, 4)));
            td.add(ghostTask);
            wi.put("taskDelay", td);

            List<Object> nt = arr();
            for (TaskPriority p : new TaskPriority[] { TaskPriority.HIGH, TaskPriority.values()[rnd.nextInt(3)] }) {
                Task newTask = new Task(99, projectId, "Emergency Security Audit", "Simulated injected deliverable", p, 4, 30, today.plusDays(10));
                Map<String, Object> m = obj();
                m.put("task", dumpTask(newTask));
                m.put("result", dumpSimulation(w.simulator.simulateNewTask(projectId, newTask)));
                nt.add(m);
            }
            wi.put("newTask", nt);

            List<Object> dm = arr();
            for (int days : new int[] { 3, 7, 15, 30 }) {
                Map<String, Object> m = obj();
                m.put("daysEarlier", days);
                m.put("result", dumpSimulation(w.simulator.simulateProjectDeadlineMoved(projectId, days)));
                dm.add(m);
            }
            wi.put("deadlineMoved", dm);
            return wi;
    }

    // ---------------------------------------------------------------- scenario builders
    static final String[] SKILLS = { "Java", "MySQL", "UI/UX", "Python", "ML", "Cloud", "Testing", "Documentation", "React", "DevOps" };
    static final String[] NAMES = { "Asha Rao", "Bilal Khan", "Chitra Iyer", "Dev Mehta", "Esha Nair", "Farhan Ali", "Gauri Joshi", "Harsh Vora" };

    static Map<String, Object> seedScenario() throws Exception {
        World w = new World();
        w.allocator.updateWeights(0.40, 0.25, 0.20, 0.15);
        Map<String, Object> sc = obj();
        sc.put("name", "legacy-seed-data");
        sc.put("today", LocalDate.now().toString());
        sc.put("projectId", 1);
        dumpState(w, 1, sc);
        // What-if is skipped for the seeded project: its Project model carries 4 stale placeholder
        // tasks that shadow the real tasks #1-#4 inside the simulation clone (see MIGRATION_MAP.md).
        sc.put("expected", computeExpected(w, 1, new Random(1), true));
        return sc;
    }

    static World buildRandomWorld(int index, long seed) throws Exception {
        Random rnd = new Random(seed);
        LocalDate today = LocalDate.now();
        World w = new World();
        w.wipe();

        if (index % 4 == 3) {
            int a = 10 + rnd.nextInt(50);
            int b = 5 + rnd.nextInt(Math.max(1, 80 - a - 10));
            int c = 5 + rnd.nextInt(Math.max(1, 95 - a - b - 5));
            int d = 100 - a - b - c;
            w.allocator.updateWeights(a / 100.0, b / 100.0, c / 100.0, d / 100.0);
        } else {
            w.allocator.updateWeights(0.40, 0.25, 0.20, 0.15);
        }

        int nMembers = 3 + rnd.nextInt(6);
        for (int i = 1; i <= nMembers; i++) {
            TeamMember tm = new TeamMember(i, "user" + i, "pw" + i, NAMES[i - 1], "user" + i + "@campus.edu", rnd.nextInt(8) != 0);
            int nSkills = 1 + rnd.nextInt(4);
            List<String> pool = new ArrayList<>(Arrays.asList(SKILLS));
            Collections.shuffle(pool, rnd);
            for (int k = 0; k < nSkills; k++) {
                int level = 1 + rnd.nextInt(5);
                double confidence = Math.min(5.0, Math.round((1.0 + level * 0.7 + rnd.nextDouble() * 0.6) * 100.0) / 100.0);
                tm.addSkill(new Skill(k + 1, pool.get(k), level, "General", confidence));
            }
            w.userRepo.save(tm);
        }

        int projectId = 50;
        Project p = new Project(projectId, "Parity Project " + index, "Generated for parity testing",
                today.minusDays(10), today.plusDays(12 + rnd.nextInt(25)), "IN_PROGRESS", 100, "Parity Manager");
        w.projectRepo.save(p);

        int nTasks = 5 + rnd.nextInt(8);
        TaskPriority[] prios = TaskPriority.values();
        for (int id = 1; id <= nTasks; id++) {
            TaskPriority prio = prios[rnd.nextInt(3)];
            int complexity = 1 + rnd.nextInt(5);
            int hours = 4 + rnd.nextInt(57);
            int roll = rnd.nextInt(10);
            TaskStatus status;
            int progress;
            if (roll < 3) { status = TaskStatus.NOT_STARTED; progress = 0; }
            else if (roll < 7) { status = TaskStatus.IN_PROGRESS; progress = 5 + rnd.nextInt(91); }
            else if (roll < 9) { status = TaskStatus.COMPLETED; progress = 100; }
            else { status = TaskStatus.BLOCKED; progress = rnd.nextInt(51); }
            if (rnd.nextInt(25) == 0) { status = TaskStatus.IN_PROGRESS; progress = 100; } // completed by progress only
            LocalDate deadline = today.plusDays(rnd.nextInt(31) - 5);
            Integer assignee = (rnd.nextInt(10) < 7) ? Integer.valueOf(1 + rnd.nextInt(nMembers)) : null;
            String assigneeName = assignee == null ? "Unassigned" : NAMES[assignee - 1];
            Task t = new Task(id, projectId, "Task " + id + " of scenario " + index, "generated", prio, complexity, hours,
                    progress, status, deadline, assignee, assigneeName);
            if (rnd.nextInt(5) != 0) {
                int nReq = 1 + rnd.nextInt(3);
                List<String> pool = new ArrayList<>(Arrays.asList(SKILLS));
                Collections.shuffle(pool, rnd);
                for (int k = 0; k < nReq; k++) {
                    String name = pool.get(k);
                    if (index % 5 == 4 && rnd.nextInt(3) == 0) name = name.toLowerCase(); // case-insensitive member lookup
                    t.addRequiredSkill(new Skill(0, name, 1 + rnd.nextInt(5)));
                }
            }
            if (id > 1 && rnd.nextInt(10) < 6) {
                int nPre = 1 + rnd.nextInt(Math.min(2, id - 1));
                for (int k = 0; k < nPre; k++) t.addPrerequisite(1 + rnd.nextInt(id - 1));
            }
            w.taskRepo.save(t);
        }

        int nPairs = rnd.nextInt(nMembers + 1);
        int recId = 1;
        for (int k = 0; k < nPairs; k++) {
            int u1 = 1 + rnd.nextInt(nMembers);
            int u2 = 1 + rnd.nextInt(nMembers);
            if (u1 == u2) continue;
            int successful = rnd.nextInt(6);
            int delayed = rnd.nextInt(4);
            if (rnd.nextInt(6) == 0) { successful = 0; delayed = 0; } // neutral 0.85 baseline branch
            w.collabRepo.save(new CollaborationRecord(recId++, u1, u2, successful + delayed, successful, delayed, today.minusDays(rnd.nextInt(60))));
        }

        return w;
    }

    static Map<String, Object> randomScenario(int index, long seed, boolean whatIfOnly) throws Exception {
        int projectId = 50;
        World w = buildRandomWorld(index, seed);
        Map<String, Object> sc = obj();
        sc.put("name", "random-" + index + "-seed-" + seed);
        sc.put("today", LocalDate.now().toString());
        sc.put("projectId", projectId);
        dumpState(w, projectId, sc);
        Map<String, Object> expected = whatIfOnly ? obj() : computeExpected(w, projectId, new Random(seed + 1), true);
        // identical, freshly built world for the simulations
        World w2 = buildRandomWorld(index, seed);
        expected.put("whatIf", computeWhatIf(w2, projectId, new Random(seed + 2)));
        sc.put("expected", expected);
        return sc;
    }

    static List<Object> formatCases() {
        List<Object> cases = arr();
        double[] fixed = { 0.0, 0.5, 1.5, 2.5, 0.05, 0.15, 0.25, 0.35, 0.45, 1.005, 2.675, 99.95, 99.995, 100.0, 63.08, 36.92,
                0.4 * 100, 0.15 * 100, 0.25 * 100, 0.2 * 100, 54.475, 8.125, 8.375, 12.5, 12.25, 12.35, 49.5, 50.5, 69.47999999999999,
                3.3333333333333335, 6.666666666666667, 4.25, 4.35, 0.85 * 5.0, 79.95, 0.049999999999999996, 94.5, 88.0, 1e-7, 123456.789 };
        Random rnd = new Random(20261120L);
        List<Double> values = new ArrayList<>();
        for (double v : fixed) values.add(v);
        for (int i = 0; i < 300; i++) values.add(rnd.nextDouble() * 100.0);
        for (int i = 0; i < 150; i++) values.add(Math.round(rnd.nextDouble() * 100000.0) / 1000.0);
        for (int i = 0; i < 150; i++) values.add(rnd.nextInt(1000) / 10.0 + 0.05);
        for (int i = 0; i < 100; i++) values.add(rnd.nextInt(100) + 0.5);
        for (double v : values) {
            Map<String, Object> m = obj();
            m.put("value", v);
            m.put("f0", String.format("%.0f", v));
            m.put("f1", String.format("%.1f", v));
            m.put("f2", String.format("%.2f", v));
            cases.add(m);
        }
        return cases;
    }

    public static void main(String[] args) throws Exception {
        String outPath = args.length > 0 ? args[0] : "legacy-golden.json";
        int randomCount = args.length > 1 ? Integer.parseInt(args[1]) : 24;
        boolean whatIfOnly = args.length > 2 && "whatif-only".equals(args[2]);

        Map<String, Object> root = obj();
        root.put("generator", whatIfOnly
                ? "parity.GoldenGenerator (original WhatIfSimulator; Task.clone() replaced by the deep copy from its own catch block)"
                : "parity.GoldenGenerator (original Java services, unmodified)");
        root.put("javaVersion", System.getProperty("java.version"));
        root.put("generatedOn", LocalDate.now().toString());
        List<Object> scenarios = arr();
        if (!whatIfOnly) {
            root.put("formatCases", formatCases());
            scenarios.add(seedScenario());
        }
        for (int i = 0; i < randomCount; i++) scenarios.add(randomScenario(i, 1000L + i * 7919L, whatIfOnly));
        root.put("scenarios", scenarios);

        StringBuilder sb = new StringBuilder();
        write(root, sb);
        try (Writer wtr = new OutputStreamWriter(new FileOutputStream(outPath), StandardCharsets.UTF_8)) {
            wtr.write(sb.toString());
        }
        System.out.println("Golden file written: " + outPath + " (" + scenarios.size() + " scenarios, " + sb.length() + " chars)");
    }
}

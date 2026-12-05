package com.statesync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.statesync.sync.Conflict;
import com.statesync.sync.ConflictRepository;
import com.statesync.sync.FieldState;
import com.statesync.sync.FieldStateRepository;
import com.statesync.workspace.Membership;
import com.statesync.workspace.MembershipRepository;
import com.statesync.workspace.Role;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class SyncIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private MembershipRepository membershipRepository;

    @Autowired
    private ConflictRepository conflictRepository;

    @Autowired
    private FieldStateRepository fieldStateRepository;

    private record Actor(String token, UUID userId, UUID deviceId) {}

    private Actor registerActor(String prefix, String deviceName) throws Exception {
        String body = """
                {"email":"%s-%s@example.com","password":"secret123","deviceName":"%s"}
                """.formatted(prefix, UUID.randomUUID(), deviceName);
        String res = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode json = objectMapper.readTree(res);
        return new Actor(
                json.get("accessToken").asString(),
                UUID.fromString(json.get("user").get("id").asString()),
                UUID.fromString(json.get("device").get("id").asString()));
    }

    private UUID createSecondDevice(Actor actor, String name) throws Exception {
        String res = mockMvc.perform(post("/api/devices")
                        .header("Authorization", "Bearer " + actor.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"%s"}
                                """.formatted(name)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return UUID.fromString(objectMapper.readTree(res).get("id").asString());
    }

    private UUID createWorkspace(Actor owner, String name) throws Exception {
        String res = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"%s"}
                                """.formatted(name)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return UUID.fromString(objectMapper.readTree(res).get("id").asString());
    }

    private JsonNode postSync(String token, UUID workspaceId, String body) throws Exception {
        String res = mockMvc.perform(post("/api/workspaces/{id}/sync", workspaceId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(res);
    }

    @Test
    void sameOpIdTwiceAppliesOnce() throws Exception {
        Actor owner = registerActor("idemp", "Laptop");
        UUID wsId = createWorkspace(owner, "Initial Title");
        UUID opId = UUID.randomUUID();

        String req = """
                {
                  "deviceId": "%s",
                  "sinceSeq": 1,
                  "ops": [
                    {"opId":"%s","type":"SET","path":"dashboard/title","value":"Updated Once","baseVersion":1,"baseSeq":1}
                  ]
                }
                """.formatted(owner.deviceId(), opId);

        JsonNode first = postSync(owner.token(), wsId, req);
        assertThat(first.get("results").get(0).get("status").asString()).isEqualTo("APPLIED");
        assertThat(first.get("results").get(0).get("newVersion").asInt()).isEqualTo(2);
        long seqAfterFirst = first.get("latestSeq").asLong();

        JsonNode second = postSync(owner.token(), wsId, req);
        assertThat(second.get("results").get(0).get("status").asString()).isEqualTo("APPLIED");
        assertThat(second.get("results").get(0).get("newVersion").asInt()).isEqualTo(2);
        assertThat(second.get("latestSeq").asLong()).isEqualTo(seqAfterFirst);
    }

    @Test
    void differentFieldsBothSurviveAndSameTitleGivesOneConflict() throws Exception {
        Actor owner = registerActor("multi", "Laptop A");
        UUID tabletId = createSecondDevice(owner, "Tablet B");
        UUID wsId = createWorkspace(owner, "Sales Deck");

        // Laptop A sets dataSource = sales, title = Laptop Title
        JsonNode r1 = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": 1,
                  "ops": [
                    {"opId":"%s","type":"SET","path":"dashboard/dataSource","value":"sales","baseVersion":0,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"dashboard/title","value":"Laptop Title","baseVersion":1,"baseSeq":1}
                  ]
                }
                """.formatted(owner.deviceId(), UUID.randomUUID(), UUID.randomUUID()));
        assertThat(r1.get("results").get(0).get("status").asString()).isEqualTo("APPLIED");
        assertThat(r1.get("results").get(1).get("status").asString()).isEqualTo("APPLIED");

        // Tablet B concurrently tries to set title with stale baseVersion=1, plus sets a widget (different field)
        UUID wId = UUID.randomUUID();
        JsonNode r2 = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": 1,
                  "ops": [
                    {"opId":"%s","type":"SET","path":"dashboard/title","value":"Tablet Title","baseVersion":1,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/_exists","value":true,"baseVersion":0,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/type","value":"kpi","baseVersion":0,"baseSeq":1}
                  ]
                }
                """.formatted(tabletId, UUID.randomUUID(), UUID.randomUUID(), wId, UUID.randomUUID(), wId));

        assertThat(r2.get("results").get(0).get("status").asString()).isEqualTo("CONFLICT");
        assertThat(r2.get("results").get(1).get("status").asString()).isEqualTo("APPLIED");
        assertThat(r2.get("results").get(2).get("status").asString()).isEqualTo("APPLIED");

        List<Conflict> open = conflictRepository.findByWorkspaceIdAndResolvedAtIsNullOrderByCreatedAtAsc(wsId);
        assertThat(open).hasSize(1);
        assertThat(open.get(0).getPath()).isEqualTo("dashboard/title");
        assertThat(open.get(0).getMine().asString()).isEqualTo("Tablet Title");
        assertThat(open.get(0).getTheirs().asString()).isEqualTo("Laptop Title");
        assertThat(open.get(0).getTheirsVersion()).isEqualTo(2);

        // Both dataSource (from Laptop) and widget (from Tablet) survived
        List<FieldState> all = fieldStateRepository.findByIdWorkspaceId(wsId);
        assertThat(all).anyMatch(f -> f.getPath().equals("dashboard/dataSource") && "sales".equals(f.getValue().asString()));
        assertThat(all).anyMatch(f -> f.getPath().equals("widgets/" + wId + "/type") && "kpi".equals(f.getValue().asString()));
    }

    @Test
    void deleteVersusEditInBothOrdersConflicts() throws Exception {
        Actor owner = registerActor("del", "Laptop A");
        UUID tabletId = createSecondDevice(owner, "Tablet B");
        UUID wsId = createWorkspace(owner, "Widget Conflict Test");

        UUID w1 = UUID.randomUUID();
        UUID w2 = UUID.randomUUID();
        JsonNode setup = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": 1,
                  "ops": [
                    {"opId":"%s","type":"SET","path":"widgets/%s/_exists","value":true,"baseVersion":0,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/title","value":"W1","baseVersion":0,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/_exists","value":true,"baseVersion":0,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/title","value":"W2","baseVersion":0,"baseSeq":1}
                  ]
                }
                """.formatted(
                owner.deviceId(),
                UUID.randomUUID(), w1,
                UUID.randomUUID(), w1,
                UUID.randomUUID(), w2,
                UUID.randomUUID(), w2));
        long seqAfterCreate = setup.get("latestSeq").asLong();

        // Order 1: Laptop deletes w1, then Tablet edits w1/title
        JsonNode delW1 = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": %d,
                  "ops": [{"opId":"%s","type":"DELETE","path":"widgets/%s","value":null,"baseVersion":1,"baseSeq":%d}]
                }
                """.formatted(owner.deviceId(), seqAfterCreate, UUID.randomUUID(), w1, seqAfterCreate));
        assertThat(delW1.get("results").get(0).get("status").asString()).isEqualTo("APPLIED");

        JsonNode editW1AfterDel = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": %d,
                  "ops": [{"opId":"%s","type":"SET","path":"widgets/%s/title","value":"W1 Edited","baseVersion":1,"baseSeq":%d}]
                }
                """.formatted(tabletId, seqAfterCreate, UUID.randomUUID(), w1, seqAfterCreate));
        assertThat(editW1AfterDel.get("results").get(0).get("status").asString()).isEqualTo("CONFLICT");

        // Delete of already deleted widget -> APPLIED, no change
        long seqNow = editW1AfterDel.get("latestSeq").asLong();
        JsonNode delAgain = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": %d,
                  "ops": [{"opId":"%s","type":"DELETE","path":"widgets/%s","value":null,"baseVersion":2,"baseSeq":%d}]
                }
                """.formatted(tabletId, seqNow, UUID.randomUUID(), w1, seqNow));
        assertThat(delAgain.get("results").get(0).get("status").asString()).isEqualTo("APPLIED");
        assertThat(delAgain.get("latestSeq").asLong()).isEqualTo(seqNow);

        // Order 2: Laptop edits w2/title, then Tablet deletes w2 with older baseSeq
        JsonNode editW2 = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": %d,
                  "ops": [{"opId":"%s","type":"SET","path":"widgets/%s/title","value":"W2 Updated","baseVersion":1,"baseSeq":%d}]
                }
                """.formatted(owner.deviceId(), seqAfterCreate, UUID.randomUUID(), w2, seqAfterCreate));
        assertThat(editW2.get("results").get(0).get("status").asString()).isEqualTo("APPLIED");

        JsonNode delW2Stale = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": %d,
                  "ops": [{"opId":"%s","type":"DELETE","path":"widgets/%s","value":null,"baseVersion":1,"baseSeq":%d}]
                }
                """.formatted(tabletId, seqAfterCreate, UUID.randomUUID(), w2, seqAfterCreate));
        assertThat(delW2Stale.get("results").get(0).get("status").asString()).isEqualTo("CONFLICT");
    }

    @Test
    void viewerOpRejectedNonMemberForbiddenAndOrderLww() throws Exception {
        Actor owner = registerActor("own", "Laptop");
        Actor viewer = registerActor("view", "Viewer Tablet");
        Actor outsider = registerActor("out", "Outsider");
        UUID wsId = createWorkspace(owner, "Auth Sync Check");
        membershipRepository.save(new Membership(wsId, viewer.userId(), Role.VIEWER));

        // Non-member gets 403
        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + outsider.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"deviceId":"%s","sinceSeq":0,"ops":[]}
                                """.formatted(outsider.deviceId())))
                .andExpect(status().isForbidden());

        // Viewer ops are REJECTED, and invalid client SET dashboard/status from owner is REJECTED
        JsonNode viewerRes = postSync(viewer.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": 0,
                  "ops": [{"opId":"%s","type":"SET","path":"dashboard/title","value":"Hacked","baseVersion":1,"baseSeq":1}]
                }
                """.formatted(viewer.deviceId(), UUID.randomUUID()));
        assertThat(viewerRes.get("role").asString()).isEqualTo("VIEWER");
        assertThat(viewerRes.get("results").get(0).get("status").asString()).isEqualTo("REJECTED");
        assertThat(viewerRes.get("changes").size()).isGreaterThanOrEqualTo(2);

        UUID wId = UUID.randomUUID();
        JsonNode ownerRes = postSync(owner.token(), wsId, """
                {
                  "deviceId": "%s",
                  "sinceSeq": 1,
                  "ops": [
                    {"opId":"%s","type":"SET","path":"dashboard/status","value":"PUBLISHED","baseVersion":1,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/_exists","value":true,"baseVersion":0,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/order","value":1000,"baseVersion":0,"baseSeq":1},
                    {"opId":"%s","type":"SET","path":"widgets/%s/order","value":500,"baseVersion":0,"baseSeq":1}
                  ]
                }
                """.formatted(
                owner.deviceId(),
                UUID.randomUUID(),
                UUID.randomUUID(), wId,
                UUID.randomUUID(), wId,
                UUID.randomUUID(), wId));
        assertThat(ownerRes.get("results").get(0).get("status").asString()).isEqualTo("REJECTED");
        assertThat(ownerRes.get("results").get(1).get("status").asString()).isEqualTo("APPLIED");
        assertThat(ownerRes.get("results").get(2).get("status").asString()).isEqualTo("APPLIED");
        // /order is last-write-wins even with stale baseVersion=0
        assertThat(ownerRes.get("results").get(3).get("status").asString()).isEqualTo("APPLIED");
    }

    @Test
    void twentyParallelSyncsProduceUniqueSeqAndNoLostUpdate() throws Exception {
        Actor owner = registerActor("par", "Main");
        UUID wsId = createWorkspace(owner, "Parallel Test");
        int threads = 20;

        List<UUID> devices = new ArrayList<>();
        devices.add(owner.deviceId());
        for (int i = 1; i < threads; i++) {
            devices.add(createSecondDevice(owner, "Device-" + i));
        }

        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch startGate = new CountDownLatch(1);
        List<Callable<JsonNode>> tasks = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            UUID devId = devices.get(i);
            UUID widgetId = UUID.randomUUID();
            String label = "Widget-" + i;
            tasks.add(() -> {
                startGate.await(10, TimeUnit.SECONDS);
                return postSync(owner.token(), wsId, """
                        {
                          "deviceId": "%s",
                          "sinceSeq": 1,
                          "ops": [
                            {"opId":"%s","type":"SET","path":"widgets/%s/_exists","value":true,"baseVersion":0,"baseSeq":1},
                            {"opId":"%s","type":"SET","path":"widgets/%s/title","value":"%s","baseVersion":0,"baseSeq":1}
                          ]
                        }
                        """.formatted(devId, UUID.randomUUID(), widgetId, UUID.randomUUID(), widgetId, label));
            });
        }

        List<Future<JsonNode>> futures = new ArrayList<>();
        for (Callable<JsonNode> t : tasks) {
            futures.add(pool.submit(t));
        }
        startGate.countDown();

        for (Future<JsonNode> f : futures) {
            JsonNode res = f.get(30, TimeUnit.SECONDS);
            assertThat(res.get("results").get(0).get("status").asString()).isEqualTo("APPLIED");
            assertThat(res.get("results").get(1).get("status").asString()).isEqualTo("APPLIED");
        }
        pool.shutdown();

        // Check final pull: 2 initial fields (seq 1) + 20 * 2 widget fields = 42 fields; 40 new seqs (2..41)
        JsonNode finalSync = postSync(owner.token(), wsId, """
                {"deviceId":"%s","sinceSeq":1,"ops":[]}
                """.formatted(owner.deviceId()));
        assertThat(finalSync.get("latestSeq").asLong()).isEqualTo(41L);
        JsonNode changes = finalSync.get("changes");
        assertThat(changes.size()).isEqualTo(40);
        Set<Long> uniqueSeqs = new HashSet<>();
        for (JsonNode c : changes) {
            uniqueSeqs.add(c.get("seq").asLong());
        }
        assertThat(uniqueSeqs).hasSize(40);
    }
}

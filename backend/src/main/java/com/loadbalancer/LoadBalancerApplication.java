package com.loadbalancer;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Bean;
import org.springframework.context.event.EventListener;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicLongArray;

@Slf4j
@SpringBootApplication
@RestController
public class LoadBalancerApplication {

    // ── Config ────────────────────────────────────────────────────────────────

    @Value("${server.port:8000}")
    private String port;

    private final List<String> servers;
    private final ConcurrentHashMap<String, SessionState> sessions = new ConcurrentHashMap<>();
    private final AtomicLong globalCount = new AtomicLong(0);

    public LoadBalancerApplication(@Value("${loadbalancer.servers}") String serverAddresses) {
        this.servers = Arrays.stream(serverAddresses.split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    public static void main(String[] args) {
        SpringApplication.run(LoadBalancerApplication.class, args);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        log.info("Load balancer listening on :{}", port);
        log.info("Stats   → http://localhost:{}/stats?session=<id>", port);
        log.info("Forward → http://localhost:{}/forward  (POST, body: {{sessionId}})", port);
    }

    // ── POST /forward ─────────────────────────────────────────────────────────

    @PostMapping("/forward")
    public ResponseEntity<Map<String, Object>> forward(@RequestBody Map<String, String> body) {
        String sessionId = body.get("sessionId");
        if (sessionId == null || sessionId.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "missing sessionId"));
        }

        SessionState sess = sessions.computeIfAbsent(sessionId, k -> new SessionState(servers.size()));
        int idx = sess.next(servers.size());
        String addr = servers.get(idx);
        sess.lastForward = addr;

        log.info("[{}] → srv[{}] {}  (session total: {})",
                sessionId.substring(0, Math.min(8, sessionId.length())), idx, addr, sess.counter.get());

        return ResponseEntity.ok(Map.of(
                "serverIdx",       idx,
                "addr",            addr,
                "roundRobinCount", sess.counter.get(),
                "serverHits",      sess.hits()
        ));
    }

    // ── GET /stats ────────────────────────────────────────────────────────────

    @GetMapping("/stats")
    public Map<String, Object> stats(@RequestParam(required = false) String session) {
        long rrc = 0;
        long[] hits = new long[servers.size()];
        String lastFwd = "";

        if (session != null && !session.isBlank()) {
            SessionState sess = sessions.get(session);
            if (sess != null) { rrc = sess.counter.get(); hits = sess.hits(); lastFwd = sess.lastForward; }
        } else {
            rrc = globalCount.get();
        }

        Map<String, Object> resp = new HashMap<>();
        resp.put("roundRobinCount", rrc);
        resp.put("serverHits",      hits);
        resp.put("serverAddrs",     servers);
        resp.put("lastForwardedTo", lastFwd);
        resp.put("timestamp",       Instant.now());
        return resp;
    }

    // ── /** catch-all proxy ───────────────────────────────────────────────────

    @RequestMapping("/**")
    public void proxy(HttpServletRequest req, HttpServletResponse res) throws IOException {
        int idx = (int) (globalCount.getAndIncrement() % servers.size());
        String target = servers.get(idx) + req.getRequestURI()
                + (req.getQueryString() != null ? "?" + req.getQueryString() : "");
        log.info("Forwarding request to: {}", target);

        HttpURLConnection conn = (HttpURLConnection) URI.create(target).toURL().openConnection();
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(10000);
        conn.setRequestMethod(req.getMethod());

        Collections.list(req.getHeaderNames()).forEach(h -> conn.setRequestProperty(h, req.getHeader(h)));

        if (List.of("POST", "PUT", "PATCH").contains(req.getMethod().toUpperCase())) {
            conn.setDoOutput(true);
            req.getInputStream().transferTo(conn.getOutputStream());
        }

        res.setStatus(conn.getResponseCode());
        conn.getHeaderFields().forEach((name, values) -> {
            if (name != null) values.forEach(v -> res.addHeader(name, v));
        });

        try (InputStream bodyStream = conn.getResponseCode() >= 400
                ? conn.getErrorStream() : conn.getInputStream()) {
            if (bodyStream != null) bodyStream.transferTo(res.getOutputStream());
        }
    }

    // ── CORS ──────────────────────────────────────────────────────────────────

    @Bean
    public CorsFilter corsFilter() {
        CorsConfiguration config = new CorsConfiguration();
        config.addAllowedOriginPattern("*");
        config.addAllowedMethod("*");
        config.addAllowedHeader("Content-Type");
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return new CorsFilter(source);
    }

    // ── SessionState (mirrors Go sessionState) ────────────────────────────────

    static class SessionState {
        final AtomicLong counter = new AtomicLong(0);
        final AtomicLongArray serverHits;
        volatile String lastForward = "";

        SessionState(int serverCount) { this.serverHits = new AtomicLongArray(serverCount); }

        int next(int serverCount) {
            int idx = (int) (counter.getAndIncrement() % serverCount);
            serverHits.incrementAndGet(idx);
            return idx;
        }

        long[] hits() {
            long[] h = new long[serverHits.length()];
            for (int i = 0; i < h.length; i++) h[i] = serverHits.get(i);
            return h;
        }
    }
}

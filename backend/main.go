package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

// ---------- Server interface ----------

type Server interface {
	Address() string
	IsAlive() bool
	Serve(rw http.ResponseWriter, r *http.Request)
}

// ---------- simpleServer ----------

type simpleServer struct {
	addr  string
	proxy *httputil.ReverseProxy
}

func newSimpleServer(addr string) *simpleServer {
	serverURL, err := url.Parse(addr)
	if err != nil {
		fmt.Printf("Error parsing server URL %q: %v\n", addr, err)
		os.Exit(1)
	}
	return &simpleServer{
		addr:  addr,
		proxy: httputil.NewSingleHostReverseProxy(serverURL),
	}
}

func (s *simpleServer) Address() string { return s.addr }
func (s *simpleServer) IsAlive() bool   { return true }
func (s *simpleServer) Serve(rw http.ResponseWriter, r *http.Request) {
	s.proxy.ServeHTTP(rw, r)
}

// ---------- sessionState ----------
// Each browser session gets its own independent round-robin counter and hit counts.

type sessionState struct {
	mu          sync.Mutex
	counter     int64
	serverHits  [3]int64
	lastForward string
}

func (s *sessionState) nextServer(servers []Server) (Server, int) {
	s.mu.Lock()
	idx := int(s.counter) % len(servers)
	s.counter++
	s.serverHits[idx]++
	s.mu.Unlock()
	return servers[idx], idx
}

// ---------- loadBalancer ----------

type loadBalancer struct {
	port     string
	servers  []Server
	sessions sync.Map // sessionId (string) → *sessionState
	// global counter still used for direct proxy requests (non-session)
	globalCount int64
}

func newLoadBalancer(port string, servers []Server) *loadBalancer {
	return &loadBalancer{port: port, servers: servers}
}

func (lb *loadBalancer) getSession(id string) *sessionState {
	v, _ := lb.sessions.LoadOrStore(id, &sessionState{})
	return v.(*sessionState)
}

// forwardHandler — called by the React frontend on every CLIENT click.
// Expects JSON body: { "sessionId": "<uuid>" }
func (lb *loadBalancer) forwardHandler(rw http.ResponseWriter, req *http.Request) {
	setCORS(rw)
	if req.Method == http.MethodOptions {
		rw.WriteHeader(http.StatusNoContent)
		return
	}
	if req.Method != http.MethodPost {
		http.Error(rw, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var body struct {
		SessionID string `json:"sessionId"`
	}
	if err := json.NewDecoder(req.Body).Decode(&body); err != nil || body.SessionID == "" {
		http.Error(rw, "missing sessionId", http.StatusBadRequest)
		return
	}

	sess := lb.getSession(body.SessionID)
	server, idx := sess.nextServer(lb.servers)

	sess.mu.Lock()
	sess.lastForward = server.Address()
	sessionCounter := sess.counter // already incremented
	hits := sess.serverHits
	sess.mu.Unlock()

	fmt.Printf("[%s] → srv[%d] %s  (session total: %d)\n",
		body.SessionID[:8], idx, server.Address(), sessionCounter)

	rw.Header().Set("Content-Type", "application/json")
	json.NewEncoder(rw).Encode(map[string]interface{}{
		"serverIdx":       idx,
		"addr":            server.Address(),
		"roundRobinCount": sessionCounter,
		"serverHits":      []int64{hits[0], hits[1], hits[2]},
	})
}

// statsHandler — returns stats scoped to a session when ?session=<id> is provided.
func (lb *loadBalancer) statsHandler(rw http.ResponseWriter, req *http.Request) {
	setCORS(rw)
	if req.Method == http.MethodOptions {
		rw.WriteHeader(http.StatusNoContent)
		return
	}

	sessionID := req.URL.Query().Get("session")

	var rrc int64
	var hits [3]int64
	var lastFwd string

	if sessionID != "" {
		if v, ok := lb.sessions.Load(sessionID); ok {
			sess := v.(*sessionState)
			sess.mu.Lock()
			rrc = sess.counter
			hits = sess.serverHits
			lastFwd = sess.lastForward
			sess.mu.Unlock()
		}
		// If session not found yet, everything stays 0 — correct for a fresh session
	} else {
		rrc = atomic.LoadInt64(&lb.globalCount)
	}

	addrs := make([]string, len(lb.servers))
	for i, s := range lb.servers {
		addrs[i] = s.Address()
	}

	rw.Header().Set("Content-Type", "application/json")
	json.NewEncoder(rw).Encode(map[string]interface{}{
		"roundRobinCount": rrc,
		"serverHits":      []int64{hits[0], hits[1], hits[2]},
		"serverAddrs":     addrs,
		"lastForwardedTo": lastFwd,
		"timestamp":       time.Now(),
	})
}

// serveProxy — used for raw HTTP requests (non-session), uses global counter
func (lb *loadBalancer) serveProxy(rw http.ResponseWriter, req *http.Request) {
	count := atomic.AddInt64(&lb.globalCount, 1) - 1
	idx := int(count) % len(lb.servers)
	fmt.Printf("Forwarding Request to Address: %q\n", lb.servers[idx].Address())
	lb.servers[idx].Serve(rw, req)
}

func setCORS(rw http.ResponseWriter) {
	rw.Header().Set("Access-Control-Allow-Origin", "*")
	rw.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	rw.Header().Set("Access-Control-Allow-Headers", "Content-Type")
}

// ---------- main ----------

func main() {
	servers := []Server{
		newSimpleServer("https://duckduckgo.com"),
		newSimpleServer("https://bing.com"),
		newSimpleServer("https://google.com"),
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8000"
	}

	lb := newLoadBalancer(port, servers)

	mux := http.NewServeMux()
	mux.HandleFunc("/stats", lb.statsHandler)
	mux.HandleFunc("/forward", lb.forwardHandler)
	mux.HandleFunc("/", func(rw http.ResponseWriter, req *http.Request) {
		lb.serveProxy(rw, req)
	})

	fmt.Printf("Load balancer listening on :%s\n", port)
	fmt.Printf("Stats   → http://localhost:%s/stats?session=<id>\n", port)
	fmt.Printf("Forward → http://localhost:%s/forward  (POST, body: {sessionId})\n", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		fmt.Printf("Server error: %v\n", err)
		os.Exit(1)
	}
}

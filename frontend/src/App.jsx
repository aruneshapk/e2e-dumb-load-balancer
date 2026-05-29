import React from 'react';
import { useLoadBalancer } from './hooks/useLoadBalancer';
import BalancerCanvas from './components/BalancerCanvas';
import StatsPanel from './components/StatsPanel';
import LogFeed from './components/LogFeed';
import Controls from './components/Controls';
import styles from './App.module.css';

export default function App() {
  const lb = useLoadBalancer();

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.badge}>Go · Java · Springboot · React</div>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Round-Robin Load Balancer</h1>
          <p className={styles.subtitle}>
            Click the <strong>CLIENT</strong> node to send a request routed via round robin to servers.
          </p>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.canvasSection}>
          <BalancerCanvas
            balls={lb.balls}
            roundRobinCount={lb.roundRobinCount}
            activeServer={lb.activeServer}
            onClientClick={lb.sendRequest}
          />
        </section>

        <aside className={styles.sidebar}>
          <StatsPanel
            counts={lb.counts}
            total={lb.total}
            activeServer={lb.activeServer}
          />
          <Controls connected={lb.connected} />
          <LogFeed log={lb.log} />
        </aside>
      </main>

      <footer className={styles.footer}>
        <span>Go · Java · Spring Boot · Round-robin proxy</span>
        <span className={styles.sep}>+</span>
        <span>React · Canvas API</span>
        <span className={styles.sep}>·</span>
        <span>click CLIENT to route requests</span>
      </footer>
    </div>
  );
}
